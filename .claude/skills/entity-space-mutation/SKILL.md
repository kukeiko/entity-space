---
name: entity-space-mutation
description: Use when you need to understand mutators and how save, sync and delete persist changes to entities (next/previous, partial success, review before save, design decisions).
---

# Mutation

Mutations persist entity changes through callbacks (mutators) registered with `EntityServiceContainer.for(blueprint)`. Code lives in `packages/execution/src/mutation/` plus `packages/execution/src/components/entity-mutation-builder.ts`. `EntityWorkspace.in()` wires the builder to `planMutation()`.

## Core concept: next & previous

- `next`: the state the user wants to reach.
- `previous`: the state the user currently has (what is known to be persisted).

The user passes both to a mutation; the difference between them is what gets mutated. An executed mutation returns `next` and `previous` again:

- Full success: they are equal, and mutating again with them changes nothing.
- Partial success: `previous` holds everything that actually persisted (per entity), `next` the desired state with created Ids applied (entities not created keep their temporary Ids).
- Retry after an availability failure: call the same mutation with the returned `next`/`previous`.
- Business failure (e.g. validation): the end user edits `next` in a form; feed the edited `next` back in with the returned `previous`.

This concept is communicated to library users and must hold throughout all mutation logic.

## Consumer API

`workspace.in(blueprint)` returns an `EntityMutationBuilder`, configured with `.select(...)` (which relations take part), `.cache(options | boolean)` and `.stopOnFailure()`.

- `save(next, previous?)`: creates/updates `next` roots and selected related entities. Never deletes roots.
- `sync(next, previous?)`: like `save()`, plus deletes `previous` roots missing from `next`.
- `delete(entities)`: deletes the given roots (internally `next = []`, `previous = entities`).
- `prepareSave` / `prepareSync` / `prepareDelete`: the same, but return a `PlannedEntityMutation<T>` without executing ("review before save"). `save/sync/delete` are `prepare*().execute()`.

`PlannedEntityMutation<T>`:

- `getChanges()` / `getChanges$()`: one `EntityChangeSnapshot` per changed entity (`getType()`, `getSchema()`, `getStatus()`, `getNext()`, `getPrevious()`, `getPath()` = relation path from the roots, `getError()`, `getErrorPath()`).
- `getNext()` / `getNext$()`, `getPrevious()` / `getPrevious$()`: current state, read from the caches. A UI form binds to `next`.
- Observables emit on every status change and complete when execution finished.
- `execute()`: resolves with `ExecutedEntityMutation<T>` (`getNext()`, `getPrevious()`, `getErrors()`, `hasErrors()`, `getChanges()`). It does **not** reject because changes failed. It can only be called once; retrying means a new mutation.

Scalar input gives scalar `T` (`delete` gives `T | undefined`), array input gives `T[]` (`EntityMutation.isSingle()`).

