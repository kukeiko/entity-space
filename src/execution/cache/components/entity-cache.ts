import {
    copyEntities,
    Criterion,
    entitiesToCriterion,
    entitiesToQuery,
    Entity,
    EntityPage,
    EntityQuery,
    EntityQueryParameters,
    EntityRelationProperty,
    EntityRelationSelection,
    EntitySchema,
    EntitySelection,
    EntitySort,
    entityToId,
    entityToQuery,
    getDefaultSelection,
    getSelection,
    isHydrated,
    joinEntities,
    matchesCriterion,
    normalizeEntities,
    omitJoinedCriteria,
    omitJoinedSelections,
    sortEntitiesByDefaultSorter,
} from "@entity-space/elements";
import { ComplexKeyMap } from "@entity-space/utils";
import { map, merge, Observable, Subject } from "rxjs";
import { EntityQueryTracing } from "../../components/entity-query-tracing";
import { EntityQueryExecutionContext } from "../../structures/entity-query-execution-context";
import { EntityQueryCache } from "../structures/entity-query-cache";
import { EntityStore } from "./entity-store";

export class EntityCache {
    constructor(tracing: EntityQueryTracing) {
        this.#tracing = tracing;
    }

    readonly #tracing: EntityQueryTracing;
    readonly #stores = new Map<string, EntityStore>();
    readonly #queryCache = new EntityQueryCache();
    readonly #cachedQueriesChanged = new Subject<void>();

    has(schema: EntitySchema, id: Entity): boolean {
        return this.get(schema, id) !== undefined;
    }

    get(schema: EntitySchema, id: Entity, selection?: EntityRelationSelection): Entity | undefined {
        const query = entityToQuery(schema, id, selection ? getDefaultSelection(schema, undefined, selection) : {});

        return this.query(query)[0];
    }

    query(query: EntityQuery, strictHydration = true, applyDefaultSort = true): Entity[] {
        const schema = query.getSchema();
        const selection = query.getSelection();
        const criterion = query.getCriterion();
        const parameters = query.getParameters();
        const storeQuery = this.#toStoreQuery(query);

        let entities = this.#getStore(schema).query(storeQuery);

        if (selection !== undefined) {
            this.#hydrate(entities, schema, selection, strictHydration);

            if (strictHydration) {
                entities = entities.filter(entity => isHydrated(schema, selection, entity));
            }

            if (criterion) {
                entities = entities.filter(matchesCriterion(criterion));
            }
        }

        if (parameters === undefined && query.getPage() === undefined && applyDefaultSort) {
            entities = sortEntitiesByDefaultSorter(schema, entities);
        }

        return entities;
    }

    onChanges(schemas: readonly EntitySchema[]): Observable<EntityQueryExecutionContext | undefined> {
        return merge(...schemas.map(schema => this.#getStore(schema).onChange()));
    }

    upsertQuery(query: EntityQuery, entities: readonly Entity[], context?: EntityQueryExecutionContext): void {
        const schema = query.getSchema();
        this.#upsert(
            schema,
            entities,
            query.getSelection(),
            query.getParameters(),
            query.getCriterion(),
            query.getSort(),
            query.getPage(),
            context,
        );
        this.#evictRemovedFromCache(query, entities);
        this.#queryCache.addQuery(query);
        this.#cachedQueriesChanged.next();
    }

    upsert(
        schema: EntitySchema,
        selection: EntityRelationSelection,
        entities: readonly Entity[],
        context?: EntityQueryExecutionContext,
    ): void {
        this.#upsert(
            schema,
            entities,
            getSelection(schema, selection),
            undefined,
            entitiesToCriterion(entities, schema.getIdPaths()),
            undefined,
            undefined,
            context,
        );
    }

    upsertCreated(schema: EntitySchema, previous: Entity, created: Entity): void {
        const store = this.#getStore(schema);
        store.upsertCreated(previous, created);

        for (const store of this.#stores.values()) {
            store.updateJoins(schema, previous, created);
        }
    }

    getCreatedId(schema: EntitySchema, previous: Entity): Entity | undefined {
        return this.#getStore(schema).getCreatedId(previous);
    }

