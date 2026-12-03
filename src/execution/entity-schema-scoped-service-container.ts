import {
    Entity,
    EntityBlueprint,
    EntityPageShape,
    EntityQueryShape,
    EntitySchema,
    EntitySortShape,
    getDefaultSelection,
    mergeSelection,
    PackedEntitySelection,
    packEntitySelection,
    SelectEntity,
    selectionToPaths,
    toRelationSelection,
    unpackSelection,
    unpackSelectionWithoutDefault,
    WhereEntityShape,
    whereEntityShapeToCriterionShape,
} from "@entity-space/elements";
import { Class, isDefined, MaybeAsync, unwrapMaybeAsync } from "@entity-space/utils";
import { EntityServiceContainer } from "./entity-service-container";
import { HydrateEntitiesFn } from "./hydration/entity-hydrator";
import { ExplicitEntityHydrator } from "./hydration/explicit-entity-hydrator";
import { EntityMutationFn as EntityMutationFnV4 } from "./mutation-v4/components/entity-mutator";
import { ExplicitEntityMutator as ExplicitEntityMutatorV4 } from "./mutation-v4/components/explicit-entity-mutator";
import { MutateEntitiesFn } from "./mutation-v4/types/mutate-entity-fn.type";
import {
    CreateEntitiesFn,
    CreateEntityFn,
    DeleteEntitiesFn,
    DeleteEntityFn,
    SaveEntitiesFn,
    SaveEntityFn,
    UpdateEntitiesFn,
    UpdateEntityFn,
} from "./mutation/entity-mutation-function.type";
import { EntityMutationFn, EntityMutatorType } from "./mutation/entity-mutator";
import { ExplicitEntityMutator } from "./mutation/explicit-entity-mutator";
import { EntityMutationContext } from "./mutation/structures/entity-mutation-context";
import { EntitySource, LoadEntitiesFn } from "./sourcing/entity-source";

export class EntitySchemaScopedServiceContainer<B> {
    constructor(
        services: EntityServiceContainer,
        schema: EntitySchema,
        addSourceFn: (source: EntitySource) => void,
        addHydratorFn: (hydrator: ExplicitEntityHydrator) => void,
        addMutatorFn: (mutator: ExplicitEntityMutator) => void,
        addMutatorV4Fn: (mutator: ExplicitEntityMutatorV4) => void,
    ) {
        this.#services = services;
        this.#schema = schema;
        this.#addSourceFn = addSourceFn;
        this.#addHydratorFn = addHydratorFn;
        this.#addMutatorFn = addMutatorFn;
        this.#addMutatorV4Fn = addMutatorV4Fn;
    }

    readonly #services: EntityServiceContainer;
    readonly #schema: EntitySchema;
    readonly #addSourceFn: (source: EntitySource) => void;
    readonly #addHydratorFn: (hydrator: ExplicitEntityHydrator) => void;
    readonly #addMutatorFn: (mutator: ExplicitEntityMutator) => void;
    readonly #addMutatorV4Fn: (mutator: ExplicitEntityMutatorV4) => void;

