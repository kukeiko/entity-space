---
name: entity-space-blueprint
description: Use when you need to understand blueprints, which define the shape of an entity type (properties, relations, computed properties).
---

# Blueprint

## Purpose and registration

A blueprint is a class that describes one entity type. Its declared properties become the entity schema used by query, hydration, and mutation operations. Register the class with `EntityBlueprint.register(...)` before using it. Registration can include:

- `name`: an alternate schema name (defaults to the class name)
- `sort`: a default entity sorter

A union schema can be defined from multiple registered blueprint classes.

Blueprint property helpers describe primitive properties and entity relations. Properties can also carry metadata such as Ids, arrays, Dto names, readonly/creatable status, uniqueness, discriminators, nullability, and optionality.

## Optionality

- Joined relations are optional.
- Embedded relations may be optional.
- Primitive properties may be optional.
- Ids are declared as readonly Id properties and cannot be marked optional through the blueprint Id helper.
- Optional and nullable are distinct: optional means the property may be absent; nullable means its value may be `null`.

## Relationships

- An embedded relation is a nested value on the owning entity, like a primitive property with a complex schema. It does not have join paths.
- A joined relation names a related entity schema and declares `from`/`to` join paths. Its target schema must have an Id. The execution layer can use those paths for automatic hydration and relation-aware mutations.
- The current auto-hydration implementation handles joined relations, not embedded relations. Whether this is the final design for the distinction is undecided; document current behavior separately from future intent.

Both kinds of relation can be arrays. Embedded relations can be optional and/or nullable. Joined relations are optional and can be nullable.

### Direction (inbound / outbound)

- Outbound: the owning entity holds the join value (e.g. `foo.barId` → `bar.id`), so the related entity is mutated first. Inbound: the related entity holds it (e.g. `foo.id` → `bar.fooId`), so it is owned by the entity: it is deleted with it, and evicted from the cache when removed from it.
- Embedded relations are always inbound.
- For joined relations, the direction is set explicitly with the `outbound` / `inbound` blueprint options, or inferred from the join paths: joining to the related Id → outbound, joining from the own Id → inbound. If both sides are Ids, the side whose last join path is creatable holds the join value.
- If the direction can't be inferred, it must be set explicitly.

## Validation

`EntitySchemaBuilder` (triggered by the first use of `EntitySchemaCatalog`) collects errors caused by invalid blueprints, including joined relations whose direction can't be determined, and throws them as one error listing each affected `Schema.property`. Errors are thrown after each build step (schemas, primitives, relations incl. directions, union relations, computed) so that an invalid property doesn't cause follow-up errors.

## Computed properties

`EntityBlueprint.computed(...)` registers a selection to compute, its required selection, and a function that computes it. Blueprint registration must happen first.

The schema builder records computed-property metadata, and the service container exposes `addComputedHydratorsFromSchemas()`. There is currently no call site for that method in the repository, so do not assume computed definitions are automatically wired into query hydration without verifying the integration.
