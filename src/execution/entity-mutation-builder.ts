import {
    assignTemporaryIds,
    Entity,
    EntityBlueprint,
    EntityRelationSelection,
    EntitySchema,
    PackedEntitySelection,
    SelectEntity,
    toRelationSelection,
    unpackSelection,
    writeRelationJoins,
} from "@entity-space/elements";
import { EntityMutationCacheOptions, EntityMutationOptions } from "./execution-arguments.interface";
import { EntityMutation, EntityMutationType as EntityMutationTypeV4 } from "./mutation-v4/structures/entity-mutation";
import { ExecutedEntityMutation } from "./mutation-v4/structures/executed-entity-mutation";
import { EntityChangeset, EntityChangesetResultStatus } from "./mutation/entity-changeset";
import { EntityMutationType } from "./mutation/structures/entity-mutation";
import { EntityMutationError } from "./mutation/structures/entity-mutation-error";

export type CreateEntityChangesetFn = (args: {
    type: EntityMutationType;
    schema: EntitySchema;
    selection: EntityRelationSelection;
    next: readonly Entity[];
    previous: readonly Entity[];
    options: EntityMutationOptions;
}) => EntityChangeset;

// [todo] ❌ add method "markWriteRelationIdsOnly(selection)" (or similar) so user can have the option to have relation ids written without mutating the selected relation
// [todo] ❌ S is unused
export class EntityMutationBuilder<B, S extends PackedEntitySelection<EntityBlueprint.Type<B>> = {}> {
    constructor(
        schema: EntitySchema,
        createChangeset: CreateEntityChangesetFn,
        mutateV4: (mutation: EntityMutation, options: EntityMutationOptions) => Promise<Entity[]>,
        mutateV5: (
            mutation: EntityMutation,
            options: EntityMutationOptions,
        ) => Promise<ExecutedEntityMutation<Entity[]>>,
    ) {
        this.#schema = schema;
        this.#createChangeset = createChangeset;
        this.#mutateV4 = mutateV4;
        this.#mutateV5 = mutateV5;
    }

