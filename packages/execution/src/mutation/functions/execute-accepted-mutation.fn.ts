import {
    entitiesToQuery,
    Entity,
    entityHasId,
    EntityMap,
    EntityRelationProperty,
    EntityRelationSelection,
    EntitySchema,
    isNewEntity,
    relationEntries,
    toEntityPairs,
} from "@entity-space/elements";
import { isDefined } from "@entity-space/utils";
import { EntityCache } from "../../cache/components/entity-cache";
import { EntityQueryTracing } from "../../components/entity-query-tracing";
import { EntityMutator, EntityMutatorType } from "../components/entity-mutator";
import { AcceptedEntityMutation } from "../structures/accepted-entity-mutation";
import { EntityChangeNode } from "../structures/entity-change-node";
import { EntityMutationContext } from "../structures/entity-mutation-context";
import { EntityMutationFailure, EntityMutationFailures } from "../structures/entity-mutation-failures";
import { EntityMutatorContext } from "../structures/entity-mutator-context";
import { toEntityMutationFailures } from "./to-entity-mutation-failures.fn";

/**
 * Entities that have a change accepted by the given mutator, identified by Id (resolved via the cache, so entities
 * created by an earlier mutator are found by their created Id). Embedded changes count for the entity owning them.
 */
class AcceptedEntities {
    constructor(nodes: readonly EntityChangeNode[], mutator: EntityMutator, cache: EntityCache) {
        for (const node of nodes) {
            if (!node.getOwnChanges().some(change => change.isAcceptedBy(mutator))) {
                continue;
            }

            const schema = node.getSchema();
            const entityId = node.getEntityId(cache);

            if (schema.hasId() && entityId !== undefined) {
                this.#entities.addEntity(schema, entityId);
            } else {
                this.#schemasWithoutId.add(schema);
            }
        }
    }

    readonly #entities = new EntityMap();
    readonly #schemasWithoutId = new Set<EntitySchema>();

    has(schema: EntitySchema, entity: Entity): boolean {
        return schema.hasId() ? this.#entities.hasEntity(schema, entity) : this.#schemasWithoutId.has(schema);
    }
}

interface UpsertOutcome {
    /** entities to write to the next cache: persisted ones as returned, failed ones as dispatched */
    next: Entity[];
    /** entities to write to the previous cache: persisted ones as returned, failed ones as they were before */
    previous: Entity[];
}

function startChanges(nodes: readonly EntityChangeNode[], mutator: EntityMutator): void {
    for (const node of nodes) {
        for (const change of node.getOwnChanges()) {
            if (change.isAcceptedBy(mutator) && change.isPending()) {
                change.start();
            }
        }
    }
}

/**
 * Sets the status of each running change accepted by the mutator. Failing an entity also fails the entities nested
 * within it that were dispatched together with it.
 */
function finishChanges(
    nodes: readonly EntityChangeNode[],
    mutator: EntityMutator,
    failures: EntityMutationFailures,
    cache: EntityCache,
    inheritedFailure?: EntityMutationFailure,
): void {
    for (const node of nodes) {
        const schema = node.getSchema();
        const entityId = node.getEntityId(cache);
        const ownFailure = schema.hasId()
            ? entityId === undefined
                ? undefined
                : failures.get(schema, entityId)
            : failures.getAnyWithoutId(schema);
        const failure = ownFailure ?? inheritedFailure;

        for (const change of node.getOwnChanges()) {
            if (!change.isAcceptedBy(mutator) || !change.isRunning()) {
                continue;
            }

            if (failure === undefined) {
                change.succeed();
            } else {
                change.fail(failure.error, failure.path);
            }
        }

        finishChanges(
            node.getJoinedRelated(),
            mutator,
            failures,
            cache,
            failure === undefined ? undefined : { error: failure.error },
        );
    }
}

async function dispatch(
    acceptedMutation: AcceptedEntityMutation,
    dispatched: Entity[],
    mutatorContext: EntityMutatorContext,
): Promise<Entity[]> {
    try {
        return await acceptedMutation.mutate(dispatched, acceptedMutation.getSelection(), mutatorContext);
    } catch (error) {
        // a throwing mutator persisted nothing of what it was given
        for (const entity of dispatched) {
            mutatorContext.fail(entity, error);
        }

        return [];
    }
}

/**
 * Pairs dispatched with returned entities to find out which ones were persisted. Records entities with an accepted
 * change that were neither returned nor failed as failures, and collects created entities so their temporary Ids
 * can be replaced. Returned versions of failed entities are ignored, as failing an entity means it was not persisted.
 *
 * @param parent the persisted entity the dispatched ones are related to, and the relation they are related by
 */
