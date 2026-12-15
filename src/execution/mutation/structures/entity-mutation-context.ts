import { EntityCache } from "../../cache/components/entity-cache";
import { EntityQueryTracing } from "../../components/entity-query-tracing";

export class EntityMutationContext {
    constructor() {
        const silentTracing = new EntityQueryTracing();
        this.#nextCache = new EntityCache(silentTracing);
        this.#previousCache = new EntityCache(silentTracing);
    }

    readonly #nextCache: EntityCache;
    readonly #previousCache: EntityCache;

    getNextCache(): EntityCache {
        return this.#nextCache;
    }

    getPreviousCache(): EntityCache {
        return this.#previousCache;
    }
}
