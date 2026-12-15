import { entitiesToCriterion } from "../../criteria/functions/entities-to-criterion.fn";
import { entityToSelection } from "../../entity/functions/entity-to-selection.fn";
import { EntitySchema } from "../../entity/structures/entity-schema";
import { Entity } from "../../entity/types/entity";
import { EntitySelection } from "../../selection/entity-selection";
import { EntityQuery } from "../entity-query";

export function entityToQuery(schema: EntitySchema, entity: Entity, selection?: EntitySelection): EntityQuery {
    const criterion = entitiesToCriterion([entity], schema.getIdPaths());
    selection = selection ?? entityToSelection(schema, entity);
    return new EntityQuery(schema, selection, criterion);
}
