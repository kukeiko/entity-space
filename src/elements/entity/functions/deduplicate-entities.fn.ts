import { ComplexKeyMap } from "@entity-space/utils";
import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";

export function deduplicateEntities(schema: EntitySchema, entities: readonly Entity[]): Entity[] {
    const map = new ComplexKeyMap(schema.getIdPaths());

    for (const entity of entities) {
        map.set(entity, entity);
    }

    return map.getAll();
}
