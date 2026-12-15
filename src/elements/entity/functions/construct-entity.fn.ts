import { EntitySelection } from "../../selection/entity-selection";
import { isEntityPrimitiveProperty } from "../structures/entity-primitive-property";
import { isEntityRelationProperty } from "../structures/entity-relation-property";
import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";

export function constructEntity(schema: EntitySchema, selection: EntitySelection = {}): Entity {
    const entity: Entity = {};

    for (const [key, selectedValue] of Object.entries(selection)) {
        const property = schema.getProperty(key);

        if (property.isNullable()) {
            entity[key] = null;
        } else if (isEntityPrimitiveProperty(property)) {
            entity[key] = property.getDefaultValue();
        } else if (isEntityRelationProperty(property)) {
            if (selectedValue === true) {
                throw new Error(`invalid selection, expected ${schema.getName()}.${key} not to be true`);
            } else if (selectedValue === selection) {
                throw new Error("recursive selection not supported to construct a default entity");
            } else if (property.isArray()) {
                entity[key] = [];
            } else {
                entity[key] = constructEntity(property.getRelatedSchema(), selectedValue);
            }
        }
    }

    return entity;
}
