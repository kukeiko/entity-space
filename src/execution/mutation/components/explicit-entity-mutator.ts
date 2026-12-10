import { EntityRelationSelection, EntitySchema, intersectRelationSelection } from "@entity-space/elements";
import { AcceptedEntityMutation } from "../structures/accepted-entity-mutation";
import { EntityChangeType } from "../structures/entity-change";
import { EntityChangeGraph } from "../structures/entity-change-graph";
import { EntityMutationFn } from "../types/mutate-entity-fn.type";
import { EntityMutator, EntityMutatorType } from "./entity-mutator";

export class ExplicitEntityMutator implements EntityMutator {
    constructor(
        type: EntityMutatorType,
        schema: EntitySchema,
        mutateFn: EntityMutationFn,
        selection: EntityRelationSelection,
    ) {
        this.#type = type;
        this.#schema = schema;
        this.#mutateFn = mutateFn;
        this.#selection = selection;
    }

    readonly #type: EntityMutatorType;
    readonly #schema: EntitySchema;
    readonly #mutateFn: EntityMutationFn;
    readonly #selection: EntityRelationSelection;

    getType(): EntityMutatorType {
        return this.#type;
    }

    getSupportedChangeTypes(): EntityChangeType[] {
        return this.#type === EntityMutatorType.Save
            ? [EntityChangeType.Create, EntityChangeType.Update, EntityChangeType.Delete]
            : [this.#type];
    }

    accept(changeGraph: EntityChangeGraph, acceptor?: EntityMutator): AcceptedEntityMutation | undefined {
        if (changeGraph.getSchema().getName() !== this.#schema.getName()) {
            return undefined;
        }

        const selection = intersectRelationSelection(this.#selection, changeGraph.getSelection());

        const changeTypes: EntityChangeType[] =
            this.#type === EntityMutatorType.Save
                ? [EntityChangeType.Create, EntityChangeType.Update, EntityChangeType.Delete]
                : [this.#type];

        const acceptedBy = acceptor ?? this;
        const didAccept = changeGraph.acceptChanges(acceptedBy, changeTypes, selection);

        if (!didAccept) {
            return undefined;
        }

        return new AcceptedEntityMutation(
            this.#schema,
            selection,
            changeGraph,
            acceptedBy,
            (entities, selection, context) => this.#mutateFn(entities, selection, context),
        );
    }
}