    #upsert(
        schema: EntitySchema,
        entities: readonly Entity[],
        selection?: EntitySelection,
        parameters?: EntityQueryParameters,
        criterion?: Criterion,
        sort?: EntitySort,
        page?: EntityPage,
        context?: EntityQueryExecutionContext,
    ): void {
        entities = copyEntities(schema, entities);
        const normalized = normalizeEntities(schema, entities, selection);

        for (const [schema, entities] of normalized) {
            const store = this.#getStore(schema);
            // [todo] ❓ this seems very wrong? we're storing related entities by criterion of root entities
            store.upsert(entities, parameters, criterion, sort, page, context);
        }
    }

    deleteQuery(query: EntityQuery): void {
        this.#evictRemovedFromCache(query, []);
        this.#queryCache.addQuery(query);
        this.#cachedQueriesChanged.next();
    }

    subtractByCache(query: EntityQuery, maxTimestamp?: string): EntityQuery[] | boolean {
        return this.#queryCache.subtractQuery(query, maxTimestamp);
    }

    getCachedQueries(): readonly EntityQuery[] {
        return this.#queryCache.getQueries();
    }

    getCachedQueries$(): Observable<readonly EntityQuery[]> {
        return this.#cachedQueriesChanged.pipe(map(() => this.getCachedQueries()));
    }

    #hydrate(entities: Entity[], schema: EntitySchema, selection: EntitySelection, strictHydration = true): void {
        for (const [name, selectionValue] of Object.entries(selection)) {
            if (!schema.isRelation(name) || selectionValue === selection) {
                continue;
            }

            if (selectionValue === true) {
                throw new Error("invalid selection");
            }

            const relation = schema.getRelation(name);

            if (relation.isEmbedded()) {
                const embeddedEntities = relation.readValuesFlat(entities);
                this.#hydrate(embeddedEntities, relation.getRelatedSchema(), selectionValue, strictHydration);
            } else if (relation.isJoined()) {
                this.#hydrateJoin(entities, relation, selectionValue, strictHydration);
            }
        }
    }

    #hydrateJoin(
        entities: Entity[],
        relation: EntityRelationProperty,
        selection: EntitySelection,
        strictHydration = true,
    ): void {
        // [todo] ❌ duplicated code from AutoJoinEntityHydrator
        if (relation.getSchema().isUnionSchema()) {
            const concreteSchemas = relation
                .getSchema()
                .getSchemas()
                .filter(schema => schema.hasProperty(relation.getName()));

            entities = entities.filter(entity => {
                return concreteSchemas.some(schema => {
                    const discriminator = schema.getDiscriminator();
                    return discriminator.readValue(entity) === discriminator.getDefaultValue();
                });
            });
        }

        const joinCriterion = entitiesToCriterion(entities, relation.getJoinFrom(), relation.getJoinTo());
        const joinQuery = new EntityQuery(relation.getRelatedSchema(), selection, joinCriterion);
        const joinedEntities = this.query(joinQuery, strictHydration);

        // [todo] ❌ support union schemas (see AutoJoinEntityHydrator)
        joinEntities(entities, joinedEntities, relation);
    }

    /**
     * Runs the query against the cache and removes any entities not found in next.
     */
    #evictRemovedFromCache(query: EntityQuery, next: readonly Entity[]): void {
        const previous = this.query(query);

        if (!previous.length) {
            return;
        }

        const schema = query.getSchema();
        this.#evictInboundRelationsFromCache(schema, query.getSelection(), previous, next);
        const evicted = this.#getMissingInMap(schema, previous, next);

        if (!evicted.length) {
            return;
        }

        this.#getStore(schema).removeMany(evicted);
        this.#tracing.entitiesEvictedFromCache(query, evicted);
    }

    #evictInboundRelationsFromCache(
        schema: EntitySchema,
        selection: EntitySelection,
        previous: readonly Entity[],
        next: readonly Entity[],
    ): void {
        for (const [key, selected] of Object.entries(selection)) {
            if (selected === true) {
                continue;
            }

            const relation = schema.getRelation(key);

            if (!relation.isJoined() || relation.isOutbound()) {
                continue;
            }

            const relatedPrevious = relation.readValuesFlat(previous);

            if (relatedPrevious.length) {
                // [todo] 🧪 needs testing
                const relatedNext = relation.readValuesFlat(next);
                const relatedPreviousQuery = entitiesToQuery(relation.getRelatedSchema(), relatedPrevious, selected);
                this.#evictRemovedFromCache(relatedPreviousQuery, relatedNext);
            }
        }
    }

    #getMissingInMap(schema: EntitySchema, previous: readonly Entity[], next: readonly Entity[]): Entity[] {
        const nextMap = new ComplexKeyMap(schema.getIdPaths());

        for (const nextEntity of next) {
            nextMap.set(nextEntity, nextEntity);
        }

        const evicted: Entity[] = [];

        for (const previousEntity of previous) {
            const id = entityToId(schema, previousEntity);

            if (!nextMap.has(id)) {
                evicted.push(previousEntity);
            }
        }

        return evicted;
    }

    #toStoreQuery(query: EntityQuery): EntityQuery {
        const criterion = query.getCriterion();
        const schema = query.getSchema();
        const selection = query.getSelection();
        const storeCriterion = criterion ? omitJoinedCriteria(criterion, schema) : undefined;
        const storeSelection = omitJoinedSelections(selection, schema) ?? {};

        return query.with({ criterion: storeCriterion ?? null, selection: storeSelection });
    }

    #getStore(schema: EntitySchema): EntityStore {
        let store = this.#stores.get(schema.getName());

        if (store === undefined) {
            store = new EntityStore(schema);
            this.#stores.set(schema.getName(), store);
        }

        return store;
    }
}
