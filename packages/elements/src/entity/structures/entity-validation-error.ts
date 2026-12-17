import { EntityValidationErrors } from "../functions/validate-entity.fn";
import { Entity } from "../types/entity";
import { EntitySchema } from "./entity-schema";

/**
 * An entity that does not match its schema. Holds one message per invalid property path.
 */
export class EntityValidationError extends Error {
    constructor(schema: EntitySchema, entity: Entity, errors: EntityValidationErrors) {
        super(
            `entity of schema ${schema.getName()} is invalid: ${Object.entries(errors)
                .map(([path, message]) => `${path}: ${message}`)
                .join(", ")}`,
        );

        this.name = "EntityValidationError";
        this.#schema = schema;
        this.#entity = entity;
        this.#errors = errors;
    }

    readonly #schema: EntitySchema;
    readonly #entity: Entity;
    readonly #errors: EntityValidationErrors;

    getSchema(): EntitySchema {
        return this.#schema;
    }

    getEntity(): Entity {
        return this.#entity;
    }

    getErrors(): EntityValidationErrors {
        return this.#errors;
    }
}
