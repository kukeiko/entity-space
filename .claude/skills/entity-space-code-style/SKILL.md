---
name: entity-space-code-style
description: Use before creating new types, classes, functions or files in entity-space, so new code follows the author's class-heavy style and file layout.
---

# Code style

The author prefers classes. Model domain concepts and pipeline stages as classes with behavior, not as plain object literals passed between free functions.

The rules below cover the common cases: apply them directly, without surveying other folders first. Only if something is not covered here, open one existing file of the same kind in the folder you are working in and match it. For layout examples: `packages/execution/src/mutation/` (large feature, split into subfolders), `packages/execution/src/hydration/` (small, flat).

## Classes

```ts
export class AcceptedEntityMutation {
    constructor(schema: EntitySchema, selection: EntityRelationSelection, mutator: EntityMutator) {
        this.#schema = schema;
        this.#selection = selection;
        this.#mutator = mutator;
    }

    readonly #schema: EntitySchema;
    readonly #selection: EntityRelationSelection;
    readonly #mutator: EntityMutator;
    #acceptedBy?: EntityMutator; // mutable state: no readonly

    getSchema(): EntitySchema {
        return this.#schema;
    }

    isAccepted(): boolean { ... }

    #helper(): void { ... } // private methods also use #
}
```

- Constructor first, with plain parameters (no TypeScript parameter properties). The body assigns them to fields.
- Fields are declared after the constructor and are always ECMAScript private (`#field`), `readonly` unless they change. No public fields.
- Access through methods: `getX()`, `isX()`, `hasX()`, `isType(...)`. No `get x()` property accessors.
- Expose collections as `readonly T[]`; return a `.slice()` copy when the caller should not share the internal array.
- Explicit return types on public methods.
- Factory helpers, if needed, are exported functions next to the class (e.g. `createEntityChangeNode`).

## Interfaces and type unions

- Behavior with multiple implementations: an `interface` (e.g. `EntityMutator`, `EntityHydrator`) with classes named by variant: `ExplicitEntityMutator`, `PathedEntityMutator`, `RecursiveEntityHydrator`, `AutoJoinEntityHydrator`. Wrappers delegate to an inner instance.
- No TypeScript enums. Use a `const` object plus a type of the same name:

```ts
export const EntityChangeType = { Create: "create", Update: "update", Delete: "delete" } as const;
export type EntityChangeType = (typeof EntityChangeType)[keyof typeof EntityChangeType];
```

- Plain `interface`s are used for options/arguments bags (`EntityMutationOptions`) and callback signatures are `type` aliases (`MutateEntityFn<B, S>`).

## Pipeline stage naming

Work flows through classes named after their stage, prefixed with the stage: `Described…` / `Accepted…` / `Planned…` / `Executed…` (e.g. `EntityMutation` → `AcceptedEntityMutation` → `PlannedEntityMutation` → `ExecutedEntityMutation`, `DescribedEntityHydration`, `AcceptedEntitySourcing`). A component `accept()`s part of the work and returns an `Accepted…` object, or `undefined` if it cannot handle it.

## Functions

- Pipeline steps that are not naturally a method go into one file per exported function: `kebab-case-name.fn.ts` exporting `camelCaseName` (e.g. `plan-mutation.fn.ts` → `planMutation`). Non-exported helpers live in the same file above it.
- Functions take collaborators explicitly (`services`, `context`, `tracing`) instead of reading globals.

## Files and folders

- File names are kebab-case and match the main export: `entity-change-node.ts` → `EntityChangeNode`.
- Suffixes: `.fn.ts` functions, `.type.ts` type aliases, `.interface.ts` interfaces/options, `.test.ts` tests.
- A larger feature folder splits into `components/` (behavioral classes, e.g. mutators), `structures/` (stateful/data classes), `functions/`, `types/` (see `packages/execution/src/mutation/`). Smaller ones stay flat (`packages/execution/src/hydration/`).
- Public builders (`EntityMutationBuilder`, `EntityQueryBuilder`) are fluent: configuration methods return `this` (or a retyped `this`), and terminal methods start the work.

## Other conventions

- Naming: `Id`, `Dto`, `readonly` (see `.claude/rules/naming-convention.md`).
- Reactive APIs use RxJS `Observable`s. Observable getters are named `getX$()` next to the synchronous `getX()` (e.g. `getEntities$()`, `getFilter$()`, `getCachedQueries$()`); never public `x$` fields.
- Utilities come from `@entity-space/utils` (`isDefined`, `unique`, `Path`, `ComplexKeyMap`) and `@entity-space/elements`; `lodash` is used for deep equality.
- Iterate with `for (const x of xs)` instead of `xs.forEach(...)`. Use `for (const [index, x] of xs.entries())` when the index is needed.
- Open work is marked inline: `// [todo] ❌ <what>` for missing work, `// [todo] ❓ <question>` for open questions.
- Tests live in a `tests/` folder per package, use a test facade plus testing repositories (`packages/execution/src/testing/`), and structure each test with `// arrange`, `// act`, `// assert`.
