---
name: entity-space-mutation
description: Use when you need to understand mutators, changesets, and how save, sync and delete persist changes to entities.
---

# Mutation

Mutations persist entity changes through callbacks registered with `EntityServiceContainer.for(blueprint)`.

## Consumer API

Use `workspace.in(blueprint)` to build a mutation, optionally with `.select(...)` and `.cache(...)`.

- `prepareSave(entityOrEntities, previous?)`, `prepareSync(entities, previous)` and `prepareDelete(entityOrEntities)` return an `EntityChangeset` without persisting anything. They throw if a change is not accepted by any registered mutator.
- `save(...)`, `sync(...)` and `delete(...)` are shortcuts for `prepare*()` + `execute()`. After success, they return `[next, previous]` snapshots from the changeset and never mutate the given entities. Scalar `save(entity, previous?)` returns scalar tuple members; array `save` and `sync` return arrays. Array `delete` returns post-execution arrays, normally `[[], []]`; scalar `delete` returns optional scalar tuple members, normally `[undefined, undefined]`. They throw an `EntityMutationError` (carrying `changeset` and `summary`) if not all changes succeeded.

## Changesets

An `EntityChangeset` never modifies the entities passed to it; it works on copies.

- `prepareSave(next, previous?)`, `prepareSync(next, previous)` and `prepareDelete(entities)` diff entities into changes, then find mutators for them. If any change is not accepted by a registered mutator, preparation throws before persisting anything.
- `getItems()` / `items$`: one frozen `EntityChangeItem` snapshot per planned change (`key`, `schema`, `type`, `entity`, `previous`, `path`, `dependsOn`, `status`, `error`, `errorPath`). Planning upgrades immutable `EntityChange` values to `PlannedEntityChange` via `toPlanned()`. Statuses are `pending`, `running`, `succeeded`, `failed`, `blocked` and `cancelled`.
- Callers must supply uniquely assigned temporary negative Ids for new entities so they can be identified and related before creation. Temporary entity and relation Ids are passed to mutators unchanged; mutators must treat them as new and return persisted Ids.
- `execute()`: dispatches ready mutations in dependency order, independent ones in parallel. Changes depend on other changes, not batches: a change related to a new entity through an outbound or inbound relation depends on that entity being created first. Dependents of changes that did not succeed are `blocked`; independent work continues. Resolves with an `EntityChangesetSummary` (`succeeded`, `partial`, `failed` or `cancelled`, with items grouped by status) and does not reject because changes failed. Executing again retries only outstanding changes.
- `getNext()`: next entities with created Ids and persisted values; uncreated entities keep their supplied temporary Ids across retries.
- `getPrevious()`: only state known to be persisted, used as the baseline for retries.
- `update(next)`: replans with edited next entities (based on `getNext()`); errors are kept on items with the same key until they run again.
- `cancel()`: stops dispatching further work, aborts `context.signal` for running mutators, and cancels undispatched changes.

The cache, if enabled, is written once at the end of `execute()` with only what was persisted.
Successful creates and updates advance the retry baseline, and successful deletes are removed from it. Persisted entities no longer reachable from the roots are still retained internally so retries neither create them again nor lose their baseline.

## Mutators

Register one-entity or batch callbacks with `addCreateOneMutator` / `addCreateMutator`, `addUpdateOneMutator` / `addUpdateMutator`, `addSaveOneMutator` / `addSaveMutator`, and `addDeleteOneMutator` / `addDeleteMutator`. For every mutator kind, `select` declares which related changes that mutator can handle. Callbacks receive the entity or entities, accepted selection, and an `EntityMutationContext`; they may return synchronous or asynchronous results.

The mutator kinds handle these effective entity changes:

- `create`: create new entities and selected related entities.
- `update`: update existing entities and selected related entities.
- `delete`: delete existing entities and selected related entities.
- `save`: create and update current entities and selected related entities, and delete selected existing related inbound entities.

Outcome contract:

- One-entity mutators: a throw fails only that entity.
- Batch mutators return what they persisted. A throw means nothing of the batch was persisted, and all of its changes fail.
- `context.fail(entity, error, { path? })` reports an entity passed to the mutator (or nested within one) as not persisted. `path` locates the offending property for validation errors.
- `context.succeed(input, persisted)` explicitly matches a returned entity to its input. Otherwise, returned entities are matched by reference, then by Id, then by globally smallest property difference across the batch (ties use position); order is not otherwise relied upon. Nested relations are matched within matched pairs.
- Inputs neither returned nor failed fail with "the mutator did not return this entity". Delete mutators need not return anything.
- Aggregate save mutators should return nested entities in their root's relations as well. Failing a root also fails entities nested within it.
- Use `context.signal` to abort running requests when the changeset is cancelled.

Mutation selection limits which related entities are traversed, and each mutator's `select` declares which related changes that mutator can handle. A save mutator can persist the current aggregate state for the selected relations it accepts, including removals, without inspecting `previous` to discover missing children. An empty array represents clearing a selected relation, while an omitted/`undefined` relation is left unchanged. Related changes not handled by that save mutator may be accepted by other compatible mutators.

`sync()` uses the same create/update and selected related-change handling as `save()`, and also dispatches previous root entities omitted from the current set as deletions. It uses the existing mutator kinds; there is no separate sync mutator. `previous` is required as the baseline for root deletion detection.

An `upsert` mutator and workspace method are possible future additions, not part of the current API.

## Save, sync, and delete behavior

`save()` classifies current entities as creates or updates. If `previous` is supplied, it is used to detect selected related changes, including supported inbound related deletions, but it does not detect or dispatch root deletions. This allows callers to save only changed current entities against a broader previous baseline without deleting the omitted roots.

`sync()` additionally compares the current root entities with `previous`; previous roots omitted from the current set are sent to a registered delete mutator. If no suitable delete mutator is registered, preparing the changeset throws. `sync()` accepts arrays of current and previous entities.

`delete()` dispatches the supplied entities as root deletions. It also traverses selected relations and dispatches supported inbound joined related entities as deletions. Successfully deleted entities are removed from the changeset's `getPrevious()`; entities that failed to be deleted remain.

## Reliability notes

There is no all-or-nothing transaction or rollback guarantee; partial persistence is reported per change and can be retried with the same changeset.

## Design choices (keep in mind)

These trade-offs were deliberate in the changeset rework; changing them would be a breaking or behavioral shift.

- **Shortcut results are copies.** `prepare*`, `EntityChangeset`, and the `save()`, `sync()` and `delete()` shortcuts do not mutate the objects passed in. Successful shortcuts return `[next, previous]` from the changeset after execution; scalar `save` and `delete` preserve scalar tuple members (or `undefined` when a scalar snapshot is empty), while `sync` and array inputs return arrays. Use `prepare*` + `execute()` when partial success or retries need to be handled without throwing.
- **Retrying a failed nested change often needs a separate mutator.** Aggregate `save` mutators accept nested creates/updates/deletes only together with a change on the root. If the root succeeded but a nested entity failed (e.g. one song under a new artist), a later `execute()` will not re-dispatch that nested item through the save mutator alone. Retrying it requires another mutator that accepts that schema without the root (e.g. `addCreateMutator` on the nested blueprint), or replanning so the root change is outstanding again.

## Known gaps (not implemented yet)

Still worth addressing if we revisit the API.

- **`update()` does not detect "fresh" objects after partial success.** Pass entities derived from `getNext()` so entities already created in an earlier `execute()` keep their Ids and item keys. If `update()` is given new object graphs without those Ids, the planner may treat them as new creates and dispatch duplicate creates. There is no runtime warning yet.
