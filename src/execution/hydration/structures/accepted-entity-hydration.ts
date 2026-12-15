import { Entity, EntitySelection, selectionToString } from "@entity-space/elements";
import { EntityQueryExecutionContext } from "../../structures/entity-query-execution-context";

export type HydrateEntitiesFnInternal = (args: {
    entities: Entity[];
    selection: EntitySelection;
    context: EntityQueryExecutionContext;
    parameters?: Entity;
}) => Promise<void>;

export class AcceptedEntityHydration {
    constructor(
        acceptedSelection: EntitySelection,
        requiredSelection: EntitySelection,
        hydrateFn: HydrateEntitiesFnInternal,
    ) {
        this.#acceptedSelection = acceptedSelection;
        this.#requiredSelection = requiredSelection;
        this.#hydrateFn = hydrateFn;
    }

    readonly #acceptedSelection: EntitySelection;
    readonly #requiredSelection: EntitySelection;
    readonly #hydrateFn: HydrateEntitiesFnInternal;

    getAcceptedSelection(): EntitySelection {
        return this.#acceptedSelection;
    }

    getRequiredSelection(): EntitySelection {
        return this.#requiredSelection;
    }

    hydrateEntities(entities: Entity[], context: EntityQueryExecutionContext, parameters?: Entity): Promise<void> {
        return this.#hydrateFn({ entities, selection: this.#acceptedSelection, context, parameters });
    }

    toString(): string {
        // to make debugging easier. should not be relied upon as actual logic
        return selectionToString(this.#acceptedSelection);
    }
}
