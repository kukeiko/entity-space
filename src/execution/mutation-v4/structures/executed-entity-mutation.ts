export class ExecutedEntityMutation<T> {
    constructor(next: T, previousEntities: T, errors: readonly Error[]) {
        this.#next = next;
        this.#previous = previousEntities;
        this.#errors = errors;
    }

    readonly #next: T;
    readonly #previous: T;
    readonly #errors: readonly Error[];

    getNext(): T {
        return this.#next;
    }

    getPrevious(): T {
        return this.#previous;
    }

    getErrors(): readonly Error[] {
        return this.#errors;
    }

    hasErrors(): boolean {
        return this.#errors.length > 0;
    }
}
