import { Entity, entityToId, isNewEntity, relationEntries, toEntityPairs } from "@entity-space/elements";
import { isEntityUpdateEqual } from "../../mutation/functions/is-entity-update-equal.fn";
import { EntityChange, EntityChangeType } from "../structures/entity-change";
import { EntityChangeGraph } from "../structures/entity-change-graph";
import { createEntityChangeNode, EntityChangeNode } from "../structures/entity-change-node";
import { EntityMutation } from "../structures/entity-mutation";
import { EntityMutationContext } from "../structures/entity-mutation-context";

function addInboundDeletions(context: EntityMutationContext, parent: EntityChangeNode, parentEntity: Entity): void {
    const schema = parent.getSchema();

    for (const [relation, relatedSchema, relatedSelection] of relationEntries(schema, parent.getSelection())) {
        const relatedEntities = relation.readValueAsArray(parentEntity);

        for (const relatedEntity of relatedEntities) {
            let change: EntityChange | undefined;
            let entityId: Entity | undefined;

            if (relation.isJoined() && relation.isInbound()) {
                entityId = entityToId(relatedSchema, relatedEntity);

                if (!context.getNextCache().has(relatedSchema, relatedEntity)) {
                    change = new EntityChange(EntityChangeType.Delete, relatedSchema, entityId);
                }

                const mutatedEntity = new EntityChangeNode(relatedSchema, relatedSelection, entityId, change);
                parent.addRelated(relation, mutatedEntity);
                addInboundDeletions(context, mutatedEntity, relatedEntity);
            } else if (relation.isEmbedded()) {
                // [todo] ❌ comment back in once we have a failing test, see delete-misc.test
                // const mutatedEntity = new EntityChangeNode(relatedSchema, relatedSelection, entityId, change);
                // parent.addRelated(relation, mutatedEntity);
                // addInboundDeletions(context, mutatedEntity, relatedEntity);
            }
        }
    }
}

function getRootDeletions(mutation: EntityMutation, context: EntityMutationContext): EntityChangeNode[] {
    const previousEntities = mutation.getPreviousEntities();

    if (previousEntities === undefined || !(mutation.isDelete() || mutation.isSync())) {
        return [];
    }

    const schema = mutation.getSchema();
    const selection = mutation.getSelection() ?? {};
    const missingInNext = previousEntities.filter(entity => !context.getNextCache().has(schema, entity));

    const rootDeletions = missingInNext.map(deletedEntity => {
        const entityChangeNode = createEntityChangeNode(schema, selection, deletedEntity, EntityChangeType.Delete);
        addInboundDeletions(context, entityChangeNode, deletedEntity);

        return entityChangeNode;
    });

    return rootDeletions;
}

