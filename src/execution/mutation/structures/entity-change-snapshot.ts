import { Entity, EntitySchema } from "@entity-space/elements";
import { EntityChange, EntityChangeStatus, EntityChangeType } from "./entity-change";

/**
 * An immutable view of one planned change to one entity, e.g. to show the end user what is going to be changed
 * before executing a mutation, and how it went afterwards.
 */
export class EntityChangeSnapshot {
    constructor(change: EntityChange, path: string) {
        this.#type = change.getType();
        this.#schema = change.getSchema();
        this.#status = change.getStatus();
        this.#next = change.getNext();
        this.#previous = change.getPrevious();
        this.#path = path;
        this.#error = change.getError();
        this.#errorPath = change.getErrorPath();
    }

    readonly #type: EntityChangeType;
    readonly #schema: EntitySchema;
    readonly #status: EntityChangeStatus;
    readonly #next?: Entity;
    readonly #previous?: Entity;
    readonly #path: string;
    readonly #error?: Error;
    readonly #errorPath?: string;

    getType(): EntityChangeType {
        return this.#type;
    }

    getSchema(): EntitySchema {
        return this.#schema;
    }

    getStatus(): EntityChangeStatus {
        return this.#status;
    }

    /**
     * The entity as planned to be (undefined for deletions).
     */
    getNext(): Entity | undefined {
        return this.#next;
    }

    /**
     * The entity as it was when planning (undefined for creations).
     */
    getPrevious(): Entity | undefined {
        return this.#previous;
    }

    /**
     * Relation path from the mutated root entities to the changed entity, e.g. "" for a root and "songs.tags" for
     * the tags of the songs of the roots.
     */
    getPath(): string {
        return this.#path;
    }

    getError(): Error | undefined {
        return this.#error;
    }

    /**
     * Path of the property within the entity that caused the error, if the mutator reported one.
     */
    getErrorPath(): string | undefined {
        return this.#errorPath;
    }
}
