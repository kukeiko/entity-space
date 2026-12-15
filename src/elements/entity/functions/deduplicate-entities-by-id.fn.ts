import { ComplexKeyMap } from "@entity-space/utils";
import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";

export function deduplicateEntitiesById(schema: EntitySchema, entities: readonly Entity[]): Entity[] {
    return new ComplexKeyMap(schema.getIdPaths(), entities).getAll();
}
