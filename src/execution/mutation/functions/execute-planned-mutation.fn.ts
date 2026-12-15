import { entitiesToQuery, Entity, EntitySchema, getDefaultSelection } from "@entity-space/elements";
import { EntityServiceContainer } from "../../components/entity-service-container";
import { EntityMutationOptions } from "../../types/execution-arguments.interface";
import { PlannedEntityMutation } from "../structures/planned-entity-mutation";
import { executeAcceptedMutation } from "./execute-accepted-mutation.fn";

/**
 * Writes only what is known to be persisted to the user's cache: the resulting previous entities, and removes
 * successfully deleted ones.
 */
function writeToUserCache(
    services: EntityServiceContainer,
    plannedMutation: PlannedEntityMutation<any>,
    options: EntityMutationOptions,
): void {
    if (!options.cache) {
        return;
    }

    const cache = services.getOrCreateCache(options.cache.key);
    const mutation = plannedMutation.getMutation();
    const schema = mutation.getSchema();
    const previous = plannedMutation.getPreviousEntities();

    if (previous.length) {
        const selection = getDefaultSelection(schema, undefined, mutation.getSelection());
        cache.upsertQuery(entitiesToQuery(schema, previous, selection), previous);
    }

    const deleted = new Map<EntitySchema, Entity[]>();

    for (const change of plannedMutation.getChangeGraph().getChangesFlat()) {
        const entity = change.getPrevious();

        if (change.isDelete() && change.isSucceeded() && entity !== undefined) {
            deleted.set(change.getSchema(), [...(deleted.get(change.getSchema()) ?? []), entity]);
        }
    }

    for (const [deletedSchema, entities] of deleted) {
        cache.deleteQuery(entitiesToQuery(deletedSchema, entities, getDefaultSelection(deletedSchema)));
    }
}

export async function executePlannedMutation(
    services: EntityServiceContainer,
    plannedMutation: PlannedEntityMutation<any>,
    options: EntityMutationOptions,
): Promise<void> {
    const context = plannedMutation.getContext();
    const changeGraph = plannedMutation.getChangeGraph();
    const notifyChanged = () => plannedMutation.notifyChanged();

    for (const accepted of plannedMutation.getAcceptedMutations()) {
        changeGraph.blockChangesWithUnsuccessfulPrerequisites();
        await executeAcceptedMutation(accepted, context, services.getTracing(), notifyChanged);

        if (options.stopOnFailure && changeGraph.hasFailedChanges()) {
            changeGraph.blockPendingChanges();
            break;
        }
    }

    // changes of mutators that were skipped entirely because everything they accepted was blocked
    changeGraph.blockChangesWithUnsuccessfulPrerequisites();
    notifyChanged();
    writeToUserCache(services, plannedMutation, options);
}
