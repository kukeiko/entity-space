import { Entity, EntityBlueprint, EntityRelationSelection } from "@entity-space/elements";
import { MaybeAsync } from "@entity-space/utils";
import { EntityMutatorContext } from "../structures/entity-mutator-context";

export type MutateEntityFn<B, S = {}> = (args: {
    entity: EntityBlueprint.Type<B>;
    selection: S;
    context: EntityMutatorContext;
}) => MaybeAsync<EntityBlueprint.Type<B>>;

export type MutateEntitiesFn<B, S = {}> = (args: {
    entities: EntityBlueprint.Type<B>[];
    selection: S;
    context: EntityMutatorContext;
}) => MaybeAsync<EntityBlueprint.Type<B>[]>;

export type DeleteEntityFn<B, S = {}> = (args: {
    entity: EntityBlueprint.Type<B>;
    selection: S;
    context: EntityMutatorContext;
}) => MaybeAsync<void>;

export type DeleteEntitiesFn<B, S = {}> = (args: {
    entities: EntityBlueprint.Type<B>[];
    selection: S;
    context: EntityMutatorContext;
}) => MaybeAsync<void>;

export type EntityMutationFn = (
    entities: Entity[],
    selection: EntityRelationSelection,
    context: EntityMutatorContext,
) => Promise<Entity[]>;

export type EntityDeleteFn = (
    entities: Entity[],
    selection: EntityRelationSelection,
    context: EntityMutatorContext,
) => Promise<Entity[]>;