function toUpsertOutcome(
    args: {
        failures: EntityMutationFailures;
        accepted: AcceptedEntities;
        previousCache: EntityCache;
        created: [EntitySchema, Entity, Entity][];
    },
    schema: EntitySchema,
    selection: EntityRelationSelection,
    dispatched: readonly Entity[],
    returned: readonly Entity[],
    parent?: { relation: EntityRelationProperty; entity: Entity },
): UpsertOutcome {
    // Collects what to write to the two caches afterwards: "next" is the state the user wants, "previous" is the state
    // that is known to be persisted.
    const outcome: UpsertOutcome = { next: [], previous: [] };

    // Step 1: pair every dispatched entity with the entity the mutator returned for it (if any).
    // failed entities are paired last so they can't be matched with the returned version of another one
    const failed = dispatched.filter(entity => args.failures.has(schema, entity));
    const pairs = toEntityPairs(
        schema,
        dispatched.filter(entity => !failed.includes(entity)),
        returned,
    );
    // remember which returned entities got paired, so we can find the extra ones at the end (step 5)
    const paired = new Set(pairs.map(([, returnedEntity]) => returnedEntity).filter(isDefined));

    // A mutator may return an entity even though it failed it (e.g. a one-entity mutator has to return something).
    // Those returned versions are paired with the failed entities so step 5 doesn't take them as persisted.
    // [todo] ❓ a failed create the mutator did not return can absorb an additional entity returned on the same level
    const remaining = returned.filter(entity => !paired.has(entity));

    for (const [, returnedEntity] of toEntityPairs(schema, failed, remaining)) {
        if (returnedEntity !== undefined) {
            paired.add(returnedEntity);
        }
    }

    // failed entities are paired with "nothing returned"
    pairs.push(...failed.map(entity => [entity, undefined] as [Entity, undefined]));

    for (const [dispatchedEntity, returnedEntity] of pairs) {
        // Step 2: a dispatched entity that came back empty without being reported as failed is a silent failure of
        // the mutator. Record it as failure - but only if one of its changes was accepted by this mutator; otherwise
        // it was just part of the dispatched graph (e.g. a related entity) and not this mutator's responsibility.
        if (
            returnedEntity === undefined &&
            !args.failures.has(schema, dispatchedEntity) &&
            args.accepted.has(schema, dispatchedEntity)
        ) {
            args.failures.add(schema, dispatchedEntity, { error: new Error("the mutator did not return this entity") });
        }

        // Step 3: failed / not returned entities were not persisted
        if (returnedEntity === undefined || args.failures.has(schema, dispatchedEntity)) {
            // not persisted: next keeps what the user wants, previous keeps what was persisted before
            const nextEntity = { ...dispatchedEntity };

            if (parent !== undefined && parent.relation.isInbound()) {
                // the dispatched entity still holds the join value of its parent as dispatched, which is a temporary
                // Id if the parent was just created. Without the persisted parent's join value, it would no longer be
                // related to its parent in the next cache.
                // [todo] ❓ alternative: apply created Ids (upsertCreated) only after writing the outcome to the next
                // cache, so that EntityStore.updateJoins() fixes stale join values. Not done for now since it relies
                // on ordering and on upsertQuery()'s eviction.
                parent.relation.writeJoin(parent.entity, nextEntity);
            }

            outcome.next.push(nextEntity);
            const previousEntity = entityHasId(schema, dispatchedEntity)
                ? args.previousCache.get(schema, dispatchedEntity)
                : undefined;

            if (previousEntity !== undefined) {
                outcome.previous.push(previousEntity);
            }

            continue;
        }

        // Step 4: the entity was persisted. A new entity had a temporary Id when dispatched and now has its real one;
        // remember the pair so the caller can swap the temporary Id for the real one in the cache.
        if (schema.hasId() && isNewEntity(schema, dispatchedEntity)) {
            args.created.push([schema, dispatchedEntity, returnedEntity]);
        }

        // Start both versions from what the mutator returned, then overwrite the relations below, since each related
        // entity can have succeeded or failed on its own and thus differ between next and previous.
        const nextEntity = { ...returnedEntity };
        const previousEntity = { ...returnedEntity };

        // recurse into the related entities that were dispatched together with this one
        for (const [relation, relatedSchema, relatedSelection] of relationEntries(schema, selection)) {
            if (relation.isEmbedded()) {
                // embedded entities are persisted as part of their owner
                continue;
            }

            const related = toUpsertOutcome(
                args,
                relatedSchema,
                relatedSelection,
                relation.readValueAsArray(dispatchedEntity),
                relation.readValueAsArray(returnedEntity),
                { relation, entity: returnedEntity },
            );

            // the recursion above must run regardless (it records failures and created entities), but the mutator
            // didn't return this relation, so there is nothing to replace on the entity
            if (!relation.hasValue(returnedEntity)) {
                continue;
            }

            if (relation.isArray()) {
                // replace the returned related entities by the per-cache outcome of the recursion
                relation.writeValue(nextEntity, related.next);
                relation.writeValue(previousEntity, related.previous);
            } else {
                // singular relation: fall back to the returned value in next if the related entity yielded nothing
                relation.writeValue(nextEntity, related.next[0] ?? relation.readValue(returnedEntity));

                if (related.previous[0] === undefined) {
                    // related entity isn't persisted (e.g. failed create), so previous must not reference it
                    delete previousEntity[relation.getName()];
                } else {
                    relation.writeValue(previousEntity, related.previous[0]);
                }
            }
        }

        outcome.next.push(nextEntity);
        outcome.previous.push(previousEntity);
    }

    // Step 5: entities the mutator returned in addition to the dispatched ones (neither paired with a persisted nor
    // with a failed one, e.g. side effects); they are taken as persisted and go into both caches unchanged
    const additional = returned.filter(entity => !paired.has(entity));
    outcome.next.push(...additional);
    outcome.previous.push(...additional);

    return outcome;
}

