import { Entity, EntityBlueprint, EntityRelationSelection } from "@entity-space/elements";
import { MaybeAsync } from "@entity-space/utils";
import { EntityMutationContext } from "../structures/entity-mutation-context";

export type MutateEntityFn<B, S = {}> = (args: {
    entity: EntityBlueprint.Type<B>;
    selection: S;
    context: EntityMutationContext;
}) => MaybeAsync<EntityBlueprint.Type<B>>;

export type MutateEntitiesFn<B, S = {}> = (args: {
    entities: EntityBlueprint.Type<B>[];
    selection: S;
    context: EntityMutationContext;
}) => MaybeAsync<EntityBlueprint.Type<B>[]>;

export type DeleteEntityFn<B, S = {}> = (args: {
    entity: EntityBlueprint.Type<B>;
    selection: S;
    context: EntityMutationContext;
}) => MaybeAsync<void>;

export type DeleteEntitiesFn<B, S = {}> = (args: {
    entities: EntityBlueprint.Type<B>[];
    selection: S;
    context: EntityMutationContext;
}) => MaybeAsync<void>;

export type EntityMutationFn = (
    entities: Entity[],
    selection: EntityRelationSelection,
    context: EntityMutationContext,
) => Promise<Entity[]>;

export type EntityDeleteFn = (
    entities: Entity[],
    selection: EntityRelationSelection,
    context: EntityMutationContext,
) => Promise<Entity[]>;
