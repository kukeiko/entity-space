# entity-space

`entity-space` is a work-in-progress library for querying, hydrating, caching, and mutating entities through a schema-driven API.

## Rules

- Use workspace-relative paths for repository tools. Don't infer filesystem paths from TypeScript baseUrl or import aliases. If an absolute path is necessary, verify it is under the workspace root first.
- Don't use TypeScript enums. Use objects - like `EntityMutationType`.
- Naming conventions (Id, Dto, readonly): see `.claude/rules/naming-convention.md`.
- Before creating new types, classes, functions or files, invoke the `entity-space-code-style` skill.

## Domain knowledge (skills)

Invoke these skills when you need to understand the respective area:

- `entity-space-overview`: purpose, entry points, flow, caching, current mutation behavior
- `entity-space-blueprint`: blueprints, relations, optionality, computed properties
- `entity-space-sourcing`: sources that load entities
- `entity-space-hydration`: hydrators
- `entity-space-mutation`: mutators, next/previous, partial success, review before save, save/sync/delete