    addSource<
        W extends WhereEntityShape<EntityBlueprint.Type<B>>,
        S extends PackedEntitySelection<EntityBlueprint.Type<B>>,
        P,
        O extends PackedEntitySelection<EntityBlueprint.Type<B>>,
    >({
        where,
        select,
        load,
        paging,
        parameters,
        sortable,
    }: {
        where?: W | WhereEntityShape<EntityBlueprint.Type<B>>;
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        // [todo] ❌ apply same { required: boolean } option to the "parameters"
        paging?: boolean | { required: boolean };
        sortable?: O | PackedEntitySelection<EntityBlueprint.Type<B>>;
        parameters?: Class<P>;
        load: LoadEntitiesFn<B, W, S, P>;
    }): this {
        const criterionShape = where === undefined ? undefined : whereEntityShapeToCriterionShape(this.#schema, where);

        let sortShape: EntitySortShape | undefined;
        let pageShape: EntityPageShape | undefined;

        if (sortable !== undefined) {
            const sortableProperties = selectionToPaths(unpackSelectionWithoutDefault(this.#schema, sortable));

            if (!sortableProperties.length) {
                throw new Error("'sortable' can't be empty");
            }

            sortShape = new EntitySortShape(sortableProperties);

            if (paging === true || typeof paging === "object") {
                pageShape = new EntityPageShape(typeof paging === "object" && paging.required);
            }
        } else if (paging === true || typeof paging === "object") {
            throw new Error("'sortable' must be provided if paging is enabled");
        }

        const queryShape = new EntityQueryShape(
            this.#schema,
            // [todo] ❌ how come we have a function "unpackSelectionWithoutDefault()", yet we call the other variant that includes the default
            // and then we merge it with the default selection returned from "getDefaultSelection()"?
            mergeSelection(getDefaultSelection(this.#schema), unpackSelection(this.#schema, select ?? {})),
            criterionShape,
            parameters ? this.#services.getCatalog().getSchemaByBlueprint(parameters) : undefined,
            sortShape,
            pageShape,
        );

        // [todo] ❌ cast to any
        this.#addSourceFn(
            new EntitySource(this.#services.getTracing(), queryShape, load as any as LoadEntitiesFn, where),
        );

        return this;
    }

    addHydrator<S extends PackedEntitySelection<EntityBlueprint.Type<B>>, P>({
        hydrate,
        requires,
        select,
        parameters,
    }: {
        select: PackedEntitySelection<EntityBlueprint.Type<B>>;
        requires: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        hydrate: HydrateEntitiesFn<B, S, P>;
        parameters?: Class<P>;
    }): this {
        const parametersSchema = parameters ? this.#services.getCatalog().getSchemaByBlueprint(parameters) : undefined;

        this.#addHydratorFn(
            new ExplicitEntityHydrator(
                this.#schema,
                parametersSchema,
                unpackSelectionWithoutDefault(this.#schema, requires),
                unpackSelectionWithoutDefault(this.#schema, select),
                async ({ entities, selection, context, parameters }) => {
                    await hydrate({
                        entities: entities as SelectEntity<EntityBlueprint.Type<B>, S>[],
                        selection: selection as PackedEntitySelection<EntityBlueprint.Type<B>>,
                        context,
                        parameters: (parameters ?? {}) as EntityBlueprint.Type<P>,
                    });
                },
            ),
        );
        return this;
    }

    addSaveOneMutator<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>({
        save,
        select,
    }: {
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        save: SaveEntityFn<B, S>;
    }): this {
        const mutate: EntityMutationFn = (entities, selection, context) => {
            return this.#mutateEach(entities, context, entity =>
                save({
                    entity: entity as EntityBlueprint.Type<B>,
                    selection: packEntitySelection(this.#schema, selection) as S,
                    context,
                }),
            );
        };

        return this.#addMutator(EntityMutatorType.Save, mutate, select);
    }

    addSaveMutator<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>({
        save,
        select,
    }: {
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        save: SaveEntitiesFn<B, S>;
    }): this {
        const mutate: EntityMutationFn = (entities, selection, context) => {
            return unwrapMaybeAsync(
                save({
                    entities: entities as EntityBlueprint.Type<B>[],
                    selection: packEntitySelection(this.#schema, selection) as S,
                    context,
                }),
            );
        };

        return this.#addMutator(EntityMutatorType.Save, mutate, select);
    }

    addSaveMutatorV4<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>({
        save,
        select,
    }: {
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        save: MutateEntitiesFn<B, S>;
    }): this {
        const mutate: EntityMutationFnV4 = (entities, selection, context) => {
            return unwrapMaybeAsync(
                save({
                    entities: entities as EntityBlueprint.Type<B>[],
                    selection: packEntitySelection(this.#schema, selection) as S,
                    context,
                }),
            );
        };

        return this.#addMutatorV4(EntityMutatorType.Save, mutate, select);
    }

    addCreateOneMutator<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>({
        create,
        select,
    }: {
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        create: CreateEntityFn<B, S>;
    }): this {
        const mutate: EntityMutationFn = (entities, selection, context) => {
            return this.#mutateEach(entities, context, entity =>
                create({
                    entity: entity as EntityBlueprint.Type<B>,
                    selection: packEntitySelection(this.#schema, selection) as S,
                    context,
                }),
            );
        };

        return this.#addMutator(EntityMutatorType.Create, mutate, select);
    }

    addCreateMutator<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>({
        create,
        select,
    }: {
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        create: CreateEntitiesFn<B, S>;
    }): this {
        const mutate: EntityMutationFn = (entities, selection, context) => {
            return unwrapMaybeAsync(
                create({
                    entities: entities as EntityBlueprint.Type<B>[],
                    selection: packEntitySelection(this.#schema, selection) as S,
                    context,
                }),
            );
        };

        return this.#addMutator(EntityMutatorType.Create, mutate, select);
    }

    addUpdateOneMutator<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>({
        update,
        select,
    }: {
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        update: UpdateEntityFn<B, S>;
    }): this {
        const mutate: EntityMutationFn = (entities, selection, context) => {
            return this.#mutateEach(entities, context, entity =>
                update({
                    entity: entity as EntityBlueprint.Type<B>,
                    selection: packEntitySelection(this.#schema, selection) as S,
                    context,
                }),
            );
        };

        return this.#addMutator(EntityMutatorType.Update, mutate, select);
    }

    addUpdateMutator<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>({
        update,
        select,
    }: {
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        update: UpdateEntitiesFn<B, S>;
    }): this {
        const mutate: EntityMutationFn = (entities, selection, context) => {
            return unwrapMaybeAsync(
                update({
                    entities: entities as EntityBlueprint.Type<B>[],
                    selection: packEntitySelection(this.#schema, selection) as S,
                    context,
                }),
            );
        };

        return this.#addMutator(EntityMutatorType.Update, mutate, select);
    }

    addDeleteOneMutator<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>({
        delete: del,
        select,
    }: {
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        delete: DeleteEntityFn<B, S>;
    }): this {
        const mutate: EntityMutationFn = async (entities, selection, context) => {
            await this.#mutateEach(entities, context, async entity => {
                await unwrapMaybeAsync(
                    del({
                        entity: entity as EntityBlueprint.Type<B>,
                        selection: packEntitySelection(this.#schema, selection) as S,
                        context,
                    }),
                );

                return entity as EntityBlueprint.Type<B>;
            });

            return [];
        };

        return this.#addMutator(EntityMutatorType.Delete, mutate, select);
    }

    addDeleteMutator<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>({
        delete: del,
        select,
    }: {
        select?: S | PackedEntitySelection<EntityBlueprint.Type<B>>;
        delete: DeleteEntitiesFn<B, S>;
    }): this {
        const mutate: EntityMutationFn = async (entities, selection, context) => {
            await unwrapMaybeAsync(
                del({
                    entities: entities as EntityBlueprint.Type<B>[],
                    selection: packEntitySelection(this.#schema, selection) as S,
                    context,
                }),
            );

            return [];
        };

        return this.#addMutator(EntityMutatorType.Delete, mutate, select);
    }

    /**
     * Calls the given one-entity mutator for each entity, reporting thrown errors as failures of that entity.
     */
    async #mutateEach(
        entities: Entity[],
        context: EntityMutationContext,
        mutateOne: (entity: Entity) => MaybeAsync<EntityBlueprint.Type<B>>,
    ): Promise<Entity[]> {
        const mutated = await Promise.all(
            entities.map(async entity => {
                try {
                    return await unwrapMaybeAsync(mutateOne(entity));
                } catch (error) {
                    context.fail(entity, error);
                    return undefined;
                }
            }),
        );

        return mutated.filter(isDefined) as Entity[];
    }

    #addMutator(type: EntityMutatorType, mutate: EntityMutationFn, selection?: PackedEntitySelection): this {
        const relationSelection = toRelationSelection(this.#schema, unpackSelection(this.#schema, selection ?? {}));
        const mutator = new ExplicitEntityMutator(type, this.#schema, mutate, relationSelection);
        this.#addMutatorFn(mutator);

        this.#addMutatorV4(type, mutate as any, selection);

        return this;
    }

    #addMutatorV4(type: EntityMutatorType, mutate: EntityMutationFnV4, selection?: PackedEntitySelection): this {
        const relationSelection = toRelationSelection(this.#schema, unpackSelection(this.#schema, selection ?? {}));
        const mutator = new ExplicitEntityMutatorV4(type, this.#schema, mutate, relationSelection);
        this.#addMutatorV4Fn(mutator);

        return this;
    }
}
