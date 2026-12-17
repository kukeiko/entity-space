import {
    entitiesToCriterion,
    EntityQuery,
    EntityRelationSelection,
    EntitySchema,
    getDefaultSelection,
    relationEntries,
} from "@entity-space/elements";
import { isDefined, Path, readPath, unique } from "@entity-space/utils";
import { EntityCache } from "../../cache/components/entity-cache";
import { EntityMutator } from "../components/entity-mutator";
import { EntityChange, EntityChangeType } from "./entity-change";
import { EntityChangeNode } from "./entity-change-node";
import { EntityChangeSnapshot } from "./entity-change-snapshot";

export class EntityChangeGraph {
    constructor(
        schema: EntitySchema,
        selection: EntityRelationSelection,
        mutatedEntities: readonly EntityChangeNode[],
    ) {
        this.#schema = schema;
        this.#selection = selection;
        this.#changeNodes = mutatedEntities;
    }

    readonly #schema: EntitySchema;
    readonly #selection: EntityRelationSelection;
    readonly #changeNodes: readonly EntityChangeNode[];

    getSchema(): EntitySchema {
        return this.#schema;
    }

    getSelection(): EntityRelationSelection {
        return this.#selection;
    }

    getNodes(): readonly EntityChangeNode[] {
        return this.#changeNodes;
    }

    getOwningNodesFlat(): EntityChangeNode[] {
        return this.#changeNodes.flatMap(node => node.getOwningNodesFlat());
    }

    readPath(path: Path): EntityChangeGraph {
        const relatedSchema = this.#schema.getRelation(path).getRelatedSchema();
        const relatedSelection = readPath<EntityRelationSelection | undefined>(path, this.#selection) ?? {};

        return new EntityChangeGraph(
            relatedSchema,
            relatedSelection,
            this.#changeNodes.flatMap(mutatedEntity => mutatedEntity.readPath(path)),
        );
    }

    hasOpenChanges(): boolean {
        return this.#changeNodes.some(mutatedEntities => mutatedEntities.hasOpenChanges());
    }

    getOpenChanges(): EntityChange[] {
        return this.#changeNodes.flatMap(changeNode => changeNode.getOpenChanges());
    }

    getChangesFlat(): EntityChange[] {
        return this.#changeNodes.flatMap(mutatedEntity => mutatedEntity.getChangesFlat());
    }

    acceptChanges(
        mutator: EntityMutator,
        types: EntityChangeType[],
        selection: EntityRelationSelection,
        relatedTypes: EntityChangeType[] = types,
    ): boolean {
        let didAccept = false;

        for (const changeNode of this.#changeNodes) {
            if (changeNode.acceptChanges(mutator, types, selection, relatedTypes)) {
                didAccept = true;
            }
        }

        return didAccept;
    }

    toQuery(mutator: EntityMutator, selection: EntityRelationSelection, cache: EntityCache): EntityQuery {
        const rootCriterionEntityIds = this.#changeNodes
            .filter(mutatedEntity => mutatedEntity.hasChangesAcceptedBy(mutator, selection))
            .map(mutatedEntity => mutatedEntity.getEntityId(cache))
            .filter(isDefined);

        const rootCriterion = entitiesToCriterion(rootCriterionEntityIds, this.#schema.getIdPaths());

        for (const [relation, relatedSchema, relatedSelection] of relationEntries(this.#schema, selection)) {
            // [todo] ❌ implement
        }

        return new EntityQuery(this.#schema, getDefaultSelection(this.#schema, undefined, selection), rootCriterion);
    }

    /**
     * See {@link EntityChangeNode.linkPrerequisites}.
     */
    linkPrerequisites(): void {
        for (const changeNode of this.#changeNodes) {
            changeNode.linkPrerequisites();
        }
    }

    getChangesAcceptedBy(mutator: EntityMutator): EntityChange[] {
        return unique(this.getChangesFlat()).filter(change => change.isAcceptedBy(mutator));
    }

    /**
     * One snapshot per change, i.e. per changed entity (an entity occurring multiple times is only changed once).
     */
    toSnapshots(): EntityChangeSnapshot[] {
        const snapshots = new Map<EntityChange, EntityChangeSnapshot>();

        for (const [change, path] of this.#changeNodes.flatMap(node => node.getChangesWithPath())) {
            if (!snapshots.has(change)) {
                snapshots.set(change, new EntityChangeSnapshot(change, path));
            }
        }

        return Array.from(snapshots.values());
    }

    hasPendingChangesAcceptedBy(mutator: EntityMutator): boolean {
        return this.getChangesAcceptedBy(mutator).some(change => change.isPending());
    }

    hasFailedChanges(): boolean {
        return this.getChangesFlat().some(change => change.isFailed());
    }

    /**
     * Blocks pending changes that depend (directly or indirectly) on a change that failed or was blocked.
     */
    blockChangesWithUnsuccessfulPrerequisites(): void {
        const pending = unique(this.getChangesFlat()).filter(change => change.isPending());
        let didBlock = true;

        while (didBlock) {
            didBlock = false;

            for (const change of pending) {
                if (change.isPending() && change.hasUnsuccessfulPrerequisite()) {
                    change.block();
                    didBlock = true;
                }
            }
        }
    }

    blockPendingChanges(): void {
        for (const change of this.getChangesFlat()) {
            if (change.isPending()) {
                change.block();
            }
        }
    }
}
