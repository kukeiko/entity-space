import {
    Entity,
    EntityRelationProperty,
    EntityRelationSelection,
    EntitySchema,
    entityToId,
} from "@entity-space/elements";
import { isDefined, joinPaths, Path, toPathSegments } from "@entity-space/utils";
import { EntityCache } from "../../cache/components/entity-cache";
import { EntityMutator } from "../components/entity-mutator";
import { EntityChange, EntityChangeType } from "./entity-change";

export function createEntityChangeNode(
    schema: EntitySchema,
    selection: EntityRelationSelection,
    entity: Entity,
    changeType?: EntityChangeType,
): EntityChangeNode {
    const entityId = entityToId(schema, entity);
    const isDelete = changeType === EntityChangeType.Delete;
    const change =
        changeType === undefined
            ? undefined
            : new EntityChange(
                  changeType,
                  schema,
                  entityId,
                  isDelete ? undefined : entity,
                  isDelete ? entity : undefined,
              );
    return new EntityChangeNode(schema, selection, entityId, change);
}

export class EntityChangeNode {
    constructor(schema: EntitySchema, selection: EntityRelationSelection, entityId?: Entity, change?: EntityChange) {
        this.#schema = schema;
        this.#selection = selection;
        this.#entityId = entityId;
        this.#change = change;
    }

    readonly #schema: EntitySchema;
    readonly #selection: EntityRelationSelection;
    readonly #entityId?: Entity;
    readonly #change?: EntityChange;
    readonly #relatedChanges: Record<string, EntityChangeNode[]> = {};

    getSchema(): EntitySchema {
        return this.#schema;
    }

    getSelection(): EntityRelationSelection {
        return this.#selection;
    }

    getChange(): EntityChange | undefined {
        return this.#change;
    }

