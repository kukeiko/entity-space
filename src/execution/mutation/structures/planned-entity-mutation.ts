import {
    entitiesToQuery,
    Entity,
    EntitySchema,
    EntitySelection,
    EntityValidationError,
    getDefaultSelection,
} from "@entity-space/elements";
import { isDefined, unique } from "@entity-space/utils";
import { map, Observable, startWith, Subject } from "rxjs";
import { AcceptedEntityMutation } from "./accepted-entity-mutation";
import { EntityChangeGraph } from "./entity-change-graph";
import { EntityChangeSnapshot } from "./entity-change-snapshot";
import { EntityMutation } from "./entity-mutation";
import { EntityMutationContext } from "./entity-mutation-context";
import { ExecutedEntityMutation } from "./executed-entity-mutation";

/**
 * A mutation whose changes have been determined and accepted by mutators, but not yet executed. Allows showing the
 * end user the changes to be made before calling {@link execute}, and observing them while it runs.
 *
 * @template T the shape of next/previous: a single entity or an array, depending on what the user passed
 */
export class PlannedEntityMutation<T = Entity[]> {
    constructor(
        mutation: EntityMutation,
        changeGraph: EntityChangeGraph,
        acceptedMutations: readonly AcceptedEntityMutation[],
        context: EntityMutationContext,
        executeFn: (plannedMutation: PlannedEntityMutation<T>) => Promise<void>,
        validationErrors: readonly EntityValidationError[] = [],
    ) {
        this.#mutation = mutation;
        this.#changeGraph = changeGraph;
        this.#acceptedMutations = acceptedMutations;
        this.#context = context;
        this.#executeFn = executeFn;
        this.#validationErrors = validationErrors;
    }

    readonly #mutation: EntityMutation;
    readonly #changeGraph: EntityChangeGraph;
    readonly #acceptedMutations: readonly AcceptedEntityMutation[];
    readonly #context: EntityMutationContext;
    readonly #executeFn: (plannedMutation: PlannedEntityMutation<T>) => Promise<void>;
    readonly #validationErrors: readonly EntityValidationError[];
    readonly #changed = new Subject<void>();
    #isExecuted = false;

    getSchema(): EntitySchema {
        return this.#mutation.getSchema();
    }

    getMutation(): EntityMutation {
        return this.#mutation;
    }

    getChangeGraph(): EntityChangeGraph {
        return this.#changeGraph;
    }

    getAcceptedMutations(): readonly AcceptedEntityMutation[] {
        return this.#acceptedMutations;
    }

    getContext(): EntityMutationContext {
        return this.#context;
    }

    /**
     * One entry per entity to be created, updated or deleted, with its current status.
     */
    getChanges(): EntityChangeSnapshot[] {
        return this.#changeGraph.toSnapshots();
    }

    /**
     * Emits the changes whenever the status of one of them changes. Completes once execution finished.
     */
    getChanges$(): Observable<EntityChangeSnapshot[]> {
        return this.#changed.pipe(
            startWith(undefined),
            map(() => this.getChanges()),
        );
    }

    /**
     * The state the user wants to reach, with created Ids applied. Entities not (yet) created keep their temporary Ids.
     */
    getNext(): T {
        return this.#toResult(this.getNextEntities());
    }

    /**
     * Emits {@link getNext} whenever a mutator finished. Completes once execution finished.
     */
    getNext$(): Observable<T> {
        return this.#changed.pipe(
            startWith(undefined),
            map(() => this.getNext()),
        );
    }

    /**
     * The state known to be persisted: the given previous entities plus everything that was successfully mutated.
     */
    getPrevious(): T {
        return this.#toResult(this.getPreviousEntities());
    }

    /**
     * Emits {@link getPrevious} whenever a mutator finished. Completes once execution finished.
     */
    getPrevious$(): Observable<T> {
        return this.#changed.pipe(
            startWith(undefined),
            map(() => this.getPrevious()),
        );
    }

    getNextEntities(): Entity[] {
        if (this.hasValidationErrors()) {
            // nothing was written to the caches
            return this.#mutation.getNextEntities().slice();
        }

        const nextIds = this.#getNextRootIds();

        if (!nextIds.length) {
            return [];
        }

        return this.#context.getNextCache().query(entitiesToQuery(this.getSchema(), nextIds, this.#getSelection()));
    }

    getPreviousEntities(): Entity[] {
        if (this.hasValidationErrors()) {
            // nothing was written to the caches
            return (this.#mutation.getPreviousEntities() ?? []).slice();
        }

        const previousIds = [...this.#getNextRootIds(), ...(this.#mutation.getPreviousEntities() ?? [])];

        if (!previousIds.length) {
            return [];
        }

        // not strict: relations that were neither given as previous nor persisted are simply left out
        return this.#context
            .getPreviousCache()
            .query(entitiesToQuery(this.getSchema(), previousIds, this.#getSelection()), false);
    }

    getErrors(): Error[] {
        // the same error is shared by multiple changes if e.g. a batch mutator threw
        const changeErrors = unique(
            this.#changeGraph
                .getChangesFlat()
                .map(change => change.getError())
                .filter(isDefined),
        );

        return [...this.#validationErrors, ...changeErrors];
    }

    /**
     * Next entities that don't match their schema. If there are any, no changes are planned and {@link execute}
     * dispatches nothing.
     */
    getValidationErrors(): readonly EntityValidationError[] {
        return this.#validationErrors;
    }

    hasValidationErrors(): boolean {
        return this.#validationErrors.length > 0;
    }

    /**
     * Dispatches the changes to the mutators. Does not reject if changes failed: inspect the errors of the result,
     * and feed its next & previous back into a new mutation to retry.
     */
    async execute(): Promise<ExecutedEntityMutation<T>> {
        if (this.#isExecuted) {
            throw new Error("a planned mutation can only be executed once - create a new one to retry");
        }

        this.#isExecuted = true;

        try {
            if (!this.hasValidationErrors()) {
                await this.#executeFn(this);
            }
        } finally {
            this.#changed.complete();
        }

        return new ExecutedEntityMutation(this.getNext(), this.getPrevious(), this.getErrors(), this.getChanges());
    }

    /**
     * Called during execution whenever the status of changes or the next/previous state changed.
     */
    notifyChanged(): void {
        this.#changed.next();
    }

    #toResult(entities: Entity[]): T {
        return (this.#mutation.isSingle() ? entities[0] : entities) as T;
    }

    #getNextRootIds(): Entity[] {
        const schema = this.getSchema();
        const nextCache = this.#context.getNextCache();

        return this.#mutation.getNextEntities().map(entity => nextCache.getCreatedId(schema, entity) ?? entity);
    }

    #getSelection(): EntitySelection {
        return getDefaultSelection(this.getSchema(), undefined, this.#mutation.getSelection());
    }
}
