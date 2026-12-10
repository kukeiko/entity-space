import { Entity, EntityQuery, EntityRelationSelection, EntitySchema } from "@entity-space/elements";
import { EntityCache } from "../../cache/entity-cache";
import { EntityMutator } from "../components/entity-mutator";
import { EntityMutationFn } from "../types/mutate-entity-fn.type";
import { EntityChangeGraph } from "./entity-change-graph";
import { EntityMutationContext } from "./entity-mutation-context";

export class AcceptedEntityMutation {
    constructor(
        schema: EntitySchema,
        selection: EntityRelationSelection,
        mutatedEntities: EntityChangeGraph,
        mutator: EntityMutator,
        mutateFn: EntityMutationFn,
    ) {
        this.#schema = schema;
        this.#selection = selection;
        this.#mutatedEntities = mutatedEntities;
        this.#mutator = mutator;
        this.#mutateFn = mutateFn;
    }

    readonly #schema: EntitySchema;
    readonly #selection: EntityRelationSelection;
    readonly #mutatedEntities: EntityChangeGraph;
    readonly #mutator: EntityMutator;
    readonly #mutateFn: EntityMutationFn;

    getSchema(): EntitySchema {
        return this.#schema;
    }

    getSelection(): EntityRelationSelection {
        return this.#selection;
    }

    getMutatedEntities(): EntityChangeGraph {
        return this.#mutatedEntities;
    }

    getMutator(): EntityMutator {
        return this.#mutator;
    }

    toQuery(cache: EntityCache): EntityQuery {
        return this.#mutatedEntities.toQuery(this.#mutator, this.#selection, cache);
    }

    mutate(entities: Entity[], selection: EntityRelationSelection, context: EntityMutationContext): Promise<Entity[]> {
        return this.#mutateFn(entities, selection, context);
    }
}
