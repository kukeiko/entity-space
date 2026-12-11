import { Entity } from "@entity-space/elements";

export interface EntityMutatorFailOptions {
    /**
     * Path of the property within the entity that caused the failure, e.g. "name" or "attributes.0.values"
     * for validation errors.
     */
    path?: string;
}

export interface EntityMutatorFailure {
    entity: Entity;
    error: Error;
    path?: string;
}

/**
 * Passed to a mutator each time it is called. Allows the mutator to report entities it could not persist.
 */
export class EntityMutatorContext {
    readonly #failures: EntityMutatorFailure[] = [];

    /**
     * Reports an entity passed to the mutator (or one nested within one) as not persisted.
     */
    fail(entity: Entity, error: unknown, options?: EntityMutatorFailOptions): void {
        this.#failures.push({ entity, error: toError(error), path: options?.path });
    }

    getFailures(): readonly EntityMutatorFailure[] {
        return this.#failures.slice();
    }
}

export function toError(error: unknown): Error {
    return error instanceof Error ? error : new Error(String(error), { cause: error });
}
