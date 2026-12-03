import {
    Entity,
    EntityRelationProperty,
    EntityRelationSelection,
    EntitySchema,
    entityToId,
} from "@entity-space/elements";
import { isDefined, joinPaths, Path, toPathSegments } from "@entity-space/utils";
import { EntityCache } from "../../cache/entity-cache";
import { EntityMutator } from "../components/entity-mutator";
import { EntityChange, EntityChangeType } from "./entity-change";

export function createEntityChangeNode(
    schema: EntitySchema,
    selection: EntityRelationSelection,
    entity: Entity,
    changeType?: EntityChangeType,
): EntityChangeNode {
    const entityId = entityToId(schema, entity);
    const change = changeType === undefined ? undefined : new EntityChange(changeType, schema, entityId);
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

    hasChangesAcceptedBy(mutator: EntityMutator, selection: EntityRelationSelection): boolean {
        if (this.isChangeAcceptedBy(mutator)) {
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

    acceptChanges(mutator: EntityMutator, types: EntityChangeType[], selection: EntityRelationSelection): boolean {
        let didAccept = false;

        if (this.#change && this.#change.isType(types)) {
            this.#change.accept(mutator);
            didAccept = true;
        }

        for (const [relation, related] of Object.entries(this.#relatedChanges)) {
            const relatedSelection = selection[relation];

            if (!relatedSelection) {
                continue;
            }

            for (const relatedMutatedEntity of related) {
                if (relatedMutatedEntity.acceptChanges(mutator, types, relatedSelection)) {
                    didAccept = true;
                }
            }
        }

        return didAccept;
    }

    getMutatorDependencies(mutator: EntityMutator): EntityMutator[] {
        if (this.#change === undefined) {
            return this.getAllRelated().flatMap(relatedMutatedEntity =>
                relatedMutatedEntity.getMutatorDependencies(mutator),
            );
        }

        const selfAcceptedBy = this.#change.getAcceptedBy();

        if (selfAcceptedBy === undefined) {
            return this.getAllRelated().flatMap(relatedMutatedEntity =>
                relatedMutatedEntity.getMutatorDependencies(mutator),
            );
        } else if (mutator === selfAcceptedBy) {
            const mutators: EntityMutator[] = [];

            for (const [relationName, relatedMutatedEntities] of Object.entries(this.#relatedChanges)) {
                const relation = this.#schema.getRelation(relationName);

                for (const relatedMutatedEntity of relatedMutatedEntities) {
                    const relatedChange = relatedMutatedEntity.getChange();
                    const relatedChangeAcceptedBy = relatedChange?.getAcceptedBy();

                    if (relation.isEmbedded() || relatedChange === undefined || relatedChangeAcceptedBy === mutator) {
                        mutators.push(...relatedMutatedEntity.getMutatorDependencies(mutator));
                    } else if (relatedChangeAcceptedBy !== undefined && relatedChangeAcceptedBy !== mutator) {
                        if (relation.isOutbound() || (relation.isInbound() && relatedChange.isDelete())) {
                            mutators.push(relatedChangeAcceptedBy);
                        }
                    }
                }
            }

            return mutators;
        } else {
            const mutators: EntityMutator[] = [];

            for (const [relationName, relatedMutatedEntities] of Object.entries(this.#relatedChanges)) {
                const relation = this.#schema.getRelation(relationName);

                for (const relatedMutatedEntity of relatedMutatedEntities) {
                    const relatedChange = relatedMutatedEntity.getChange();
                    const relatedChangeAcceptedBy = relatedChange?.getAcceptedBy();

                    if (
                        relation.isEmbedded() ||
                        relatedChange === undefined ||
                        relatedChangeAcceptedBy === selfAcceptedBy
                    ) {
                        mutators.push(...relatedMutatedEntity.getMutatorDependencies(mutator));
                    } else if (relatedChangeAcceptedBy === mutator) {
                        if (relation.isInbound() && !relatedChange.isDelete()) {
                            mutators.push(selfAcceptedBy);
                        }
                    }
                }
            }

            return mutators;
        }
    }
}
