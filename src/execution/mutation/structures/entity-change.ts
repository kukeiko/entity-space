import { Entity, EntitySchema } from "@entity-space/elements";
import { EntityCache } from "../../cache/components/entity-cache";
import { EntityMutator } from "../components/entity-mutator";

export const EntityChangeType = {
    Create: "create",
    Update: "update",
    Delete: "delete",
} as const;

export type EntityChangeType = (typeof EntityChangeType)[keyof typeof EntityChangeType];

export const EntityChangeStatus = {
    /** not yet dispatched to a mutator */
    Pending: "pending",
    /** dispatched to a mutator, waiting for it to finish */
    Running: "running",
    Succeeded: "succeeded",
    Failed: "failed",
    /** not dispatched because a change it depends on did not succeed */
    Blocked: "blocked",
} as const;

export type EntityChangeStatus = (typeof EntityChangeStatus)[keyof typeof EntityChangeStatus];

const icons: Record<EntityChangeType, string> = {
    [EntityChangeType.Create]: "🆕",
    [EntityChangeType.Delete]: "❌",
    [EntityChangeType.Update]: "✏️",
};

export class EntityChange {
    /**
     * @param next the entity as the user wants it to be (undefined for deletions)
     * @param previous the entity as it currently is (undefined for creations)
     */
    constructor(type: EntityChangeType, schema: EntitySchema, entityId?: Entity, next?: Entity, previous?: Entity) {
        this.#type = type;
        this.#schema = schema;
        this.#entityId = entityId;
        this.#next = next;
        this.#previous = previous;
    }

    readonly #type: EntityChangeType;
    readonly #schema: EntitySchema;
    readonly #entityId?: Entity;
    readonly #next?: Entity;
    readonly #previous?: Entity;
    #acceptedBy?: EntityMutator;
    readonly #prerequisites = new Set<EntityChange>();
    #status: EntityChangeStatus = EntityChangeStatus.Pending;
    #error?: Error;
    #errorPath?: string;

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

    getNext(): Entity | undefined {
        return this.#next;
    }

    getPrevious(): Entity | undefined {
        return this.#previous;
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

    /**
     * Declares that this change can only be made after the given one succeeded.
     */
    addPrerequisite(change: EntityChange): void {
        if (change !== this) {
            this.#prerequisites.add(change);
        }
    }

    getPrerequisites(): EntityChange[] {
        return Array.from(this.#prerequisites);
    }

    hasUnsuccessfulPrerequisite(): boolean {
        return this.getPrerequisites().some(prerequisite => prerequisite.isFailed() || prerequisite.isBlocked());
    }

    getStatus(): EntityChangeStatus {
        return this.#status;
    }

    isPending(): boolean {
        return this.#status === EntityChangeStatus.Pending;
    }

    isRunning(): boolean {
        return this.#status === EntityChangeStatus.Running;
    }

    isSucceeded(): boolean {
        return this.#status === EntityChangeStatus.Succeeded;
    }

    isFailed(): boolean {
        return this.#status === EntityChangeStatus.Failed;
    }

    isBlocked(): boolean {
        return this.#status === EntityChangeStatus.Blocked;
    }

    getError(): Error | undefined {
        return this.#error;
    }

    /**
     * Path of the property within the entity that caused the error, e.g. for validation errors.
     */
    getErrorPath(): string | undefined {
        return this.#errorPath;
    }

    start(): void {
        this.#status = EntityChangeStatus.Running;
    }

    succeed(): void {
        this.#status = EntityChangeStatus.Succeeded;
    }

    fail(error: Error, path?: string): void {
        this.#status = EntityChangeStatus.Failed;
        this.#error = error;
        this.#errorPath = path;
    }

    block(): void {
        this.#status = EntityChangeStatus.Blocked;
    }

    toString(): string {
        return `${icons[this.#type]} ${this.#schema.getName()}`;
    }
}
