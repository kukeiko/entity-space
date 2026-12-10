---
name: entity-space-mutation
description: Use when you need to understand mutators and how save, sync and delete persist changes to entities (current implementation, known gaps, intended direction).
---

# Mutation

Mutations persist entity changes through callbacks (mutators) registered with `EntityServiceContainer.for(blueprint)`. Code lives in `src/execution/mutation/` plus `src/execution/entity-mutation-builder.ts`, and is wired up in `EntityWorkspace.#mutate()`.

This document describes the **current implementation**, which is incomplete. See "Known gaps" and "Direction" before building on it.

## Core concept: next & previous

- `next`: the state the user wants to reach.
- `previous`: the state the user currently has (what is known to be persisted).

The user passes both to a mutation. The difference between them is what gets mutated. This concept is communicated to library users and must hold throughout all mutation logic (see "Direction").

## Consumer API

`workspace.in(blueprint)` returns an `EntityMutationBuilder`, optionally configured with `.select(...)` (which relations take part in the mutation) and `.cache(options | boolean)`.

- `save(next, previous?)`: creates/updates `next` roots and selected related entities. Never deletes roots.
- `sync(next, previous?)`: like `save()`, plus deletes `previous` roots missing from `next`.
- `delete(entities)`: deletes the given roots (internally `next = []`, `previous = entities`).

Each returns `Promise<ExecutedEntityMutation<T>>` with `getNext()`, `getPrevious()`, `getErrors()`, `hasErrors()`. Scalar input gives scalar `T` (`delete` gives `T | undefined`), array input gives `T[]`.

The builder `structuredClone`s its input, so the caller's entities are never mutated. It then assigns temporary Ids to new entities (`assignTemporaryIds`) and writes relation join values (`writeRelationJoins`) before building an `EntityMutation`.

## Pipeline

`EntityMutation` → `planMutation()` → `PlannedEntityMutation` (sorted `AcceptedEntityMutation[]`) → `executePlannedMutation()` → `ExecutedEntityMutation`.

### 1. Planning context

`EntityMutationContext` holds two private `EntityCache`s: `nextCache` (filled with `next`) and `previousCache` (filled with `previous`). The same context object is passed to every mutator callback (it currently exposes only the two caches).

### 2. Change detection (`toEntityChangeGraph`)

Builds an `EntityChangeGraph` of `EntityChangeNode`s (one per entity occurrence, nested by relation) each optionally holding an `EntityChange` (`create` | `update` | `delete`):

- Root deletes (`sync`/`delete` only): `previous` roots not in `nextCache`. For each, selected joined **inbound** related entities are deleted too, unless they exist in `nextCache` (moved to another parent).
- Root saves (`save`/`sync` only), recursively over selected relations:
    - `create` if the entity is new (temporary Id), else `update` if there is no previous version or `isEntityUpdateEqual` finds a difference in primitives, else no change.
    - Previous versions are looked up in `previousCache` by Id.
    - Joined inbound related entities present in the previous parent but missing from `nextCache` become `delete`s.
    - Embedded related entities are paired with their previous counterparts (`toEntityPairs`); they are `create` if the parent is new, else `update`/no change as above. Removed embedded entries are **not** detected yet.
    - Removing an outbound reference is not a delete; it is an update of the parent's join value.
- Occurrences of the same entity object share one `EntityChange`, so it is mutated once.

If there are no changes, `planMutation` returns `undefined` and the workspace returns the cloned `next`/`previous` unchanged.

### 3. Mutator acceptance

Candidate mutators: the explicit mutators of the root schema, then `PathedEntityMutator`s wrapping the explicit mutators of every related schema in the selection (shallow paths first). In that order, each mutator `accept()`s every still-unaccepted change of a supported type within `intersect(mutator.select, mutation selection)`: first come, first served. If any change remains unaccepted, planning **throws** (`not all mutations have been accepted`).

Mutator types (`EntityMutatorType`): `create`, `update`, `delete`, and `save` (create + update + delete of selected related). Registration methods: `addCreateOneMutator` / `addCreateMutator`, `addUpdateOneMutator` / `addUpdateMutator`, `addSaveOneMutator` / `addSaveMutator`, `addDeleteOneMutator` / `addDeleteMutator`, each taking the callback and an optional `select`.

### 4. Ordering

`sortAcceptedMutationsByDependency` topologically sorts accepted mutations (cycles throw):

- outbound relation: the related entity is mutated before the parent (its Id is needed for the join).
- inbound relation: the parent is mutated before the related entity, except for deletes, where the related entity is deleted first.
- embedded relations inherit the mutator of their parent.

### 5. Execution

Accepted mutations run **sequentially** in sorted order.

- Create/update/save: the entities with changes accepted by this mutator are queried from `nextCache` (temporary Ids resolved to created Ids) and dispatched. Returned entities are paired with dispatched ones; temporary Ids are mapped to created Ids (`cache.upsertCreated`, which also updates joins). Returned entities are upserted into `nextCache` and `previousCache` (`save` uses `upsertQuery` so inbound relations missing from the result are evicted).
- Delete: entities are queried from `previousCache`, dispatched, then removed from `previousCache`.

Afterwards, the result is the `next` roots re-read from `nextCache` with created Ids. If caching is enabled: `delete` removes `previous` from the cache, `save` upserts the result, `sync` does nothing yet.

## Known gaps (current implementation)

- **`getPrevious()` is always `[]` after an execution** that had changes, and `getErrors()` is always `[]`. Feeding the result back as `next`/`previous` therefore does not work yet.
- **No partial success.** A batch mutator that throws rejects the whole `mutate()` promise. `*One` mutators swallow per-entity errors (the `context.fail` call is commented out). For create/update/save the missing returned entity then throws `mutator did not return all entities`. For deletes the failure is lost and the entity is removed from `previousCache` anyway.
- `EntityMutationOutcomes`, `toMutationOutcomes` and `applyOutcomes` are unused.
- No "review before save": planning is internal to `EntityWorkspace.#mutate()`; changes cannot be inspected before execution, and there is no reactive progress.
- No parallel execution of independent mutations.
- `save` mutators should take priority over others during acceptance (todo).
- `EntityChangeGraph.toQuery` ignores relation criteria (todo).
- Removed embedded entries are not detected (skipped test); recursive embedded delete is skipped.
- `sync` does not write to the cache.
- `.construct()` should assign temporary Ids instead of the builder (todo).

## Direction

Goals agreed with the user (details still being decided):

- **next/previous round trip.** An executed mutation returns `next` and `previous`. On full success they are equal, and mutating again with them makes no changes. On partial success, `previous` reflects what was actually persisted and `next` keeps the desired state (with created Ids applied), so they can be fed back in.
- **Retry.** After an availability failure (e.g. 504), the user retries by calling the same mutation again with the returned `next` and `previous`.
- **Business failures.** After e.g. a validation failure, the end user edits `next` in a UI form, and the edited `next` is fed back in with the previous `previous`.
- **Review before save (opt-in).** A library user can show the end user the changes to be made before running them. Once execution starts, progress and errors can be observed reactively.

Decisions on how to get there are recorded below as they are made.
