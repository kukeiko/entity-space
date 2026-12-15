import { EntitySelection } from "../../selection/entity-selection";
import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";
import { getDiscriminatedSchemaOfEntity } from "./get-discriminated-schema-of-entity.fn";

export function isHydrated(
    schema: EntitySchema,
    selection: EntitySelection,
    entity: Entity,
    visited = new Set<Entity>(),
): boolean {
    if (visited.has(entity)) {
        return true;
    }

    if (schema.isUnionSchema()) {
        schema = getDiscriminatedSchemaOfEntity(schema, entity);
    }

    visited.add(entity);

    for (const [name, selected] of Object.entries(selection)) {
        if (!schema.hasProperty(name)) {
            continue;
        }

        const property = schema.getProperty(name);
        const value = property.readValue(entity);

        if (value === undefined) {
            return false;
        } else if (selected !== true && value !== null) {
            const relatedSchema = schema.getRelation(name).getRelatedSchema();

            if (Array.isArray(value)) {
                if (!(value as Entity[]).every(entity => isHydrated(relatedSchema, selected, entity))) {
                    return false;
                }
            } else {
                if (!isHydrated(relatedSchema, selected, value)) {
                    return false;
                }
            }
        }
    }

    return true;
}
