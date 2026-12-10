import {
    assignTemporaryIds,
    Entity,
    EntityBlueprint,
    EntitySchema,
    PackedEntitySelection,
    SelectEntity,
    toRelationSelection,
    unpackSelection,
    writeRelationJoins,
} from "@entity-space/elements";
import { EntityMutationCacheOptions, EntityMutationOptions } from "./execution-arguments.interface";
import { EntityMutation, EntityMutationType } from "./mutation/structures/entity-mutation";
import { ExecutedEntityMutation } from "./mutation/structures/executed-entity-mutation";

// [todo] ❌ add method "markWriteRelationIdsOnly(selection)" (or similar) so user can have the option to have relation ids written without mutating the selected relation
export class EntityMutationBuilder<B, S extends PackedEntitySelection<EntityBlueprint.Type<B>> = {}> {
    constructor(
        schema: EntitySchema,
        mutate: (mutation: EntityMutation, options: EntityMutationOptions) => Promise<ExecutedEntityMutation<Entity[]>>,
    ) {
        this.#schema = schema;
        this.#mutateFn = mutate;
    }

    readonly #schema: EntitySchema;
    readonly #mutateFn: (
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

    save(
        next: EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>,
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>>>;
    save(
        next: EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>>;
    save(
        next: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<any>> {
        return this.#mutate(EntityMutationType.Save, !Array.isArray(next), next, previous);
    }

    sync(
        next: EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>,
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>>>;
    sync(
        next: EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>>;
    sync(
        next: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<any>> {
        return this.#mutate(EntityMutationType.Sync, !Array.isArray(next), next, previous);
    }

    delete(
        entity: EntityBlueprint.Type<B>,
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S> | undefined>>;
    delete(
        entities: EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>>;
    delete(entities: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[]): Promise<ExecutedEntityMutation<any>> {
        return this.#mutate(EntityMutationType.Delete, !Array.isArray(entities), [], entities);
    }

    #toMutationOptions(): EntityMutationOptions {
        return {
            cache: this.#cache === true ? { key: undefined } : this.#cache,
        };
    }

    async #mutate(
        type: EntityMutationType,
        isSingle: boolean,
        next: Entity | Entity[],
        previous?: Entity | Entity[],
    ): Promise<ExecutedEntityMutation<Entity | Entity[] | undefined>> {
        const selection = toRelationSelection(this.#schema, unpackSelection(this.#schema, this.#selection));
        let nextEntities = Array.isArray(next) ? next : [next];
        let previousEntities = previous === undefined ? undefined : Array.isArray(previous) ? previous : [previous];

        nextEntities = structuredClone(nextEntities);
        previousEntities = structuredClone(previousEntities);

        // [todo] ❌ .construct() should assign temporary ids instead, and assert usage of temporary ids here
        assignTemporaryIds(this.#schema, nextEntities, selection);
        writeRelationJoins(this.#schema, nextEntities, selection);

        const mutation = new EntityMutation(type, this.#schema, selection, nextEntities, previousEntities);

        const result = await this.#mutateFn(mutation, this.#toMutationOptions());

        if (isSingle) {
            return new ExecutedEntityMutation<Entity | undefined>(
                result.getNext()[0],
                result.getPrevious()[0],
                result.getErrors(),
            );
        } else {
            return result;
        }
    }
}

function toArray<T>(value: T | T[]): T[] {
    return Array.isArray(value) ? value : [value];
}
