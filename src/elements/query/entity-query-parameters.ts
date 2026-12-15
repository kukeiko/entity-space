import { EntitySchema } from "../entity/structures/entity-schema";
import { Entity } from "../entity/types/entity";

export class EntityQueryParameters {
    constructor(schema: EntitySchema, parameters: Entity) {
        this.#schema = schema;
        this.#value = parameters;
    }

    readonly #schema: EntitySchema;
    readonly #value: Entity;

    getSchema(): EntitySchema {
        return this.#schema;
    }

    getValue(): Entity {
        return this.#value;
    }
}
