import { Entity, EntityQuery, EntityRelationSelection, EntitySchema } from "@entity-space/elements";
import { EntityCache } from "../../cache/components/entity-cache";
import { EntityMutator } from "../components/entity-mutator";
import { EntityMutationFn } from "../types/mutate-entity-fn.type";
import { EntityChangeGraph } from "./entity-change-graph";
import { EntityMutatorContext } from "./entity-mutator-context";

export class AcceptedEntityMutation {
    constructor(
        schema: EntitySchema,
        selection: EntityRelationSelection,
        changeGraph: EntityChangeGraph,
        mutator: EntityMutator,
        mutateFn: EntityMutationFn,
    ) {
        this.#schema = schema;
        this.#selection = selection;
        this.#changeGraph = changeGraph;
        this.#mutator = mutator;
        this.#mutateFn = mutateFn;
    }

    readonly #schema: EntitySchema;
    readonly #selection: EntityRelationSelection;
    readonly #changeGraph: EntityChangeGraph;
    readonly #mutator: EntityMutator;
    readonly #mutateFn: EntityMutationFn;

    getSchema(): EntitySchema {
        return this.#schema;
    }

    getSelection(): EntityRelationSelection {
        return this.#selection;
    }

    getChangeGraph(): EntityChangeGraph {
        return this.#changeGraph;
    }

    getMutator(): EntityMutator {
        return this.#mutator;
    }

    toQuery(cache: EntityCache): EntityQuery {
        return this.#changeGraph.toQuery(this.#mutator, this.#selection, cache);
    }

    mutate(entities: Entity[], selection: EntityRelationSelection, context: EntityMutatorContext): Promise<Entity[]> {
        return this.#mutateFn(entities, selection, context);
    }
}
