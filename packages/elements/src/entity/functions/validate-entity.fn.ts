import { isEnumPrimitive, isPrimitiveOfType, primitiveToString, primitiveTypeToString } from "@entity-space/utils";
import { isEntityPrimitiveProperty } from "../structures/entity-primitive-property";
import { isEntityRelationProperty } from "../structures/entity-relation-property";
import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";
import { findDiscriminatedSchemaOfEntity } from "./get-discriminated-schema-of-entity.fn";

export type EntityValidationErrors = Record<string, string>;

export function validateEntity(
    schema: EntitySchema,
    entity: Entity,
    pathPrefix?: string,
): EntityValidationErrors | undefined {
    const errors: EntityValidationErrors = {};

    if (schema.isUnionSchema()) {
        const discriminatedSchema = findDiscriminatedSchemaOfEntity(schema, entity);

        if (discriminatedSchema === undefined) {
            const key = schema.getDiscriminator().getName();
            const path = pathPrefix ? `${pathPrefix}.${key}` : key;
            const value = entity[key];

            return {
                [path]: `value does not match any schema of the union (got ${primitiveToString(value)})`,
            };
        }

        schema = discriminatedSchema;
    }

    const properties = schema.getPropertyRecord();

    for (const [key, property] of Object.entries(properties)) {
        const path = pathPrefix ? `${pathPrefix}.${key}` : key;

        if (entity[key] === undefined) {
            if (!property.isOptional()) {
                errors[path] = `property is required`;
            }
        } else if (entity[key] === null) {
            if (!property.isNullable()) {
                errors[path] = `property is not nullable`;
            }
        } else if (Array.isArray(entity[key])) {
            if (!property.isArray()) {
                errors[path] = `property is not an array`;
            } else if (isEntityPrimitiveProperty(property)) {
                const primitiveType = property.getPrimitiveType();

                entity[key].forEach((value, index) => {
                    if (!isPrimitiveOfType([primitiveType])(value)) {
                        if (isEnumPrimitive(primitiveType)) {
                            errors[`${path}[${index}]`] =
                                `value at index ${index} is not part of the enum (got ${value})`;
                        } else {
                            errors[`${path}[${index}]`] =
                                `value at index ${index} is not of type ${primitiveTypeToString(primitiveType)} (got ${primitiveToString(value)})`;
                        }
                    }
                });
            } else if (isEntityRelationProperty(property)) {
                entity[key].forEach((value, index) => {
                    const relatedErrors = validateEntity(property.getRelatedSchema(), value, `${path}[${index}]`);

                    if (relatedErrors !== undefined) {
                        Object.assign(errors, relatedErrors);
                    }
                });
            }
        } else if (isEntityPrimitiveProperty(property)) {
            const value = entity[key];
            const primitiveType = property.getPrimitiveType();

            if (!isPrimitiveOfType([primitiveType])(value)) {
                if (isEnumPrimitive(primitiveType)) {
                    errors[`${path}`] = `value is not part of the enum (got ${value})`;
                } else {
                    errors[`${path}`] =
                        `value is not of type ${primitiveTypeToString(primitiveType)} (got ${primitiveToString(value)})`;
                }
            }
        } else if (isEntityRelationProperty(property)) {
            const relatedErrors = validateEntity(property.getRelatedSchema(), entity[key], path);

            if (relatedErrors !== undefined) {
                Object.assign(errors, relatedErrors);
            }
        }
    }

    for (const key of Object.keys(entity).filter(key => !(key in properties))) {
        const path = pathPrefix ? `${pathPrefix}.${key}` : key;
        errors[path] = "property doesn't exist";
    }

    return Object.keys(errors).length ? errors : undefined;
}
