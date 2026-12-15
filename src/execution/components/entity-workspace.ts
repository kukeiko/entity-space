import {
    Entity,
    EntityBlueprint,
    EntityQuery,
    getSelectedSchemas,
    PackedEntitySelection,
    parseQuery,
    toRelationSelection,
    unpackSelection,
} from "@entity-space/elements";
import { Class } from "@entity-space/utils";
import { uniqBy } from "lodash";
import { defer, filter, from, map, Observable, of, startWith, tap } from "rxjs";
import { EntityCache } from "../cache/components/entity-cache";
import { upsertToCache } from "../cache/functions/upsert-to-cache.fn";
import { query$ } from "../functions/query.fn";
import { describeHydration } from "../hydration/functions/describe-hydration.fn";
import { executeDescribedHydration } from "../hydration/functions/execute-described-hydration.fn";
import { planMutation } from "../mutation/functions/plan-mutation.fn";
import { expandSourcedSelection } from "../sourcing/functions/expand-source-selection.fn";
import { toSourcedEntities } from "../sourcing/functions/to-sourced-entities.fn";
import { EntityQueryExecutionContext } from "../structures/entity-query-execution-context";
import { EntityQueryOptions, HydrateArguments, QueryCacheOptions } from "../types/execution-arguments.interface";
import { EntityHydrationBuilder } from "./entity-hydration-builder";
import { EntityMapper } from "./entity-mapper";
import { EntityMutationBuilder } from "./entity-mutation-builder";
import { EntityQueryBuilder } from "./entity-query-builder";
import { EntityServices } from "./entity-service-container";

export class EntityWorkspace {
    constructor(services: EntityServices) {
        this.#services = services;
    }

    readonly #services: EntityServices;

    for<T>(blueprint: Class<T>): EntityHydrationBuilder<EntityBlueprint.Type<T>> {
        return new EntityHydrationBuilder(blueprint, args => this.#hydrate$(args));
    }

    from<T extends Class[] | Class>(blueprint: T): EntityQueryBuilder<EntityBlueprint.Type<T>> {
        const schema = this.#services.getCatalog().getSchemaByBlueprint(blueprint);
        return new EntityQueryBuilder(this.#services, schema, (query, options) =>
            query$(this.#services, query, options),
        );
    }

    executeQueryString$(queryString: string, options?: EntityQueryOptions): Observable<Entity[]> {
        const query = parseQuery(queryString, this.#services.getCatalog());
        return query$(this.#services, query, options);
    }

    executeQuery$(query: EntityQuery, options?: EntityQueryOptions): Observable<Entity[]> {
        return query$(this.#services, query, options);
    }

    in<T extends Class | Class[]>(blueprint: T): EntityMutationBuilder<T> {
        const schema = this.#services.getCatalog().getSchemaByBlueprint(blueprint);
        return new EntityMutationBuilder(schema, (mutation, options) =>
            planMutation(this.#services, mutation, options),
        );
    }

    map<B extends Class>(blueprint: B): EntityMapper<B> {
        const schema = this.#services.getCatalog().getSchemaByBlueprint(blueprint);
        return new EntityMapper(schema);
    }

    getOrCreateCache(key: unknown): EntityCache {
        return this.#services.getOrCreateCache(key);
    }

    destroyCache(key: unknown): void {
        return this.#services.destroyCache(key);
    }

    upsertToCache<B>(
        blueprint: Class<B>,
        entity: EntityBlueprint.Type<B>,
        selection?: PackedEntitySelection<EntityBlueprint.Type<B>>,
        cacheKey?: unknown,
    ): void {
        const schema = this.#services.getCatalog().getSchemaByBlueprint(blueprint);
        const cache = this.#services.getOrCreateCache(cacheKey);

        upsertToCache(
            cache,
            schema,
            entity,
            selection ? toRelationSelection(schema, unpackSelection(schema, selection)) : undefined,
        );
    }

    #hydrate$<T>(args: HydrateArguments): Observable<T[]> {
        return defer(() => {
            if (!args.entities.length) {
                return of(args.entities as T[]);
            }

            const schema = this.#services.getCatalog().getSchemaByBlueprint(args.blueprint);
            const sourcedEntities = toSourcedEntities(schema, args.entities, unpackSelection(schema, args.select));

            if (sourcedEntities.getOpenSelection() === undefined) {
                return of(args.entities as T[]);
            }

            const cacheOptions = this.#toCacheOptions(args.cache);
            const cacheKey = cacheOptions ? cacheOptions.key : undefined;
            const cache = this.#services.getOrCreateCache(cacheKey);
            const hydrationDescription = describeHydration(this.#services, sourcedEntities);

            if (!hydrationDescription) {
                // [todo] ❌ improve error message to something useful
                throw new Error("no idea how to hydrate that");
            }

            // [todo] ❌ this is a fake query - just to temporarily satisfy the context requiring a query.
            // not yet sure how to solve this, as I want a context to always have a query attached.
            const query = new EntityQuery(schema, {});

            const context = new EntityQueryExecutionContext(query, cache, {
                readFromCache: cacheOptions !== false,
                loadFromSource: true,
            });

            return from(
                executeDescribedHydration(
                    schema,
                    args.entities,
                    sourcedEntities.getAvailableSelection(),
                    hydrationDescription,
                    context,
                ),
            ).pipe(
                map(() => {
                    return args.entities as T[];
                }),
            );
        });
    }

    #toCacheOptions(options?: QueryCacheOptions | boolean): QueryCacheOptions | false {
        if (options === true) {
            return {};
        } else if (options === false || options === undefined) {
            return false;
        } else {
            return options;
        }
    }

    #getReactiveReloadTrigger(
        query: EntityQuery,
        cache: EntityCache,
        additionalBlueprints?: readonly Class[],
    ): Observable<void> {
        const expandedSelection = expandSourcedSelection(this.#services, query.getSchema(), query.getSelection());
        let selectedSchemas = getSelectedSchemas(query.getSchema(), expandedSelection);

        if (additionalBlueprints?.length) {
            const additionalSchemas = additionalBlueprints.map(blueprint =>
                this.#services.getCatalog().getSchemaByBlueprint(blueprint),
            );

            selectedSchemas = uniqBy([...selectedSchemas, ...additionalSchemas], schema => schema.getName());
        }

        selectedSchemas = selectedSchemas.filter(schema => schema.hasId());

        return cache.onChanges([query.getSchema(), ...selectedSchemas]).pipe(
            filter(change => change?.getQuery() !== query),
            tap(() => this.#services.getTracing().reissuedReactiveQuery(query)),
            map(() => undefined),
            startWith(undefined),
        );
    }
}
