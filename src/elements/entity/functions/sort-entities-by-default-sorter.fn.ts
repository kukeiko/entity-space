import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";

export function sortEntitiesByDefaultSorter(schema: EntitySchema, entities: readonly Entity[]): Entity[] {
    const sorter = schema.getSorter();

    if (sorter) {
        return entities.slice().sort(sorter);
    } else {
        return entities.slice();
    }
}
