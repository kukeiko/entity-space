import { Entity, EntityRelationSelection, EntitySchema } from "@entity-space/elements";

export const EntityMutationType = {
    Save: "save",
    Sync: "sync",
    Delete: "delete",
} as const;

export type EntityMutationType = (typeof EntityMutationType)[keyof typeof EntityMutationType];

export class EntityMutation {
    constructor(
        type: EntityMutationType,
        schema: EntitySchema,
        selection: EntityRelationSelection,
        next: readonly Entity[],
        previous?: readonly Entity[],
    ) {
        this.#type = type;
        this.#schema = schema;
        this.#selection = selection;
        this.#next = next;
        this.#previous = previous;
    }

    readonly #type: EntityMutationType;
    readonly #schema: EntitySchema;
    readonly #selection?: EntityRelationSelection;
    readonly #next: readonly Entity[];
    readonly #previous?: readonly Entity[];

    getType(): EntityMutationType {
        return this.#type;
    }

    isSave(): boolean {
        return this.#type === EntityMutationType.Save;
    }

    isSync(): boolean {
        return this.#type === EntityMutationType.Sync;
    }

    isDelete(): boolean {
        return this.#type === EntityMutationType.Delete;
    }

    getSchema(): EntitySchema {
        return this.#schema;
    }

    getSelection(): EntityRelationSelection | undefined {
        return this.#selection;
    }

    getNextEntities(): readonly Entity[] {
        return this.#next;
    }

    getPreviousEntities(): readonly Entity[] | undefined {
        return this.#previous;
    }
}
