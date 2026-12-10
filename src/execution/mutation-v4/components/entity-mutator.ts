import { Entity, EntityRelationSelection } from "@entity-space/elements";
import { AcceptedEntityMutation } from "../structures/accepted-entity-mutation";
import { EntityChangeType } from "../structures/entity-change";
import { EntityMutationContext } from "../structures/entity-mutation-context";
import { EntityChangeGraph } from "../structures/entity-change-graph";

export type EntityMutationFn = (
    entities: Entity[],
    selection: EntityRelationSelection,
    context: EntityMutationContext,
) => Promise<Entity[]>;

export interface EntityMutator {
    getType(): EntityMutatorType;
    getSupportedChangeTypes(): EntityChangeType[];
    /**
     * @param acceptor the mutator that accepted changes are attributed to. Wrapping mutators (e.g. pathed ones) pass
     * themselves so that each accepted mutation has a distinct identity, even if the same inner mutator is reused.
     */
    accept(mutatedEntities: EntityChangeGraph, acceptor?: EntityMutator): AcceptedEntityMutation | undefined;
}

export const EntityMutatorType = {
    Create: "create",
    Update: "update",
    Delete: "delete",
    Save: "save",
} as const;

export type EntityMutatorType = (typeof EntityMutatorType)[keyof typeof EntityMutatorType];
