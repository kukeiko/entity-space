import { readPath, writePath } from "@entity-space/utils";
import { EntitySchema } from "../structures/entity-schema";
import { Entity } from "../types/entity";

export function entityToId(schema: EntitySchema, entity: Entity): Entity {
    const id: Entity = {};

    for (const idPath of schema.getIdPaths()) {
        writePath(idPath, id, readPath(idPath, entity));
    }

    return id;
}
