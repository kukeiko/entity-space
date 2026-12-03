import { Entity, EntitySchema } from "@entity-space/elements";
import { EntityCache } from "../../cache/entity-cache";
import { EntityMutator } from "../components/entity-mutator";

export const EntityChangeType = {
    Create: "create",
    Update: "update",
    Delete: "delete",
} as const;

export type EntityChangeType = (typeof EntityChangeType)[keyof typeof EntityChangeType];

const icons: Record<EntityChangeType, string> = {
    [EntityChangeType.Create]: "🆕",
    [EntityChangeType.Delete]: "❌",
    [EntityChangeType.Update]: "✏️",
};

export class EntityChange {
    constructor(type: EntityChangeType, schema: EntitySchema, entityId?: Entity) {
        this.#type = type;
        this.#schema = schema;
        this.#entityId = entityId;
    }

    readonly #type: EntityChangeType;
    readonly #schema: EntitySchema;
    readonly #entityId?: Entity;
    #acceptedBy?: EntityMutator;

    getType(): EntityChangeType {
        return this.#type;
    }

    isType(types: EntityChangeType[]): boolean {
        return types.includes(this.#type);
    }

    isCreate(): boolean {
        return this.#type === EntityChangeType.Create;
    }

    isUpdate(): boolean {
        return this.#type === EntityChangeType.Update;
    }

    isDelete(): boolean {
        return this.#type === EntityChangeType.Delete;
    }

    getSchema(): EntitySchema {
        return this.#schema;
    }

    getEntityId(cache: EntityCache): Entity | undefined {
        if (this.#entityId === undefined) {
            return undefined;
        }

        return cache.getCreatedId(this.#schema, this.#entityId) ?? this.#entityId;
    }

    accept(mutator: EntityMutator): void {
        this.#acceptedBy = mutator;
    }

    isAccepted(): boolean {
        return this.#acceptedBy !== undefined;
    }

    isAcceptedBy(mutator: EntityMutator): boolean {
        return this.#acceptedBy == mutator;
    }

    getAcceptedBy(): EntityMutator | undefined {
        return this.#acceptedBy;
    }

    toString(): string {
        return `${icons[this.#type]} ${this.#schema.getName()}`;
    }
}
