import {
    entitiesToQuery,
    Entity,
    EntityRelationSelection,
    EntitySchema,
    isNewEntity,
    relationEntries,
    toEntityMap,
    toEntityPairs,
} from "@entity-space/elements";
import { EntityCache } from "../../cache/entity-cache";
import { EntityQueryTracing } from "../../entity-query-tracing";
import { EntityMutatorType } from "../components/entity-mutator";
import { AcceptedEntityMutation } from "../structures/accepted-entity-mutation";
import { EntityChangeGraph } from "../structures/entity-change-graph";
import { EntityMutationContext } from "../structures/entity-mutation-context";
import { EntityMutationOutcomes } from "../structures/entity-mutation-outcomes";

function upsertCreated(
    cache: EntityCache,
    schema: EntitySchema,
    selection: EntityRelationSelection,
    dispatched: Entity[],
    returned: Entity[],
): void {
    // match created ids with temporary ones. for each created id, replace temporary id in nextCache().
    const pairs = toEntityPairs(schema, dispatched, returned);

    for (const [dispatchedEntity, returnedEntity] of pairs) {
        if (returnedEntity === undefined) {
            throw new Error("mutator did not return all entities");
        }

        if (schema.hasId() && isNewEntity(schema, dispatchedEntity)) {
            // [todo] ❌ store temporaryId w/ createdId in context (or cache) so EntityWorkspace can make correct query
            // for returning entities to the user.
            cache.upsertCreated(schema, dispatchedEntity, returnedEntity);
        }

        for (const [relation, relatedSchema, relatedSelection] of relationEntries(schema, selection)) {
            const relatedDispatched = relation.readValueAsArray(dispatchedEntity);
            const relatedReturned = relation.readValueAsArray(returnedEntity);

            upsertCreated(cache, relatedSchema, relatedSelection, relatedDispatched, relatedReturned);
        }
    }
}

function toMutationOutcomes(
    schema: EntitySchema,
    selection: EntityRelationSelection,
    returned: Entity[],
    mutatedEntites: EntityChangeGraph,
    context: EntityMutationContext,
    cache: EntityCache,
): EntityMutationOutcomes {
    const outcomes = new EntityMutationOutcomes();
    const returnedMap = toEntityMap(schema, selection, returned);

    for (const entityChange of mutatedEntites.getChangesFlat()) {
        const schema = entityChange.getSchema();
        const entityId = entityChange.getEntityId(cache);

        if (entityId === undefined) {
            continue;
        }

        if (entityChange.isDelete()) {
            if (returnedMap.hasEntity(entityChange.getSchema(), entityId)) {
                outcomes.recordFailure(schema, entityId);
            } else {
                outcomes.recordDeletionSuccess(schema, entityId);
            }
        } else if (entityChange.isCreate()) {
            const createdEntityId = cache.getCreatedId(schema, entityId);

            if (createdEntityId === undefined) {
                // outcomes.recordCreationFailure(schema, entityId, `No created id found`);
            }
        }

        // [todo] ❌ implement remainder
    }

    return outcomes;
}

function applyOutcomes(
    acceptedMutation: AcceptedEntityMutation,
    returned: Entity[],
    mutatedEntites: EntityChangeGraph,
    cache: EntityCache,
    context: EntityMutationContext,
): void {}

async function executeUpsert(
    acceptedMutation: AcceptedEntityMutation,
    context: EntityMutationContext,
    tracing: EntityQueryTracing,
): Promise<void> {
    const schema = acceptedMutation.getSchema();
    const selection = acceptedMutation.getSelection();
    const nextCache = context.getNextCache();

    // dispatch to mutator
    const dispatched = nextCache.query(acceptedMutation.toQuery(nextCache));
    tracing.dispatchedToMutator(schema, acceptedMutation.getMutator().getType(), dispatched);
    const returned = await acceptedMutation.mutate(dispatched, selection, context);

    // match created ids with temporary ones. for each created id, replace temporary id in nextCache().
    upsertCreated(nextCache, schema, selection, dispatched, returned);

    // [todo] ❌ apply outcomes
    const previousCache = context.getPreviousCache();

    if (acceptedMutation.getMutator().getType() === EntityMutatorType.Save) {
        // `Save` uses upsertQuery() to make use of inbound relation cache eviction
        const upsertedQuery = entitiesToQuery(schema, returned, selection);
        nextCache.upsertQuery(upsertedQuery, returned);
        previousCache.upsertQuery(upsertedQuery, returned);
    } else {
        nextCache.upsert(schema, selection, returned);
        previousCache.upsert(schema, selection, returned);
    }
}

async function executeDelete(
    acceptedMutation: AcceptedEntityMutation,
    context: EntityMutationContext,
    tracing: EntityQueryTracing,
): Promise<void> {
    const schema = acceptedMutation.getSchema();
    const selection = acceptedMutation.getSelection();
    const previousCache = context.getPreviousCache();

    // dispatch to mutator
    const dispatched = previousCache.query(acceptedMutation.toQuery(previousCache));
    tracing.dispatchedToMutator(schema, acceptedMutation.getMutator().getType(), dispatched);
    // [todo] ❓ do we want to use returned to identify which ones did not succeed to delete?
    const returned = await acceptedMutation.mutate(dispatched, selection, context);

    const deletedQuery = entitiesToQuery(schema, dispatched, selection);
    previousCache.deleteQuery(deletedQuery);
}

export async function executeAcceptedMutation(
    acceptedMutation: AcceptedEntityMutation,
    context: EntityMutationContext,
    tracing: EntityQueryTracing,
): Promise<void> {
    if (acceptedMutation.getMutator().getType() === EntityMutatorType.Delete) {
        await executeDelete(acceptedMutation, context, tracing);
    } else {
        await executeUpsert(acceptedMutation, context, tracing);
    }
}
