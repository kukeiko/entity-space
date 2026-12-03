import { readPath, writePath } from "@entity-space/utils";
import { EntityRelationSelection } from "../selection/entity-selection";
import { Entity } from "./entity";
import { isValidIdValue } from "./entity-has-id.fn";
import { EntitySchema } from "./schema/entity-schema";

// [todo] ❌ make safe for recursive schemas
export function assignTemporaryIds(
    schema: EntitySchema,
    entities: readonly Entity[],
    selection: EntityRelationSelection,
    startWith = -1,
): number {
    let nextId = startWith;

    if (schema.hasId()) {
        const lastIdPath = schema.getLastIdPath();
        const property = schema.getPrimitive(lastIdPath);

        for (const entity of entities) {
            // if (!entityHasId(schema, entity)) {
            if (!isValidIdValue(readPath(lastIdPath, entity))) {
                nextId--;
                writePath(lastIdPath, entity, property.isString() ? nextId.toString() : nextId);
            }
        }
    }

    for (const [key, selected] of Object.entries(selection)) {
        const relation = schema.getRelation(key);
        const relatedSchema = relation.getRelatedSchema();

        for (const entity of entities) {
            const related = relation.readValueAsArray(entity);
            nextId = assignTemporaryIds(relatedSchema, related, selected, nextId);
        }

        if (relation.isJoined()) {
            relation.writeJoins(entities);
        }
    }

    return nextId;
}
