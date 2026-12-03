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
    accept(mutatedEntities: EntityChangeGraph): AcceptedEntityMutation | undefined;
}

export const EntityMutatorType = {
    Create: "create",
    Update: "update",
    Delete: "delete",
    Save: "save",
} as const;

export type EntityMutatorType = (typeof EntityMutatorType)[keyof typeof EntityMutatorType];
