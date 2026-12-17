# entity-space

`entity-space` is a work-in-progress library for querying, hydrating, caching, and mutating entities through a schema-driven API.

## Workspace

pnpm workspace (`pnpm-workspace.yaml`, shared versions in its `catalog:`).

- `packages/<pkg>/src`: library packages. All except `angular` build with `tsc -b tsconfig.build.json` to `dist/esm` + `dist/cjs`. `packages/angular` builds with the Angular CLI library builder (`@angular/build:library`, `ng build`) to `dist`; its entry point is the `exports` field of its `package.json`.
- Inside the repo, `@entity-space/*` imports resolve to sources through the custom `@entity-space/source` export condition (root `tsconfig.json`, `vitest.config.mts`). Without that condition (apps, the Angular builders, consumers) they resolve to `dist`.
- `apps/demo-angular`, `apps/demo-nestjs`: demo apps that consume the built library.
- `test/`: shared vitest setup (custom matchers).
- Commands: `pnpm build:lib`, `pnpm test:lib`, `pnpm build`, `pnpm test`.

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