Change statuses (`EntityChangeStatus`): `pending`, `running`, `succeeded`, `failed`, `blocked` (not dispatched because a change it depends on didn't succeed).

By default only dependents of a failed change are blocked and unrelated changes continue. With `.stopOnFailure()`, all remaining changes are blocked after the first failure.

`prepare*()` throws if a change is not accepted by any mutator (a setup error). `save/sync/delete` then reject.

The builder `structuredClone`s its input, so the caller's entities are never mutated. It assigns temporary Ids to new entities (`assignTemporaryIds`) and writes relation join values (`writeRelationJoins`) before building an `EntityMutation`.

## Mutators

Mutator types (`EntityMutatorType`): `create`, `update`, `delete`, and `save`. Registration methods: `addCreateOneMutator` / `addCreateMutator`, `addUpdateOneMutator` / `addUpdateMutator`, `addSaveOneMutator` / `addSaveMutator`, `addDeleteOneMutator` / `addDeleteMutator`, each taking the callback and an optional `select`.

- A `save` mutator creates/updates the entities it is given and creates/updates/deletes their selected related entities. It never accepts root deletes of its own schema; those need a `delete` mutator.
- Callbacks receive an `EntityMutatorContext` (new per call). `context.fail(entity, error, { path? })` reports an entity passed in (or nested within one) as not persisted. `path` points to the offending property. A failure on an embedded entity is recorded on its owner with the path prefixed, e.g. `attributes.0.values.0`.
- A `*One` mutator that throws fails only that entity. A batch mutator that throws fails everything it was given.
- Dispatched entities with an accepted change that are neither returned nor failed fail with "the mutator did not return this entity". Delete mutators need not return anything.
- Failing an entity also fails the entities nested within it that were dispatched in the same call.
- What a mutator returns for an entity it failed is ignored (failure wins). Returned entities matching no dispatched one (e.g. related entities the server adds by itself) are taken as persisted.
- A failed related entity of a persisted parent gets the parent's (created) join values in `next`, so it stays related to it.

## Pipeline

`EntityMutation` → `planMutation()` → `PlannedEntityMutation` → `execute()` → `executePlannedMutation()` → `ExecutedEntityMutation`.

### 0. Validation

Before anything else, every `next` root is checked against the schema with `validateEntity`, nested related entities included. `previous` is not validated, so neither is `delete()`. Validation runs after the builder's `assignTemporaryIds`/`writeRelationJoins`. If any root is invalid, the whole mutation fails:

- The caches are not filled and no changes are planned. `prepare*()` doesn't throw, even if no mutator would accept the changes.
- `getErrors()` holds one `EntityValidationError` per invalid root (`getEntity()`, `getErrors()`: a path → message record).
- `execute()` dispatches nothing and writes nothing to the user cache. `next`/`previous` are returned as given, with temporary Ids, so the end user can fix `next` and feed both back in.

### 1. Planning context

`EntityMutationContext` (internal; not the context mutators see) holds two `EntityCache`s. `nextCache` is filled with `next`; `previousCache` is filled with `previous` and always reflects the persisted state.

### 2. Change detection (`toEntityChangeGraph`)

Builds an `EntityChangeGraph` of `EntityChangeNode`s (one per entity occurrence, nested by relation), each optionally holding an `EntityChange` (`create` | `update` | `delete`, plus the planned next/previous entity):

- Root deletes (`sync`/`delete` only): `previous` roots not in `nextCache`. For each, selected joined **inbound** related entities are deleted too, unless they exist in `nextCache` (moved to another parent).
- Root saves (`save`/`sync` only), recursively over selected relations:
    - `create` if the entity is new (temporary Id), else `update` if there is no previous version or `isEntityUpdateEqual` finds a difference in primitives, else no change.
    - Previous versions are looked up in `previousCache` by Id.
    - Joined inbound related entities present in the previous parent but missing from `nextCache` become `delete`s.
    - Embedded related entities are paired with their previous counterparts (`toEntityPairs`); they are `create` if the parent is new, else `update`/no change as above. Removed embedded entries are **not** detected yet.
    - Removing an outbound reference is not a delete; it is an update of the parent's join value.
- Occurrences of the same entity object share one `EntityChange`, so it is mutated once.

No changes → a `PlannedEntityMutation` without accepted mutations.

### 3. Mutator acceptance

Candidate mutators: the explicit mutators of the root schema, then `PathedEntityMutator`s wrapping the explicit mutators of every related schema in the selection (shallow paths first). In that order, each mutator `accept()`s every still-unaccepted change of a supported type within `intersect(mutator.select, mutation selection)`: first come, first served. Root and related change types are passed separately (`acceptChanges(mutator, types, selection, relatedTypes)`). Any unaccepted change → throw.

### 4. Prerequisites and ordering

`EntityChangeGraph.linkPrerequisites()` adds edges between changes (`EntityChange.addPrerequisite()`). This **one structure** drives both ordering and blocking:

- outbound relation: the related change is a prerequisite of the parent's (its Id is needed for the join).
- inbound relation: the parent's change is a prerequisite of the related one, except for deletes, where the related delete is a prerequisite of the parent's.
- embedded nodes link on behalf of their owning change.

`sortAcceptedMutationsByDependency` derives mutator order from it. Accepted mutation A runs after B if a change accepted by A has a prerequisite accepted by B. Edges within one mutator are ignored, and cycles throw.

### 5. Execution (`executePlannedMutation`, `executeAcceptedMutation`)

Accepted mutations run **sequentially** in sorted order. Before each, pending changes with a failed/blocked prerequisite become `blocked`. A mutator with no pending changes is skipped; this matters because an empty Id list would query everything.

- Create/update/save: entities with pending changes accepted by this mutator are queried from `nextCache` (temporary Ids resolved to created Ids) and dispatched. Afterwards (`toUpsertOutcome`), failures from the context are mapped to dispatched entities (`toEntityMutationFailures` → `EntityMutationFailures`). Failed entities are excluded from pairing; the rest are paired with returned ones.
    - Persisted entities: written to both caches as returned, and temporary Ids are mapped to created Ids (`upsertCreated`).
    - Failed entities: `nextCache` keeps the dispatched (desired) version; `previousCache` keeps its earlier version, or nothing for creates.
    - `save` mutators use `upsertQuery` so inbound relations missing from the result are evicted.
- Delete: entities are queried from `previousCache` and dispatched; the ones that didn't fail are removed from `previousCache`.
- Change statuses are set per owning node (`finishChanges`). `PlannedEntityMutation.notifyChanged()` is called after start and finish of each mutator.

The result is read from the caches. `next` = the `next` roots from `nextCache`. `previous` = the `next` roots (created Ids) plus the `previous` roots, whichever exist in `previousCache`, read non-strictly.

If caching is enabled, only persisted state is written to the user cache: the resulting `previous` is upserted, and successfully deleted entities are removed.

## Known gaps

- A failed delete of a nested entity (dispatched together with its root) is still removed from `previousCache` with its root.
- Roots of schemas without Ids can't be told apart: one failure fails all of that schema within a mutator call.
- A blocked change nested inside an aggregate dispatched by a `save` mutator is still sent along with its root.
- Changes whose entities could not be queried for dispatch are treated as succeeded.
- No parallel execution of independent mutations.
- `save` mutators should take priority over others during acceptance (todo).
- `EntityChangeGraph.toQuery` ignores relation criteria (todo).
- Removed embedded entries are not detected (skipped test); recursive embedded delete is skipped.
- `.construct()` should assign temporary Ids instead of the builder (todo).
- Relation order in results follows the cache's default sort (by Id), not input order.

## Design decisions

Agreed with the user. Changing them is a deliberate design change.

- **Build on the change graph and the next/previous caches.** The removed changeset system (commit 44e74dd) was bolted onto the old design and too complex internally. Don't add a parallel bookkeeping layer; outcomes are statuses on `EntityChange`, and persisted state lives in `previousCache`.
- **Partial state is per entity.** E.g. a created parent whose new child failed: `previous` has the parent without the child, `next` has both, and feeding them back creates only the child.
- **Retry is a fresh mutation call** with the returned `next`/`previous`, never a stateful update of an old mutation.
- **Failure reporting via `context.fail()`**; throwing fails what the call was given.
- **Dependents of a failure** are blocked by default; stopping at the first failure is opt-in on the builder.
- **One dependency structure** (prerequisites between changes) for ordering and blocking.
- **Review before save** is two-step (`prepare*` → `execute()`), per-entity snapshots, and a UI form binds to `getNext()`/`getNext$()` rather than being updated from snapshots.
- Changes not accepted by any mutator throw at planning time (setup error, not an end-user situation).
- Execution stays sequential for now; parallelism later.
