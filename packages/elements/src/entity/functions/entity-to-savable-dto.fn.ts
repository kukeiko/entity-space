import { EntityRelationSelection } from "../../selection/entity-selection";
import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";
import { entityHasId } from "./entity-has-id.fn";

export function entityToSavableDto(
    schema: EntitySchema,
    entity: Entity,
    selection?: EntityRelationSelection,
    includeId = false,
): Entity {
    const dto: Entity = {};
    const properties = schema.getProperties();
    selection = selection ?? {};
    const hasId = entityHasId(schema, entity);

    for (const property of properties) {
        const value = property.readValue(entity);

        if (value === undefined) {
            continue;
        }

        const skip = hasId
            ? property.isReadonly() && !(includeId && schema.isIdProperty(property))
            : !property.isCreatable();

        if (skip) {
            continue;
        } else if (property.isPrimitive()) {
            property.writeDtoValue(dto, value);
        } else if (property.isRelation() && selection[property.getName()]) {
            if (value === null) {
                property.writeDtoValue(dto, value);
            } else if (property.isArray()) {
                const relatedDtos = property
                    .readValue<Entity[]>(entity)
                    .map(entity =>
                        entityToSavableDto(
                            property.getRelatedSchema(),
                            entity,
                            selection[property.getName()],
                            includeId,
                        ),
                    );

                property.writeDtoValue(dto, relatedDtos);
            } else {
                const relatedDto = entityToSavableDto(
                    property.getRelatedSchema(),
                    property.readValue<Entity>(entity),
                    selection[property.getName()],
                    includeId,
                );

                property.writeDtoValue(dto, relatedDto);
            }
        }
    }

    return dto;
}