function addRelatedSaves(
    context: EntityMutationContext,
    visited: Set<Entity>,
    parent: EntityChangeNode,
    parentEntity: Entity,
    previousParentEntity?: Entity,
): void {
    const schema = parent.getSchema();
    const isNewParent = schema.hasId() && isNewEntity(schema, parentEntity);

    for (const [relation, relatedSchema, relatedSelection] of relationEntries(schema, parent.getSelection())) {
        if (previousParentEntity !== undefined) {
            if (relation.isJoined() && relation.isInbound()) {
                const previousRelatedEntities = relation.readValueAsArray(previousParentEntity);
                const deletedRelatedEntities = previousRelatedEntities.filter(
                    entity => !context.getNextCache().has(relatedSchema, entity),
                );

                for (const deletedRelatedEntity of deletedRelatedEntities) {
                    const entityChangeNode = createEntityChangeNode(
                        relatedSchema,
                        relatedSelection,
                        deletedRelatedEntity,
                        EntityChangeType.Delete,
                    );
                    addInboundDeletions(context, entityChangeNode, deletedRelatedEntity);
                    parent.addRelated(relation, entityChangeNode);
                }
            } else if (relation.isEmbedded()) {
                // [todo] ❌ implement
            }
        }

        const relatedEntities = relation.readValueAsArray(parentEntity);

        if (relation.isJoined()) {
            for (const relatedEntity of relatedEntities) {
                let changeType: EntityChangeType | undefined;
                const previousEntity = context.getPreviousCache().get(relatedSchema, relatedEntity, relatedSelection);

                if (!visited.has(relatedEntity)) {
                    visited.add(relatedEntity);

                    if (isNewEntity(relatedSchema, relatedEntity)) {
                        changeType = EntityChangeType.Create;
                    } else if (previousEntity === undefined) {
                        changeType = EntityChangeType.Update;
                    } else if (!isEntityUpdateEqual(relatedSchema, relatedEntity, previousEntity)) {
                        changeType = EntityChangeType.Update;
                    }
                }

                const entityChangeNode = createEntityChangeNode(
                    relatedSchema,
                    relatedSelection,
                    relatedEntity,
                    changeType,
                );
                parent.addRelated(relation, entityChangeNode);
                addRelatedSaves(context, visited, entityChangeNode, relatedEntity);
            }
        } else if (relation.isEmbedded()) {
            const previousRelatedEntities =
                previousParentEntity === undefined ? [] : relation.readValueAsArray(previousParentEntity);
            const pairs = toEntityPairs(relatedSchema, relatedEntities, previousRelatedEntities);

            // [todo] ❌ find removed previous embedded entities
            for (const [relatedEntity, previousRelatedEntity] of pairs) {
                let changeType: EntityChangeType | undefined;

                if (isNewParent) {
                    changeType = EntityChangeType.Create;
                } else if (previousRelatedEntity === undefined) {
                    changeType = EntityChangeType.Update;
                } else if (!isEntityUpdateEqual(relatedSchema, relatedEntity, previousRelatedEntity)) {
                    changeType = EntityChangeType.Update;
                }

                const entityChangeNode = createEntityChangeNode(
                    relatedSchema,
                    relatedSelection,
                    relatedEntity,
                    changeType,
                );
                parent.addRelated(relation, entityChangeNode);
                addRelatedSaves(context, visited, entityChangeNode, relatedEntity);
            }
        }
    }
}

function getRootSaves(
    mutation: EntityMutation,
    context: EntityMutationContext,
    visited: Set<Entity>,
): EntityChangeNode[] {
    if (!(mutation.isSave() || mutation.isSync())) {
        return [];
    }

    const schema = mutation.getSchema();
    const selection = mutation.getSelection() ?? {};

    return mutation.getNextEntities().map(savedEntity => {
        const previousEntity = context.getPreviousCache().get(schema, savedEntity, selection);
        let changeType: EntityChangeType | undefined;

        if (!visited.has(savedEntity)) {
            visited.add(savedEntity);

            if (isNewEntity(schema, savedEntity)) {
                changeType = EntityChangeType.Create;
            } else if (previousEntity === undefined) {
                changeType = EntityChangeType.Update;
            } else if (!isEntityUpdateEqual(schema, savedEntity, previousEntity)) {
                changeType = EntityChangeType.Update;
            }
        }

        const entityChangeNode = createEntityChangeNode(schema, selection, savedEntity, changeType);
        addRelatedSaves(context, visited, entityChangeNode, savedEntity, previousEntity);

        return entityChangeNode;
    });
}

export function toEntityChangeGraph(mutation: EntityMutation, context: EntityMutationContext): EntityChangeGraph {
    const visited = new Set<Entity>();
    const rootDeletes = getRootDeletions(mutation, context);
    // [todo] ❌ what about duplicates?
    const rootSaves = getRootSaves(mutation, context, visited);

    // [todo] ❌ trim empty
    return new EntityChangeGraph(mutation.getSchema(), mutation.getSelection() ?? {}, [...rootDeletes, ...rootSaves]);
}
