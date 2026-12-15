import { EntitySelection } from "../../selection/entity-selection";
import { mergeSelections } from "../../selection/merge-selections.fn";
import { isEntityPrimitiveProperty } from "../structures/entity-primitive-property";
import { isEntityRelationProperty } from "../structures/entity-relation-property";
import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";

export function entityToSelection(schema: EntitySchema, entity: Entity): EntitySelection {
    const selection: EntitySelection = {};

    for (const property of schema.getProperties()) {
        const key = property.getName();

        if (entity[key] === undefined) {
            continue;
        }

        if (isEntityPrimitiveProperty(property)) {
            selection[key] = true;
        } else if (isEntityRelationProperty(property) && entity[key] !== null) {
            if (property.isArray()) {
                selection[key] = mergeSelections(
                    (entity[key] as Entity[]).map(entity => entityToSelection(property.getRelatedSchema(), entity)),
                );
            } else {
                selection[key] = entityToSelection(property.getRelatedSchema(), entity[key]);
            }
        }
    }

    return selection;
}
