import {
    entitiesToCriterion,
    EntityQuery,
    EntityRelationSelection,
    EntitySchema,
    getDefaultSelection,
    relationEntries,
} from "@entity-space/elements";
import { isDefined, Path, readPath, unique } from "@entity-space/utils";
import { EntityCache } from "../../cache/entity-cache";
import { EntityMutator } from "../components/entity-mutator";
import { EntityChange, EntityChangeType } from "./entity-change";
import { EntityChangeNode } from "./entity-change-node";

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

    acceptChanges(mutator: EntityMutator, types: EntityChangeType[], selection: EntityRelationSelection): boolean {
        let didAccept = false;

        for (const changeNode of this.#changeNodes) {
            if (changeNode.acceptChanges(mutator, types, selection)) {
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

    getMutatorDependencies(mutator: EntityMutator): EntityMutator[] {
        return unique(this.#changeNodes.flatMap(mutatedEntity => mutatedEntity.getMutatorDependencies(mutator)));
    }
}
