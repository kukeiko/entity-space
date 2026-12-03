import { Entity } from "@entity-space/elements";
import { EntityCache } from "../../cache/entity-cache";
import { EntityQueryTracing } from "../../entity-query-tracing";
import { EntityMutationOptions } from "../../execution-arguments.interface";
import { EntityMutation } from "../../mutation/structures/entity-mutation";

export interface EntityMutationFailOptions {
    /** Path of the property that caused the failure, e.g. for showing server side validation errors in a form. */
    path?: string;
}

interface EntityMutationFailure {
    error: unknown;
    path?: string;
}

export class EntityMutationContext {
    constructor() {
        const silentTracing = new EntityQueryTracing();
        this.#nextCache = new EntityCache(silentTracing);
        this.#previousCache = new EntityCache(silentTracing);
    }

    readonly #nextCache: EntityCache;
    readonly #previousCache: EntityCache;

    readonly #mutation: any;
    readonly #options: any;
    readonly #dispatched: any;
    readonly #signal: any;
    readonly #failed = new Map<Entity, EntityMutationFailure>();
    readonly #succeeded = new Map<Entity, Entity | undefined>();

    getNextCache(): EntityCache {
        return this.#nextCache;
    }

    getPreviousCache(): EntityCache {
        return this.#previousCache;
    }

    /**
     * Aborted when the changeset is cancelled. Pass it on to e.g. fetch() to cancel running requests.
     */
    get signal(): AbortSignal {
        throw new Error("not implemented");
    }

    getMutation(): EntityMutation {
        throw new Error("not implemented");
    }

    getOptions(): EntityMutationOptions {
        throw new Error("not implemented");
    }

    /**
     * Report that the given entity (one that was passed to the mutator, or nested within one) was not persisted.
     */
    fail(entity: object, error: unknown, options?: EntityMutationFailOptions): void {
        throw new Error("not implemented");
    }

    /**
     * Report that the given entity was persisted, optionally with its persisted representation.
     * Only needed if the result can not be matched to the entity by comparing their properties.
     */
    succeed(entity: object, persisted?: object): void {
        throw new Error("not implemented");
    }

    getFailure(entity: Entity): EntityMutationFailure | undefined {
        throw new Error("not implemented");
    }

    isFailed(entity: Entity): boolean {
        throw new Error("not implemented");
    }

    isSucceeded(entity: Entity): boolean {
        throw new Error("not implemented");
    }

    getSucceeded(): ReadonlyMap<Entity, Entity | undefined> {
        throw new Error("not implemented");
    }

    #assertDispatched(entity: Entity, method: string): void {
        throw new Error("not implemented");
    }
}
