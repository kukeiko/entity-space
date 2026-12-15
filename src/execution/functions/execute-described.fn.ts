import { Entity, EntityQuery, isHydrated, sortEntitiesByDefaultSorter } from "@entity-space/elements";
import { executeDescribedHydration } from "../hydration/functions/execute-described-hydration.fn";
import { executeDescribedSourcing } from "../sourcing/functions/execute-described-sourcing.fn";
import { DescribedEntityQueryExecution } from "../structures/described-entity-query-execution";
import { EntityQueryExecutionContext } from "../structures/entity-query-execution-context";

export async function executeDescribed(
    description: DescribedEntityQueryExecution,
    context: EntityQueryExecutionContext,
    query: EntityQuery,
): Promise<Entity[]> {
    let entities = await executeDescribedSourcing(description.getDescribedSourcing(), context, query);
    const describedHydration = description.getDescribedHydration();

    if (!describedHydration) {
        return entities;
    }

    entities = await executeDescribedHydration(
        query.getSchema(),
        entities,
        description.getDescribedSourcing().getAvailableSelection(),
        describedHydration,
        context,
        query.getCriterion(),
        query.getParameters()?.getValue(),
    );

    entities = entities.filter(entity => isHydrated(query.getSchema(), query.getSelection(), entity));

    if (query.getParameters() === undefined) {
        entities = sortEntitiesByDefaultSorter(query.getSchema(), entities);
    }

    return entities;
}
