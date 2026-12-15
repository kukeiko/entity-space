import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";
import { entityHasId } from "./entity-has-id.fn";

export function isNewEntity(schema: EntitySchema, entity: Entity): boolean {
    if (!schema.hasId()) {
        // [todo] ❌ should throw an error if it doesn't have an id, and current usage could be changed to new fn "isEmbeddedOrNewEntity()"
        return true;
    }

    return !entityHasId(schema, entity);
}
