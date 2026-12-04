import { Entity, EntityQuery, EntityQueryShape, EntitySchema, EntitySchemaCatalog } from "@entity-space/elements";
import { Class, mutateMapEntry } from "@entity-space/utils";
import { Observable } from "rxjs";
import { EntityCache } from "./cache/entity-cache";
import { EntityQueryTracing } from "./entity-query-tracing";
import { EntitySchemaScopedServiceContainer } from "./entity-schema-scoped-service-container";
import { ExplicitEntityHydrator } from "./hydration/explicit-entity-hydrator";
import { ExplicitEntityMutator as ExplicitEntityMutatorV4 } from "./mutation-v4/components/explicit-entity-mutator";
import { ExplicitEntityMutator } from "./mutation/explicit-entity-mutator";
import { EntitySource } from "./sourcing/entity-source";

export class EntityServices {
    readonly #tracing = new EntityQueryTracing();
    readonly #catalog = new EntitySchemaCatalog();
    readonly #sources = new Map<string, EntitySource[]>();
    readonly #explicitHydrators = new Map<string, ExplicitEntityHydrator[]>();
    readonly #mutators = new Map<string, ExplicitEntityMutator[]>();
    readonly #mutatorsV4 = new Map<string, ExplicitEntityMutatorV4[]>();
    readonly #caches = new Map<unknown, EntityCache>();
    #catchAllLoader?: (query: EntityQuery) => Observable<Entity[]>;

    getTracing(): EntityQueryTracing {
        return this.#tracing;
    }

    getCatalog(): EntitySchemaCatalog {
        return this.#catalog;
    }

    getSourcesFor(schema: EntitySchema): readonly EntitySource[] {
        return this.#sources.get(schema.getName())?.slice() ?? [];
    }

    setCatchAllLoader(loader: (query: EntityQuery) => Observable<Entity[]>): void {
        this.#catchAllLoader = loader;
    }

    tryCreateCatchAllSource(queryShape: EntityQueryShape): EntitySource | undefined {
        const loader = this.#catchAllLoader;

        if (loader === undefined) {
            return undefined;
        }

        return new EntitySource(this.#tracing, queryShape, ({ query }) => loader(query));
    }

    getExplicitHydratorsFor(schema: EntitySchema): readonly ExplicitEntityHydrator[] {
        return this.#explicitHydrators.get(schema.getName())?.slice() ?? [];
    }

    getExplicitMutatorsFor(schema: EntitySchema): readonly ExplicitEntityMutator[] {
        return this.#mutators.get(schema.getName())?.slice() ?? [];
    }

    getExplicitMutatorsV4For(schema: EntitySchema): readonly ExplicitEntityMutatorV4[] {
        return this.#mutatorsV4.get(schema.getName())?.slice() ?? [];
    }

    for<B extends Class[] | Class>(blueprint: B): EntitySchemaScopedServiceContainer<B> {
        const schema = this.#catalog.getSchemaByBlueprint(blueprint);

        const addSource = (source: EntitySource) => {
            mutateMapEntry(this.#sources, schema.getName(), sources => sources.push(source), []);
        };

        const addHydrator = (hydrator: ExplicitEntityHydrator) => {
            mutateMapEntry(this.#explicitHydrators, schema.getName(), hydrators => hydrators.push(hydrator), []);
        };

        const addMutator = (mutator: ExplicitEntityMutator) => {
            mutateMapEntry(this.#mutators, schema.getName(), mutators => mutators.push(mutator), []);
        };

        const addMutatorV4 = (mutator: ExplicitEntityMutatorV4) => {
            mutateMapEntry(this.#mutatorsV4, schema.getName(), mutators => mutators.push(mutator), []);
        };

        return new EntitySchemaScopedServiceContainer<B>(
            this,
            schema,
            addSource,
            addHydrator,
            addMutator,
            addMutatorV4,
        );
    }

    addComputedHydratorsFromSchemas(): void {
        for (const schema of this.#catalog.getSchemas()) {
            for (const computedProperties of schema.getComputedProperties()) {
                const hydrator = new ExplicitEntityHydrator(
                    schema,
                    undefined,
                    computedProperties.getRequiredSelection(),
                    computedProperties.getHydratedSelection(),
                    async ({ entities }) => {
                        for (const entity of entities) {
                            computedProperties.hydrate(entity);
                        }
                    },
                );

                mutateMapEntry(this.#explicitHydrators, schema.getName(), hydrators => hydrators.push(hydrator), []);
            }
        }
    }

    getOrCreateCache(key: unknown): EntityCache {
        let cache = this.#caches.get(key);

        if (!cache) {
            cache = new EntityCache(this.#tracing);
            this.#caches.set(key, cache);
        }

        return cache;
    }

    destroyCache(key: unknown): void {
        this.#caches.delete(key);
    }

    destroyAllCaches(): void {
        this.#caches.clear();
    }

    getCaches(): EntityCache[] {
        return Array.from(this.#caches.values());
    }
}

/**
 * @deprecated use {@link EntityServices} instead
 */
export const EntityServiceContainer = EntityServices;
/**
 * @deprecated use {@link EntityServices} instead
 */
export type EntityServiceContainer = EntityServices;
