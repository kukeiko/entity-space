import { EntitySchema } from "@entity-space/elements";
import { AcceptedEntityMutation } from "./accepted-entity-mutation";
import { EntityMutation } from "./entity-mutation";
import { EntityMutationContext } from "./entity-mutation-context";

export class PlannedEntityMutation {
    constructor(
        mutation: EntityMutation,
        acceptedMutations: readonly AcceptedEntityMutation[],
        context: EntityMutationContext,
    ) {
        this.#mutation = mutation;
        this.#acceptedMutations = acceptedMutations;
        this.#context = context;
    }

    readonly #mutation: EntityMutation;
    readonly #acceptedMutations: readonly AcceptedEntityMutation[];
    readonly #context: EntityMutationContext;

    getSchema(): EntitySchema {
        return this.#mutation.getSchema();
    }

    getMutation(): EntityMutation {
        return this.#mutation;
    }

    getAcceptedMutations(): readonly AcceptedEntityMutation[] {
        return this.#acceptedMutations;
    }

    getContext(): EntityMutationContext {
        return this.#context;
    }
}
