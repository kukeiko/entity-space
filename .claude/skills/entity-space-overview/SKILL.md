---
name: entity-space-overview
description: Use when you need to understand the purpose and functionality of the entity-space library (entry points, flow, caching, current mutation behavior).
---

# Purpose

`entity-space` is a work-in-progress library for querying, hydrating, caching, and mutating entities through a schema-driven API. It separates the entity model and orchestration from the data-access implementation: applications provide callbacks that can use an HTTP API, a database, an in-memory store, or another source.

The library does not provide a database driver, network transport, or client/server wire protocol. Each integration is supplied by the application.

## Public entry points

- `workspace.from(blueprint)` builds a query.
- `workspace.for(blueprint)` hydrates existing entities.
- `workspace.in(blueprint)` builds a mutation.
- `workspace.map(blueprint)` provides entity mapping helpers.

The core library is framework-agnostic. The repository also contains Angular and NestJS integration packages.

## How it works

1. Define and register blueprints. A blueprint describes one entity type, its properties and relations, and optional metadata. See the `entity-space-blueprint` skill.
2. Register sources, hydrators, and mutators against the relevant blueprint. These describe what each callback can do as well as performing the actual data access or transformation.
3. Build and execute queries with the workspace. A query may be fulfilled by one or more compatible sources. The library can hydrate missing selected data, then apply remaining criteria and remove results that still do not satisfy the requested selection.

Sources, hydrators, and mutators are registered through `EntityServiceContainer.for(blueprint)`. See the `entity-space-sourcing` skill, the `entity-space-hydration` skill, and the `entity-space-mutation` skill.

Sources are expected to return the selection passed to their callbacks. Runtime validation currently checks results against the entity schema, not completeness against that selection. Hydrators may fill missing query data as a fallback; after hydration, entities that are still missing the overall requested selection are excluded from query results. Do not rely on hydration to compensate for a source that fails to honor its requested selection.

Criteria can be partly handled by sources and partly evaluated by the library after loading. The capability declarations determine which parts can be sent to a source.

## Caching

Caching is opt-in. When enabled, the workspace can read cached entities, load uncovered query portions from sources, and write source results to cache. Cache keys, age limits, refresh behavior, and reactive reloads are configurable. Cache coverage may reduce or avoid source calls; hydration may still be needed to produce the requested selection.

Mutation caching is also opt-in and uses the configured cache key. The workspace exposes cache lifecycle methods; callers using temporary keys should destroy those caches when no longer needed.

### Current mutation behavior

The workspace exposes `save(next, previous?)`, `sync(next, previous?)` and `delete(entities)` via `workspace.in(blueprint)`. They never mutate their input and return an `ExecutedEntityMutation` (`getNext()`, `getPrevious()`, `getErrors()`). `save()` creates/updates roots and selected related entities (including inbound related deletions), `sync()` additionally deletes `previous` roots missing from `next`, `delete()` deletes the given roots and selected inbound related entities. `prepareSave/prepareSync/prepareDelete` plan without executing, for a review before save. Partial success is reported per entity; the returned `next`/`previous` can be fed back in to retry. See the `entity-space-mutation` skill.

An `upsert` mutator and workspace method may be added in the future; neither is part of the current API.

Using `entity-space` at both a client and API boundary, with the library facilitating communication between them, is a possible future setup only. This repository does not currently implement that communication or a shared protocol.
