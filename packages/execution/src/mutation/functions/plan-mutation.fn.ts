import {
    entitiesToQuery,
    Entity,
    EntityValidationError,
    getDefaultSelection,
    validateEntity,
} from "@entity-space/elements";
import { EntityServiceContainer } from "../../components/entity-service-container";
import { EntityMutationOptions } from "../../types/execution-arguments.interface";
import { EntityMutator } from "../components/entity-mutator";
import { AcceptedEntityMutation } from "../structures/accepted-entity-mutation";
import { EntityChangeGraph } from "../structures/entity-change-graph";
import { EntityMutation } from "../structures/entity-mutation";
import { EntityMutationContext } from "../structures/entity-mutation-context";
import { PlannedEntityMutation } from "../structures/planned-entity-mutation";
import { executePlannedMutation } from "./execute-planned-mutation.fn";
import { generatePathedMutators } from "./generate-pathed-mutators.fn";
import { sortAcceptedMutationsByDependency } from "./sort-accepted-mutations-by-dependency.fn";
import { toEntityChangeGraph } from "./to-entity-change-graph.fn";

function validateNextEntities(mutation: EntityMutation): EntityValidationError[] {
    const schema = mutation.getSchema();
    const validationErrors: EntityValidationError[] = [];

    for (const entity of mutation.getNextEntities()) {
        const errors = validateEntity(schema, entity);

        if (errors !== undefined) {
            validationErrors.push(new EntityValidationError(schema, entity, errors));
        }
    }

    return validationErrors;
}

export function planMutation<T = Entity[]>(
    services: EntityServiceContainer,
    mutation: EntityMutation,
    options: EntityMutationOptions,
): PlannedEntityMutation<T> {
    const execute = (plannedMutation: PlannedEntityMutation<T>) =>
        executePlannedMutation(services, plannedMutation, options);
    const context = new EntityMutationContext();
    const schema = mutation.getSchema();

    // validated before anything is written to the caches, as invalid entities could break them
    const validationErrors = validateNextEntities(mutation);

    if (validationErrors.length) {
        const emptyChangeGraph = new EntityChangeGraph(schema, mutation.getSelection() ?? {}, []);
        return new PlannedEntityMutation(mutation, emptyChangeGraph, [], context, execute, validationErrors);
    }

    const nextQuery = entitiesToQuery(
        mutation.getSchema(),
        mutation.getNextEntities(),
        getDefaultSelection(schema, undefined, mutation.getSelection()),
    );
    context.getNextCache().upsertQuery(nextQuery, mutation.getNextEntities());

    const previousEntities = mutation.getPreviousEntities();

    if (previousEntities !== undefined && previousEntities.length) {
        const previousQuery = entitiesToQuery(
            mutation.getSchema(),
            previousEntities,
            getDefaultSelection(schema, undefined, mutation.getSelection()),
        );
        context.getPreviousCache().upsertQuery(previousQuery, previousEntities);
    }

    const changeGraph = toEntityChangeGraph(mutation, context);

    if (!changeGraph.hasOpenChanges()) {
        // nothing to change
        return new PlannedEntityMutation(mutation, changeGraph, [], context, execute);
    }

    // get all mutators
    // [todo] ❌ those of type "save" have higher priority
    const mutators: EntityMutator[] = [
        ...services.getExplicitMutatorsFor(mutation.getSchema()),
        ...generatePathedMutators(services, mutation.getSchema(), mutation.getSelection() ?? {}),
    ];

    const allAccepted: AcceptedEntityMutation[] = [];

    for (const mutator of mutators) {
        const accepted = mutator.accept(changeGraph);

        if (!accepted) {
            continue;
        }

        allAccepted.push(accepted);

        if (!changeGraph.hasOpenChanges()) {
            break;
        }
    }

    if (changeGraph.hasOpenChanges()) {
        const openChanges = changeGraph.getOpenChanges();
        throw new Error(`not all mutations have been accepted: ${openChanges.join(", ")}`);
    }

    changeGraph.linkPrerequisites();
    const allAcceptedSorted = sortAcceptedMutationsByDependency(allAccepted, changeGraph);
    return new PlannedEntityMutation(mutation, changeGraph, allAcceptedSorted, context, execute);
}