    getChangesFlat(): EntityChange[] {
        return [
            this.#change,
            ...Object.values(this.#relatedChanges)
                .flat()
                .flatMap(related => related.getChangesFlat()),
        ].filter(isDefined);
    }

    getEntityId(cache: EntityCache): Entity | undefined {
        if (this.#entityId === undefined) {
            return undefined;
        }

        const resolved = cache.getCreatedId(this.#schema, this.#entityId) ?? this.#entityId;

        return resolved;
    }

    addRelated(relation: EntityRelationProperty, related: EntityChangeNode): void {
        if (!this.#relatedChanges[relation.getName()]) {
            this.#relatedChanges[relation.getName()] = [];
        }

        this.#relatedChanges[relation.getName()].push(related);
    }

    getRelated(relation: string): EntityChangeNode[] {
        return this.#relatedChanges[relation] ?? [];
    }

    getAllRelated(): EntityChangeNode[] {
        return Object.values(this.#relatedChanges).flat();
    }

    /**
     * Related nodes of joined relations, i.e. entities persisted on their own (as opposed to embedded ones).
     */
    getJoinedRelated(): EntityChangeNode[] {
        return Object.entries(this.#relatedChanges)
            .filter(([relation]) => this.#schema.getRelation(relation).isJoined())
            .flatMap(([, related]) => related);
    }

    /**
     * The change of this node plus the changes of its (nested) embedded related nodes, which are persisted as part
     * of this node's entity.
     */
    getOwnChanges(): EntityChange[] {
        const embedded = Object.entries(this.#relatedChanges)
            .filter(([relation]) => this.#schema.getRelation(relation).isEmbedded())
            .flatMap(([, related]) => related);

        return [this.#change, ...embedded.flatMap(related => related.getOwnChanges())].filter(isDefined);
    }

    /**
     * All changes of this node and related nodes, paired with the relation path they occur at.
     */
    getChangesWithPath(path = ""): [EntityChange, string][] {
        const own: [EntityChange, string][] = this.#change === undefined ? [] : [[this.#change, path]];
        const related = Object.entries(this.#relatedChanges).flatMap(([relation, nodes]) =>
            nodes.flatMap(node => node.getChangesWithPath(path === "" ? relation : `${path}.${relation}`)),
        );

        return [...own, ...related];
    }

    /**
     * This node and all nodes related to it via joined relations, recursively.
     */
    getOwningNodesFlat(): EntityChangeNode[] {
        return [this, ...this.getJoinedRelated().flatMap(related => related.getOwningNodesFlat())];
    }

    readPath(path: Path): EntityChangeNode[] {
        const [next, ...others] = toPathSegments(path);
        const related = this.#relatedChanges[next] ?? [];

        if (!others.length) {
            return related;
        }

        const relatedPath = joinPaths(others);

        return related.flatMap(related => related.readPath(relatedPath));
    }

    isChangeAcceptedBy(mutator: EntityMutator): boolean {
        if (this.#change === undefined) {
            return false;
        }

        return this.#change.isAcceptedBy(mutator) ?? false;
    }

    /**
     * Whether this node or a related one has a change accepted by the mutator that is still to be dispatched.
     */
    hasChangesAcceptedBy(mutator: EntityMutator, selection: EntityRelationSelection): boolean {
        if (this.isChangeAcceptedBy(mutator) && this.#change?.isPending()) {
            return true;
        }

        for (const [relation, relatedChanges] of Object.entries(this.#relatedChanges)) {
            const relatedSelection = selection[relation];

            if (!relatedSelection) {
                continue;
            }

            if (relatedChanges.some(relatedChange => relatedChange.hasChangesAcceptedBy(mutator, relatedSelection))) {
                return true;
            }
        }

        return false;
    }

    hasOpenChanges(): boolean {
        if (this.#change && !this.#change.isAccepted()) {
            return true;
        }

        return Object.values(this.#relatedChanges).some(mutatedEntities =>
            mutatedEntities.some(mutatedEntity => mutatedEntity.hasOpenChanges()),
        );
    }

    getOpenChanges(): EntityChange[] {
        return [
            this.#change !== undefined && !this.#change.isAccepted() ? this.#change : undefined,
            ...Object.values(this.#relatedChanges)
                .flat()
                .flatMap(changeNode => changeNode.getOpenChanges()),
        ].filter(isDefined);
    }

    /**
     * @param types change types accepted on this node
     * @param relatedTypes change types accepted on related nodes (defaults to types)
     */
    acceptChanges(
        mutator: EntityMutator,
        types: EntityChangeType[],
        selection: EntityRelationSelection,
        relatedTypes: EntityChangeType[] = types,
    ): boolean {
        let didAccept = false;

        // a change can be shared by multiple nodes (same entity occurring multiple times), and must only be
        // accepted by one mutator
        if (this.#change && !this.#change.isAccepted() && this.#change.isType(types)) {
            this.#change.accept(mutator);
            didAccept = true;
        }

        for (const [relation, related] of Object.entries(this.#relatedChanges)) {
            const relatedSelection = selection[relation];

            if (!relatedSelection) {
                continue;
            }

            for (const relatedMutatedEntity of related) {
                if (relatedMutatedEntity.acceptChanges(mutator, relatedTypes, relatedSelection)) {
                    didAccept = true;
                }
            }
        }

        return didAccept;
    }

    /**
     * Links the changes of this node and its related nodes (recursively) by which one has to succeed before the other
     * can be made. These links decide both the order mutators are dispatched in and which changes are blocked if
     * another one did not succeed:
     * - outbound relation: the related entity is mutated first (its Id is needed for the join)
     * - inbound relation: the entity is mutated before the related ones, except for deletions, where the related
     *   entities are deleted first
     *
     * @param owningChange for embedded nodes: the change of the entity this one is embedded in, since embedded
     * entities are mutated as part of it.
     */
    linkPrerequisites(owningChange?: EntityChange): void {
        const selfChange = owningChange ?? this.#change;

        for (const [relationName, relatedChangeNodes] of Object.entries(this.#relatedChanges)) {
            const relation = this.#schema.getRelation(relationName);

            for (const relatedChangeNode of relatedChangeNodes) {
                const relatedChange = relatedChangeNode.getChange();

                if (!relation.isEmbedded() && relatedChange !== undefined && selfChange !== undefined) {
                    if (relation.isOutbound() || (relation.isInbound() && relatedChange.isDelete())) {
                        selfChange.addPrerequisite(relatedChange);
                    } else if (relation.isInbound()) {
                        relatedChange.addPrerequisite(selfChange);
                    }
                }

                relatedChangeNode.linkPrerequisites(relation.isEmbedded() ? selfChange : undefined);
            }
        }
    }
}
