import {
    cloneSelection,
    EntitySchema,
    EntitySelection,
    intersectSelection,
    isSelectionSubsetOf,
    packEntitySelection,
    selectionToString,
    subtractSelection,
} from "@entity-space/elements";
import { AcceptedEntityHydration, HydrateEntitiesFnInternal } from "../structures/accepted-entity-hydration";
import { EntityHydrator } from "./entity-hydrator";

export class ExplicitEntityHydrator extends EntityHydrator {
    constructor(
        schema: EntitySchema,
        parametersSchema: EntitySchema | undefined,
        requiredSelection: EntitySelection,
        hydratedSelection: EntitySelection,
        hydrateFn: HydrateEntitiesFnInternal,
    ) {
        super();
        this.#schema = schema;
        this.#parametersSchema = parametersSchema;
        this.#requiredSelection = requiredSelection;
        this.#hydratedSelection = hydratedSelection;
        this.#hydrateFn = hydrateFn;
    }

    readonly #schema: EntitySchema;
    readonly #parametersSchema: EntitySchema | undefined;
    readonly #requiredSelection: EntitySelection;
    readonly #hydratedSelection: EntitySelection;
    readonly #hydrateFn: HydrateEntitiesFnInternal;

    override expand(schema: EntitySchema, openSelection: EntitySelection): false | EntitySelection {
        if (this.#schema.getName() !== schema.getName()) {
            return false;
        } else if (!intersectSelection(this.#hydratedSelection, openSelection)) {
            return false;
        } else if (subtractSelection(this.#requiredSelection, openSelection) === true) {
            return false;
        }

        return cloneSelection(this.#requiredSelection);
    }

    override accept(
        schema: EntitySchema,
        availableSelection: EntitySelection,
        openSelection: EntitySelection,
        parametersSchema?: EntitySchema,
    ): AcceptedEntityHydration | false {
        if (this.#schema.getName() !== schema.getName()) {
            return false;
        } else if (this.#parametersSchema?.getName() !== parametersSchema?.getName()) {
            return false;
        }

        if (!isSelectionSubsetOf(this.#requiredSelection, availableSelection)) {
            return false;
        }

        const acceptedSelection = intersectSelection(this.#hydratedSelection, openSelection);

        if (acceptedSelection === false) {
            return false;
        }

        return new AcceptedEntityHydration(acceptedSelection, this.#requiredSelection, args => this.#hydrateFn(args));
    }

    override toString(): string {
        // to make prettier tracing messages. should not be relied upon as actual logic
        return selectionToString(packEntitySelection(this.#schema, this.#hydratedSelection));
    }
}
