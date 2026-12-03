import { Entity, EntitySchema } from "@entity-space/elements";
import { ComplexKeyMap } from "@entity-space/utils";

export interface EntityMutationFailure {
    error: string | Error;
    path?: string;
}

export interface EntityMutationSuccess {
    message: string;
}

export class EntityMutationOutcomes {
    readonly #successes = new Map<string, ComplexKeyMap<Entity, EntityMutationSuccess>>();
    readonly #failures = new Map<string, ComplexKeyMap<Entity, EntityMutationFailure>>();

    recordFailure(schema: EntitySchema, entityId: Entity): void {
        this.#recordFailure(schema, entityId, {
            error: `${schema.getName()} ${JSON.stringify(entityId)} was not deleted`,
        });
    }

    recordDeletionSuccess(schema: EntitySchema, entityId: Entity): void {
        this.#recordSuccess(schema, entityId, {
            message: `${schema.getName()} ${JSON.stringify(entityId)} successfully deleted`,
        });
    }

    #recordSuccess(schema: EntitySchema, entityId: Entity, success: EntityMutationSuccess): void {
        this.#getSuccessMap(schema).set(entityId, success);
    }

    #recordFailure(schema: EntitySchema, entityId: Entity, failure: EntityMutationFailure): void {
        this.#getFailureMap(schema).set(entityId, failure);
    }

    #getSuccessMap(schema: EntitySchema): ComplexKeyMap<Entity, EntityMutationSuccess> {
        let map = this.#successes.get(schema.getName());

        if (map === undefined) {
            map = new ComplexKeyMap<Entity, EntityMutationSuccess>(schema.getIdPaths());
            this.#successes.set(schema.getName(), map);
        }

        return map;
    }

    #getFailureMap(schema: EntitySchema): ComplexKeyMap<Entity, EntityMutationFailure> {
        let map = this.#failures.get(schema.getName());

        if (map === undefined) {
            map = new ComplexKeyMap<Entity, EntityMutationFailure>(schema.getIdPaths());
            this.#failures.set(schema.getName(), map);
        }

        return map;
    }
}