    readonly #schema: EntitySchema;
    readonly #createChangeset: CreateEntityChangesetFn;
    readonly #mutateV4: (mutation: EntityMutation, options: EntityMutationOptions) => Promise<Entity[]>;
    readonly #mutateV5: (
        mutation: EntityMutation,
        options: EntityMutationOptions,
    ) => Promise<ExecutedEntityMutation<Entity[]>>;
    #selection: PackedEntitySelection<EntityBlueprint.Type<B>> = {};
    #cache: EntityMutationCacheOptions | boolean = false;

    select<S extends PackedEntitySelection<EntityBlueprint.Type<B>>>(
        select: S | PackedEntitySelection<EntityBlueprint.Type<B>>,
    ): EntityMutationBuilder<B, S> {
        this.#selection = select;
        return this as any;
    }

    cache(options: EntityMutationCacheOptions | boolean): this {
        this.#cache = options;
        return this;
    }

    saveV5(
        next: SelectEntity<EntityBlueprint.Type<B>, S>,
        previous?: SelectEntity<EntityBlueprint.Type<B>, S>,
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>>>;
    saveV5(
        next: SelectEntity<EntityBlueprint.Type<B>, S>[],
        previous?: SelectEntity<EntityBlueprint.Type<B>, S>[],
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>>;
    saveV5(
        entities: SelectEntity<EntityBlueprint.Type<B>, S> | SelectEntity<EntityBlueprint.Type<B>, S>[],
        previous?: SelectEntity<EntityBlueprint.Type<B>, S> | SelectEntity<EntityBlueprint.Type<B>, S>[],
    ): Promise<
        ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S> | SelectEntity<EntityBlueprint.Type<B>, S>[]>
    > {
        return this.#doMutateV5(EntityMutationTypeV4.Save, entities, previous) as Promise<
            ExecutedEntityMutation<
                SelectEntity<EntityBlueprint.Type<B>, S> | SelectEntity<EntityBlueprint.Type<B>, S>[]
            >
        >;
    }

    save(
        entities: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>,
    ): Promise<EntityBlueprint.Type<B>[]> {
        return this.#mutate(EntityMutationTypeV4.Save, toArray(entities), previous ? toArray(previous) : []);
    }

    sync(
        entities: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>,
    ): Promise<EntityBlueprint.Type<B>[]> {
        return this.#mutate(EntityMutationTypeV4.Sync, toArray(entities), previous ? toArray(previous) : []);
    }

    delete(entities: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>): Promise<EntityBlueprint.Type<B>[]> {
        return this.#mutate(EntityMutationTypeV4.Delete, [], toArray(entities));
    }

    /**
     * Plans creating and updating the given entities (and selected related changes) without executing anything yet.
     */
    prepareSave_deleteMe(
        entities: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>,
    ): EntityChangeset<EntityBlueprint.Type<B>> {
        return this.#prepare(EntityMutationType.Save, toArray(entities), previous ? toArray(previous) : []);
    }

    /**
     * Like prepareSave(), but also plans deleting previous root entities that are missing from the given entities.
     */
    prepareSync_deleteMe(
        entities: EntityBlueprint.Type<B>[],
        previous: EntityBlueprint.Type<B>[],
    ): EntityChangeset<EntityBlueprint.Type<B>> {
        return this.#prepare(EntityMutationType.Sync, entities, previous);
    }

    /**
     * Plans deleting the given entities (and selected related inbound entities) without executing anything yet.
     */
    prepareDelete_deleteMe(
        entities: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>,
    ): EntityChangeset<EntityBlueprint.Type<B>> {
        return this.#prepare(EntityMutationType.Delete, [], toArray(entities));
    }

    /**
     * Shortcut for prepareSave() + execute(). Returns copies of the resulting next and previous entities.
     * Throws an EntityMutationError carrying the changeset if not all changes succeeded.
     */
    async save_deleteMe(
        entity: EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>,
    ): Promise<[EntityBlueprint.Type<B>, EntityBlueprint.Type<B>]>;
    async save_deleteMe(
        entities: EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B>[],
    ): Promise<[EntityBlueprint.Type<B>[], EntityBlueprint.Type<B>[]]>;
    async save_deleteMe(
        entities: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>[] | EntityBlueprint.Type<B>,
    ): Promise<
        [EntityBlueprint.Type<B>, EntityBlueprint.Type<B>] | [EntityBlueprint.Type<B>[], EntityBlueprint.Type<B>[]]
    > {
        const [next, persisted] = await this.#execute(this.prepareSave_deleteMe(entities, previous));

        if (Array.isArray(entities)) {
            return [next, persisted];
        } else {
            return [next[0], persisted[0]];
        }
    }

    /**
     * Shortcut for prepareSync() + execute(). Returns copies of the resulting next and previous entities.
     * Throws an EntityMutationError carrying the changeset if not all changes succeeded.
     */
    async sync_deleteMe(
        entities: EntityBlueprint.Type<B>[],
        previous: EntityBlueprint.Type<B>[],
    ): Promise<[EntityBlueprint.Type<B>[], EntityBlueprint.Type<B>[]]> {
        return this.#execute(this.prepareSync_deleteMe(entities, previous));
    }

    /**
     * Shortcut for prepareDelete() + execute(). Returns copies of the resulting next and previous entities.
     * Throws an EntityMutationError carrying the changeset if not all changes succeeded.
     */
    async delete_deleteMe(
        entity: EntityBlueprint.Type<B>,
    ): Promise<[EntityBlueprint.Type<B> | undefined, EntityBlueprint.Type<B> | undefined]>;
    async delete_deleteMe(
        entities: EntityBlueprint.Type<B>[],
    ): Promise<[EntityBlueprint.Type<B>[], EntityBlueprint.Type<B>[]]>;
    async delete_deleteMe(
        entities: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
    ): Promise<
        | [EntityBlueprint.Type<B> | undefined, EntityBlueprint.Type<B> | undefined]
        | [EntityBlueprint.Type<B>[], EntityBlueprint.Type<B>[]]
    > {
        const [next, previous] = await this.#execute(this.prepareDelete_deleteMe(entities));

        if (Array.isArray(entities)) {
            return [next, previous];
        } else {
            return [next[0], previous[0]];
        }
    }

    async #execute(
        changeset: EntityChangeset<EntityBlueprint.Type<B>>,
    ): Promise<[EntityBlueprint.Type<B>[], EntityBlueprint.Type<B>[]]> {
        const summary = await changeset.execute();

        if (summary.status !== EntityChangesetResultStatus.Succeeded) {
            throw new EntityMutationError(changeset as EntityChangeset, summary);
        }

        return [changeset.getNext(), changeset.getPrevious()];
    }

    #prepare(
        type: EntityMutationType,
        next: EntityBlueprint.Type<B>[],
        previous: EntityBlueprint.Type<B>[],
    ): EntityChangeset<EntityBlueprint.Type<B>> {
        return this.#createChangeset({
            type,
            schema: this.#schema,
            selection: toRelationSelection(this.#schema, unpackSelection(this.#schema, this.#selection)),
            next,
            previous,
            options: this.#toMutationOptions(),
        }) as EntityChangeset<EntityBlueprint.Type<B>>;
    }

    #toMutationOptions(): EntityMutationOptions {
        return {
            cache: this.#cache === true ? { key: undefined } : this.#cache,
        };
    }

    #mutate(
        type: EntityMutationType,
        next: EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B>[],
    ): Promise<EntityBlueprint.Type<B>[]> {
        const selection = toRelationSelection(this.#schema, unpackSelection(this.#schema, this.#selection));
        next = Array.isArray(next) ? next : [next];
        previous = previous === undefined ? undefined : Array.isArray(previous) ? previous : [previous];

        next = structuredClone(next);
        previous = structuredClone(previous);

        assignTemporaryIds(this.#schema, next, selection);
        writeRelationJoins(this.#schema, next, selection);

        const mutation = new EntityMutation(type, this.#schema, selection, next, previous);

        return this.#mutateV4(mutation, this.#toMutationOptions()) as Promise<EntityBlueprint.Type<B>[]>;
    }

    async #doMutateV5(
        type: EntityMutationType,
        next: Entity | Entity[],
        previous?: Entity | Entity[],
    ): Promise<ExecutedEntityMutation<Entity | Entity[]>> {
        const selection = toRelationSelection(this.#schema, unpackSelection(this.#schema, this.#selection));
        let isSingle = !Array.isArray(next);
        let nextEntities = Array.isArray(next) ? next : [next];
        let previousEntities = previous === undefined ? undefined : Array.isArray(previous) ? previous : [previous];

        nextEntities = structuredClone(nextEntities);
        previousEntities = structuredClone(previousEntities);

        // [todo] ❌ let .construct() should assign temporary ids instead, and assert usage of temporary ids here
        assignTemporaryIds(this.#schema, nextEntities, selection);
        writeRelationJoins(this.#schema, nextEntities, selection);

        const mutation = new EntityMutation(type, this.#schema, selection, nextEntities, previousEntities);

        if (isSingle) {
            const result = await this.#mutateV5(mutation, this.#toMutationOptions());

            return new ExecutedEntityMutation(result.getNext()[0], result.getPrevious()[0], result.getErrors());
        } else {
            return this.#mutateV5(mutation, this.#toMutationOptions());
        }
    }
}

function toArray<T>(value: T | T[]): T[] {
    return Array.isArray(value) ? value : [value];
}
