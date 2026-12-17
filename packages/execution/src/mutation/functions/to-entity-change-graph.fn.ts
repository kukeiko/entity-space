import {
    Entity,
    EntityRelationSelection,
    EntitySchema,
    entityToId,
    isNewEntity,
    relationEntries,
    toEntityPairs,
} from "@entity-space/elements";
import { EntityChange, EntityChangeType } from "../structures/entity-change";
import { EntityChangeGraph } from "../structures/entity-change-graph";
import { createEntityChangeNode, EntityChangeNode } from "../structures/entity-change-node";
import { EntityMutation } from "../structures/entity-mutation";
import { EntityMutationContext } from "../structures/entity-mutation-context";
import { isEntityUpdateEqual } from "./is-entity-update-equal.fn";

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
                    change = new EntityChange(
                        EntityChangeType.Delete,
                        relatedSchema,
                        entityId,
                        undefined,
                        relatedEntity,
                    );
                }

                const mutatedEntity = new EntityChangeNode(relatedSchema, relatedSelection, entityId, change);
                parent.addRelated(relation, mutatedEntity);
                addInboundDeletions(context, mutatedEntity, relatedEntity);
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

type SaveChanges = Map<Entity, EntityChange | undefined>;

function createSaveChangeNode(
    changes: SaveChanges,
    schema: EntitySchema,
    selection: EntityRelationSelection,
    entity: Entity,
    previousEntity?: Entity,
): EntityChangeNode {
    const entityId = entityToId(schema, entity);

    // the same entity can occur multiple times in the graph: all occurrences share the same change so that
    // dependencies between mutators are found regardless of which occurrence the change ends up being accepted on.
    if (!changes.has(entity)) {
        let changeType: EntityChangeType | undefined;

        if (isNewEntity(schema, entity)) {
            changeType = EntityChangeType.Create;
        } else if (previousEntity === undefined) {
            changeType = EntityChangeType.Update;
        } else if (!isEntityUpdateEqual(schema, entity, previousEntity)) {
            changeType = EntityChangeType.Update;
        }

        changes.set(
            entity,
            changeType === undefined
                ? undefined
                : new EntityChange(changeType, schema, entityId, entity, previousEntity),
        );
    }

    return new EntityChangeNode(schema, selection, entityId, changes.get(entity));
}

function addRelatedSaves(
    context: EntityMutationContext,
    changes: SaveChanges,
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
                const previousEntity = context.getPreviousCache().get(relatedSchema, relatedEntity, relatedSelection);
                const entityChangeNode = createSaveChangeNode(
                    changes,
                    relatedSchema,
                    relatedSelection,
                    relatedEntity,
                    previousEntity,
                );
                parent.addRelated(relation, entityChangeNode);
                addRelatedSaves(context, changes, entityChangeNode, relatedEntity);
            }
        } else if (relation.isEmbedded()) {
            const previousRelatedEntities =
                previousParentEntity === undefined ? [] : relation.readValueAsArray(previousParentEntity);
            const pairs = toEntityPairs(relatedSchema, relatedEntities, previousRelatedEntities);

            // [todo] ❌ find removed previous embedded entities
            for (const [relatedEntity, previousRelatedEntity] of pairs) {
                // embedded entities of an entity occurring multiple times are also shared (see createSaveChangeNode)
                if (!changes.has(relatedEntity)) {
                    let changeType: EntityChangeType | undefined;

                    if (isNewParent) {
                        changeType = EntityChangeType.Create;
                    } else if (previousRelatedEntity === undefined) {
                        changeType = EntityChangeType.Update;
                    } else if (!isEntityUpdateEqual(relatedSchema, relatedEntity, previousRelatedEntity)) {
                        changeType = EntityChangeType.Update;
                    }

                    changes.set(
                        relatedEntity,
                        changeType === undefined
                            ? undefined
                            : new EntityChange(
                                  changeType,
                                  relatedSchema,
                                  entityToId(relatedSchema, relatedEntity),
                                  relatedEntity,
                                  previousRelatedEntity,
                              ),
                    );
                }

                const entityChangeNode = new EntityChangeNode(
                    relatedSchema,
                    relatedSelection,
                    entityToId(relatedSchema, relatedEntity),
                    changes.get(relatedEntity),
                );
                parent.addRelated(relation, entityChangeNode);
                addRelatedSaves(context, changes, entityChangeNode, relatedEntity);
            }
        }
    }
}

function getRootSaves(
    mutation: EntityMutation,
    context: EntityMutationContext,
    changes: SaveChanges,
): EntityChangeNode[] {
    if (!(mutation.isSave() || mutation.isSync())) {
        return [];
    }

    const schema = mutation.getSchema();
    const selection = mutation.getSelection() ?? {};

    return mutation.getNextEntities().map(savedEntity => {
        const previousEntity = context.getPreviousCache().get(schema, savedEntity, selection);
        const entityChangeNode = createSaveChangeNode(changes, schema, selection, savedEntity, previousEntity);
        addRelatedSaves(context, changes, entityChangeNode, savedEntity, previousEntity);

        return entityChangeNode;
    });
}

export function toEntityChangeGraph(mutation: EntityMutation, context: EntityMutationContext): EntityChangeGraph {
    const changes: SaveChanges = new Map();
    const rootDeletes = getRootDeletions(mutation, context);
    const rootSaves = getRootSaves(mutation, context, changes);

    // [todo] ❌ trim empty
    return new EntityChangeGraph(mutation.getSchema(), mutation.getSelection() ?? {}, [...rootDeletes, ...rootSaves]);
}
