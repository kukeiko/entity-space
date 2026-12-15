import { isEntityPrimitiveProperty } from "../entity/structures/entity-primitive-property";
import { isEntityRelationProperty } from "../entity/structures/entity-relation-property";
import { EntitySchema } from "../entity/structures/entity-schema";
import { Entity } from "../entity/types/entity";
import { EntitySelection } from "./entity-selection";
import { getDefaultSelection } from "./get-default-selection.fn";

function getHydratedSelectionCore(schema: EntitySchema, hydratedSelection: EntitySelection, entities: Entity[]): void {
    const optionalPrimitiveProperties = schema
        .getProperties()
        .filter(isEntityPrimitiveProperty)
        .filter(property => property.isOptional());

    for (const property of optionalPrimitiveProperties) {
        if (entities.every(entity => entity[property.getName()] !== undefined)) {
            hydratedSelection[property.getName()] = true;
        }
    }

    const relations = schema.getProperties().filter(isEntityRelationProperty);

    for (const relation of relations) {
        if (relation.isOptional() && entities.some(entity => entity[relation.getName()] === undefined)) {
            continue;
        }

        const relatedEntities = relation.readValuesFlat(entities);

        if (!relatedEntities.length) {
            continue;
        }

        const relatedSchema = relation.getRelatedSchema();
        const relatedHydratedSelection = (hydratedSelection[relation.getName()] = getDefaultSelection(relatedSchema));
        getHydratedSelectionCore(relatedSchema, relatedHydratedSelection, relatedEntities);
    }
}

export function getHydratedSelection(schema: EntitySchema, entities: Entity[]): EntitySelection {
    if (!entities.length) {
        return {};
    }

    const hydratedSelection = getDefaultSelection(schema);
    getHydratedSelectionCore(schema, hydratedSelection, entities);

    return hydratedSelection;
}
