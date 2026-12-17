import { EntityQuery } from "@entity-space/elements";
import { EntityServiceContainer } from "../components/entity-service-container";
import { EntityQueryExecutionContext } from "../structures/entity-query-execution-context";
import { describeQuery } from "./describe-query.fn";
import { executeDescribed } from "./execute-described.fn";

export async function executeQuery<T>(
    services: EntityServiceContainer,
    query: EntityQuery,
    context: EntityQueryExecutionContext,
): Promise<T[]> {
    const result = describeQuery(services, query);

    if (result === false) {
        throw new Error(`no sources/hydrators found that can execute query ${query}`);
    }

    const [description, expandedQuery] = result;

    return (await executeDescribed(description, context, expandedQuery)) as T[];
}
