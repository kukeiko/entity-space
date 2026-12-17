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
import { EntityMutation, EntityMutationType } from "../mutation/structures/entity-mutation";
import { ExecutedEntityMutation } from "../mutation/structures/executed-entity-mutation";
import { PlannedEntityMutation } from "../mutation/structures/planned-entity-mutation";
import { EntityMutationCacheOptions, EntityMutationOptions } from "../types/execution-arguments.interface";

/**
 * Builds a mutation from "next" (the state the user wants to reach) and "previous" (the state the user currently
 * has). An executed mutation returns next and previous again: on full success they are equal; on partial success
 * they can be fed back into a new mutation to retry.
 */
export class EntityMutationBuilder<B, S extends PackedEntitySelection<EntityBlueprint.Type<B>> = {}> {
    constructor(
        schema: EntitySchema,
        plan: (mutation: EntityMutation, options: EntityMutationOptions) => PlannedEntityMutation<any>,
    ) {
        this.#schema = schema;
        this.#planFn = plan;
    }

    readonly #schema: EntitySchema;
    readonly #planFn: (mutation: EntityMutation, options: EntityMutationOptions) => PlannedEntityMutation<any>;
    #selection: PackedEntitySelection<EntityBlueprint.Type<B>> = {};
    #cache: EntityMutationCacheOptions | boolean = false;
    #stopOnFailure = false;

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

    /**
     * Stop dispatching changes once one failed. By default, only changes depending on a failed one are skipped and
     * unrelated changes are still made.
     */
    stopOnFailure(stop = true): this {
        this.#stopOnFailure = stop;
        return this;
    }

    /**
     * Plans creating/updating next (and its selected related entities) without executing it, e.g. to show the end
     * user the changes before saving. Previous roots missing in next are not deleted.
     */
    prepareSave(
        next: EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>,
    ): PlannedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>>;
    prepareSave(
        next: EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B>[],
    ): PlannedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>;
    prepareSave(
        next: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
    ): PlannedEntityMutation<any> {
        return this.#prepare(EntityMutationType.Save, !Array.isArray(next), next, previous);
    }

    /**
     * Like {@link prepareSave}, but also deletes previous roots missing in next.
     */
    prepareSync(
        next: EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>,
    ): PlannedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>>;
    prepareSync(
        next: EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B>[],
    ): PlannedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>;
    prepareSync(
        next: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
    ): PlannedEntityMutation<any> {
        return this.#prepare(EntityMutationType.Sync, !Array.isArray(next), next, previous);
    }

    /**
     * Plans deleting the given entities (and their selected inbound related entities) without executing it.
     */
    prepareDelete(
        entity: EntityBlueprint.Type<B>,
    ): PlannedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S> | undefined>;
    prepareDelete(
        entities: EntityBlueprint.Type<B>[],
    ): PlannedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>;
    prepareDelete(entities: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[]): PlannedEntityMutation<any> {
        return this.#prepare(EntityMutationType.Delete, !Array.isArray(entities), [], entities);
    }

    save(
        next: EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>,
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>>>;
    save(
        next: EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>>;
    async save(
        next: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<any>> {
        return this.#prepare(EntityMutationType.Save, !Array.isArray(next), next, previous).execute();
    }

    sync(
        next: EntityBlueprint.Type<B>,
        previous?: EntityBlueprint.Type<B>,
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>>>;
    sync(
        next: EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>>;
    async sync(
        next: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
        previous?: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<any>> {
        return this.#prepare(EntityMutationType.Sync, !Array.isArray(next), next, previous).execute();
    }

    delete(
        entity: EntityBlueprint.Type<B>,
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S> | undefined>>;
    delete(
        entities: EntityBlueprint.Type<B>[],
    ): Promise<ExecutedEntityMutation<SelectEntity<EntityBlueprint.Type<B>, S>[]>>;
    async delete(entities: EntityBlueprint.Type<B> | EntityBlueprint.Type<B>[]): Promise<ExecutedEntityMutation<any>> {
        return this.#prepare(EntityMutationType.Delete, !Array.isArray(entities), [], entities).execute();
    }

    #toMutationOptions(): EntityMutationOptions {
        return {
            cache: this.#cache === true ? { key: undefined } : this.#cache,
            stopOnFailure: this.#stopOnFailure,
        };
    }

    #prepare(
        type: EntityMutationType,
        isSingle: boolean,
        next: Entity | Entity[],
        previous?: Entity | Entity[],
    ): PlannedEntityMutation<any> {
        const selection = toRelationSelection(this.#schema, unpackSelection(this.#schema, this.#selection));
        let nextEntities = Array.isArray(next) ? next : [next];
        let previousEntities = previous === undefined ? undefined : Array.isArray(previous) ? previous : [previous];

        nextEntities = structuredClone(nextEntities);
        previousEntities = structuredClone(previousEntities);

        // [todo] ❌ .construct() should assign temporary ids instead, and assert usage of temporary ids here
        assignTemporaryIds(this.#schema, nextEntities, selection);
        writeRelationJoins(this.#schema, nextEntities, selection);

        const mutation = new EntityMutation(type, this.#schema, selection, nextEntities, previousEntities, isSingle);

        return this.#planFn(mutation, this.#toMutationOptions());
    }
}