function writeToCache(cache: EntityCache, acceptedMutation: AcceptedEntityMutation, entities: readonly Entity[]): void {
    if (!entities.length) {
        return;
    }

    const schema = acceptedMutation.getSchema();
    const selection = acceptedMutation.getSelection();

    if (acceptedMutation.getMutator().getType() === EntityMutatorType.Save) {
        // `Save` uses upsertQuery() to make use of inbound relation cache eviction
        cache.upsertQuery(entitiesToQuery(schema, entities, selection), entities);
    } else {
        cache.upsert(schema, selection, entities);
    }
}

async function executeUpsert(
    acceptedMutation: AcceptedEntityMutation,
    context: EntityMutationContext,
    tracing: EntityQueryTracing,
    notifyChanged: () => void,
): Promise<void> {
    const schema = acceptedMutation.getSchema();
    const selection = acceptedMutation.getSelection();
    const mutator = acceptedMutation.getMutator();
    const graph = acceptedMutation.getChangeGraph();
    const nextCache = context.getNextCache();
    const previousCache = context.getPreviousCache();

    const dispatched = nextCache.query(acceptedMutation.toQuery(nextCache));
    startChanges(graph.getOwningNodesFlat(), mutator);
    notifyChanged();
    tracing.dispatchedToMutator(schema, mutator.getType(), dispatched);
    const mutatorContext = new EntityMutatorContext();

    // [todo] ❓ changes whose entities could not be queried are treated as succeeded
    const returned = dispatched.length ? await dispatch(acceptedMutation, dispatched, mutatorContext) : [];

    const failures = toEntityMutationFailures(schema, selection, dispatched, mutatorContext.getFailures());
    const accepted = new AcceptedEntities(graph.getOwningNodesFlat(), mutator, nextCache);
    const created: [EntitySchema, Entity, Entity][] = [];
    const outcome = toUpsertOutcome(
        { failures, accepted, previousCache, created },
        schema,
        selection,
        dispatched,
        returned,
    );

    // must happen before temporary Ids are replaced, as failures are identified by the dispatched Ids
    finishChanges(graph.getNodes(), mutator, failures, nextCache);

    for (const [createdSchema, dispatchedEntity, returnedEntity] of created) {
        nextCache.upsertCreated(createdSchema, dispatchedEntity, returnedEntity);
    }

    writeToCache(nextCache, acceptedMutation, outcome.next);
    writeToCache(previousCache, acceptedMutation, outcome.previous);
    notifyChanged();
}

async function executeDelete(
    acceptedMutation: AcceptedEntityMutation,
    context: EntityMutationContext,
    tracing: EntityQueryTracing,
    notifyChanged: () => void,
): Promise<void> {
    const schema = acceptedMutation.getSchema();
    const selection = acceptedMutation.getSelection();
    const mutator = acceptedMutation.getMutator();
    const graph = acceptedMutation.getChangeGraph();
    const previousCache = context.getPreviousCache();

    const dispatched = previousCache.query(acceptedMutation.toQuery(previousCache));
    startChanges(graph.getOwningNodesFlat(), mutator);
    notifyChanged();
    tracing.dispatchedToMutator(schema, mutator.getType(), dispatched);
    const mutatorContext = new EntityMutatorContext();

    if (dispatched.length) {
        await dispatch(acceptedMutation, dispatched, mutatorContext);
    }

    const failures = toEntityMutationFailures(schema, selection, dispatched, mutatorContext.getFailures());
    finishChanges(graph.getNodes(), mutator, failures, previousCache);

    // [todo] ❌ a failed delete of a nested entity is still removed from the previous cache together with its root
    const deleted = dispatched.filter(entity => !failures.has(schema, entity));

    if (deleted.length) {
        previousCache.deleteQuery(entitiesToQuery(schema, deleted, selection));
    }

    notifyChanged();
}

export async function executeAcceptedMutation(
    acceptedMutation: AcceptedEntityMutation,
    context: EntityMutationContext,
    tracing: EntityQueryTracing,
    notifyChanged: () => void,
): Promise<void> {
    if (!acceptedMutation.getChangeGraph().hasPendingChangesAcceptedBy(acceptedMutation.getMutator())) {
        // e.g. all changes are blocked
        return;
    } else if (acceptedMutation.getMutator().getType() === EntityMutatorType.Delete) {
        await executeDelete(acceptedMutation, context, tracing, notifyChanged);
    } else {
        await executeUpsert(acceptedMutation, context, tracing, notifyChanged);
    }
}
