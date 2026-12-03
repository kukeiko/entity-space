import { entitiesToQuery, Entity, getDefaultSelection } from "@entity-space/elements";
import { EntityServiceContainer } from "../../entity-service-container";
import { EntityMutationOptions } from "../../execution-arguments.interface";
import { EntityMutationType } from "../structures/entity-mutation";
import { ExecutedEntityMutation } from "../structures/executed-entity-mutation";
import { PlannedEntityMutation } from "../structures/planned-entity-mutation";
import { executeAcceptedMutation } from "./execute-accepted-mutation.fn";

export async function executePlannedMutation(
    services: EntityServiceContainer,
    plannedMutation: PlannedEntityMutation,
    options: EntityMutationOptions,
): Promise<ExecutedEntityMutation<Entity[]>> {
    const context = plannedMutation.getContext();

    for (const accepted of plannedMutation.getAcceptedMutations()) {
        await executeAcceptedMutation(accepted, context, services.getTracing());
    }

    const schema = plannedMutation.getSchema();
    const mutation = plannedMutation.getMutation();
    const nextCache = context.getNextCache();
    const nextIds = mutation
        .getNextEntities()
        .map(nextEntity => nextCache.getCreatedId(schema, nextEntity) ?? nextEntity);
    const createdQuery = entitiesToQuery(
        schema,
        nextIds,
        getDefaultSelection(schema, undefined, mutation.getSelection()),
    );

    const result = context.getNextCache().query(createdQuery);

    if (options.cache) {
        const cache = services.getOrCreateCache(options.cache.key);

        if (mutation.getType() === EntityMutationType.Delete) {
            const deletedQuery = entitiesToQuery(
                mutation.getSchema(),
                mutation.getPreviousEntities() ?? [],
                getDefaultSelection(mutation.getSchema(), undefined, mutation.getSelection()),
            );
            cache.deleteQuery(deletedQuery);
        } else if (mutation.getType() === EntityMutationType.Save) {
            const cachedQuery = entitiesToQuery(
                mutation.getSchema(),
                result,
                getDefaultSelection(mutation.getSchema(), undefined, mutation.getSelection()),
            );
            cache.upsertQuery(cachedQuery, result);
        } else if (mutation.getType() === EntityMutationType.Sync) {
            // [todo] ❌ implement
        }
    }

    return new ExecutedEntityMutation(result, [], []);
}
