import { Entity, EntitySchema } from "@entity-space/elements";
import { ComplexKeyMap } from "@entity-space/utils";

export interface EntityMutationFailure {
    error: Error;
    path?: string;
}

/**
 * Failures of the entities dispatched to one mutator call. Entities are identified by their Id, or - for schemas
 * without Ids - by reference.
 */
export class EntityMutationFailures {
    readonly #byId = new Map<EntitySchema, ComplexKeyMap<Entity, EntityMutationFailure>>();
    readonly #byReference = new Map<EntitySchema, Map<Entity, EntityMutationFailure>>();

    add(schema: EntitySchema, entity: Entity, failure: EntityMutationFailure): void {
        if (this.has(schema, entity)) {
            // the first failure reported for an entity wins
            return;
        }

        if (schema.hasId()) {
            this.#getOrCreateIdMap(schema).set(entity, failure);
        } else {
            this.#getOrCreateReferenceMap(schema).set(entity, failure);
        }
    }

    get(schema: EntitySchema, entity: Entity): EntityMutationFailure | undefined {
        if (schema.hasId()) {
            return this.#byId.get(schema)?.get(entity);
        } else {
            return this.#byReference.get(schema)?.get(entity);
        }
    }

    has(schema: EntitySchema, entity: Entity): boolean {
        return this.get(schema, entity) !== undefined;
    }

    /**
     * Any failure of an entity of a schema without Ids. Such entities can't be told apart by Id.
     */
    getAnyWithoutId(schema: EntitySchema): EntityMutationFailure | undefined {
        return this.#byReference.get(schema)?.values().next().value;
    }

    #getOrCreateIdMap(schema: EntitySchema): ComplexKeyMap<Entity, EntityMutationFailure> {
        let map = this.#byId.get(schema);

        if (map === undefined) {
            map = new ComplexKeyMap(schema.getIdPaths());
            this.#byId.set(schema, map);
        }

        return map;
    }

    #getOrCreateReferenceMap(schema: EntitySchema): Map<Entity, EntityMutationFailure> {
        let map = this.#byReference.get(schema);

        if (map === undefined) {
            map = new Map();
            this.#byReference.set(schema, map);
        }

        return map;
    }
}
