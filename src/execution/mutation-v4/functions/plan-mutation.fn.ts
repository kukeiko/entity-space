import { entitiesToQuery, getDefaultSelection } from "@entity-space/elements";
import { EntityServiceContainer } from "../../entity-service-container";
import { EntityMutator } from "../components/entity-mutator";
import { AcceptedEntityMutation } from "../structures/accepted-entity-mutation";
import { EntityMutation } from "../structures/entity-mutation";
import { EntityMutationContext } from "../structures/entity-mutation-context";
import { PlannedEntityMutation } from "../structures/planned-entity-mutation";
import { generatePathedMutators } from "./generate-pathed-mutators.fn";
import { sortAcceptedMutationsByDependency } from "./sort-accepted-mutations-by-dependency.fn";
import { toEntityChangeGraph } from "./to-entity-change-graph.fn";

export function planMutation(
    services: EntityServiceContainer,
    mutation: EntityMutation,
): PlannedEntityMutation | undefined {
    const context = new EntityMutationContext();
    const schema = mutation.getSchema();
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

    const mutatedEntities = toEntityChangeGraph(mutation, context);

    if (!mutatedEntities.hasOpenChanges()) {
        return undefined;
        // return context.getNextCache().query(nextQuery);
    }

    // get all mutators
    // [todo] ❌ those of type "save" have higher priority
    // [todo] ❌ need a true generator to support recursive schemas
    const mutators: EntityMutator[] = [
        ...services.getExplicitMutatorsV4For(mutation.getSchema()),
        ...generatePathedMutators(services, mutation.getSchema(), mutation.getSelection() ?? {}),
    ];

    const allAccepted: AcceptedEntityMutation[] = [];

    for (const mutator of mutators) {
        const accepted = mutator.accept(mutatedEntities);

        if (!accepted) {
            continue;
        }

        allAccepted.push(accepted);

        if (!mutatedEntities.hasOpenChanges()) {
            break;
        }
    }

    if (mutatedEntities.hasOpenChanges()) {
        const openChanges = mutatedEntities.getOpenChanges();
        throw new Error(`not all mutations have been accepted: ${openChanges.join(", ")}`);
    }

    const allAcceptedSorted = sortAcceptedMutationsByDependency(allAccepted, mutatedEntities);
    const plannedMutation = new PlannedEntityMutation(mutation, allAcceptedSorted, context);

    return plannedMutation;
}
