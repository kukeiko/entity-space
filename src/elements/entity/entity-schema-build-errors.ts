/**
 * Collects errors caused by invalid blueprints while building schemas, so that all of them can be reported at once
 * instead of the user having to fix them one by one.
 */
export class EntitySchemaBuildErrors {
    readonly #errors: [location: string, message: string][] = [];

    add(location: string, error: unknown): void {
        this.#errors.push([location, error instanceof Error ? error.message : String(error)]);
    }

    /**
     * Runs the given function, collecting a thrown error under the given location (e.g. "Schema.property").
     */
    run(location: string, fn: () => void): void {
        try {
            fn();
        } catch (error) {
            this.add(location, error);
        }
    }

    hasErrors(): boolean {
        return this.#errors.length > 0;
    }

    getMessages(): readonly string[] {
        return this.#errors.map(([location, message]) => `${location}: ${message}`);
    }

    throwIfAny(): void {
        if (!this.hasErrors()) {
            return;
        }

        const count = this.#errors.length;
        const lines = this.getMessages().map(message => `- ${message}`);

        throw new Error(
            [`invalid entity blueprints (${count} ${count === 1 ? "error" : "errors"}):`, ...lines].join("\n"),
        );
    }
}
