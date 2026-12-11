import { unique } from "@entity-space/utils";
import { AcceptedEntityMutation } from "../structures/accepted-entity-mutation";
import { EntityChangeGraph } from "../structures/entity-change-graph";

/**
 * Sorts accepted mutations so that each runs after the ones accepting the prerequisites of its changes
 * (see {@link EntityChangeGraph.linkPrerequisites}).
 */
export function sortAcceptedMutationsByDependency(
    acceptedMutations: readonly AcceptedEntityMutation[],
    changeGraph: EntityChangeGraph,
): AcceptedEntityMutation[] {
    const graph = new Map<AcceptedEntityMutation, AcceptedEntityMutation[]>();
    const inDegree = new Map<AcceptedEntityMutation, number>();

    for (const acceptedMutation of acceptedMutations) {
        graph.set(acceptedMutation, []);
        inDegree.set(acceptedMutation, 0);
    }

    for (const acceptedMutation of acceptedMutations) {
        const mutator = acceptedMutation.getMutator();
        const dependencies = unique(
            changeGraph
                .getChangesAcceptedBy(mutator)
                .flatMap(change => change.getPrerequisites())
                .map(prerequisite => prerequisite.getAcceptedBy()),
        );

        for (const dependency of dependencies) {
            if (dependency === undefined || dependency === mutator) {
                continue;
            }

            const dependentOn = acceptedMutations.find(candidate => candidate.getMutator() === dependency);

            if (dependentOn === undefined) {
                continue;
            }

            graph.get(dependentOn)!.push(acceptedMutation);
            inDegree.set(acceptedMutation, inDegree.get(acceptedMutation)! + 1);
        }
    }

    const queue = [...inDegree.entries()].filter(([, degree]) => degree === 0).map(([mutation]) => mutation);
    const sorted: AcceptedEntityMutation[] = [];

    while (queue.length) {
        const current = queue.shift()!;
        sorted.push(current);

        for (const neighbor of graph.get(current)!) {
            inDegree.set(neighbor, inDegree.get(neighbor)! - 1);

            if (inDegree.get(neighbor) === 0) {
                queue.push(neighbor);
            }
        }
    }

    if (sorted.length !== acceptedMutations.length) {
        throw new Error("cyclic mutation dependency");
    }

    return sorted;
}
