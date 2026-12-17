import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";

/**
 * Returns the schema of the union that matches the discriminator value of the entity, or undefined if none does.
 */
export function findDiscriminatedSchemaOfEntity(schema: EntitySchema, entity: Entity): EntitySchema | undefined {
    if (!schema.isUnionSchema()) {
        throw new Error(`schema ${schema.getName()} is not a union schema`);
    }

    const discriminator = schema.getDiscriminator();
    const entityValue = discriminator.readValue(entity);

    return schema.getSchemas().find(candidate => candidate.getDiscriminator().getDefaultValue() === entityValue);
}

export function getDiscriminatedSchemaOfEntity(schema: EntitySchema, entity: Entity): EntitySchema {
    const discriminatedSchema = findDiscriminatedSchemaOfEntity(schema, entity);

    if (!discriminatedSchema) {
        throw new Error("did not find discriminated schema");
    }

    return discriminatedSchema;
}
