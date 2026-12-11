import { EntityChangeSnapshot } from "./entity-change-snapshot";

export class ExecutedEntityMutation<T> {
    constructor(next: T, previous: T, errors: readonly Error[], changes: readonly EntityChangeSnapshot[]) {
        this.#next = next;
        this.#previous = previous;
        this.#errors = errors;
        this.#changes = changes;
    }

    readonly #next: T;
    readonly #previous: T;
    readonly #errors: readonly Error[];
    readonly #changes: readonly EntityChangeSnapshot[];

    /**
     * The state the user wanted to reach, with created Ids applied. Equals {@link getPrevious} if all changes
     * succeeded.
     */
    getNext(): T {
        return this.#next;
    }

    /**
     * The state known to be persisted. Feed it back together with (an edited) {@link getNext} to retry.
     */
    getPrevious(): T {
        return this.#previous;
    }

    getErrors(): readonly Error[] {
        return this.#errors;
    }

    hasErrors(): boolean {
        return this.#errors.length > 0;
    }

    getChanges(): readonly EntityChangeSnapshot[] {
        return this.#changes;
    }
}
