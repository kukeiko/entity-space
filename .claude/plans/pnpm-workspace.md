# Plan: pnpm workspace with library packages + Angular/NestJS demo apps

## Context
Today every library package lives in `src/<pkg>` with its own `package.json`, ESM `tsconfig.json` and `tsconfig.cjs.json`. `tsc -b` emits into the root `dist/<pkg>`, and `tools/publish-all.js` publishes each dist folder. `@entity-space/angular` and `@entity-space/nestjs` already exist as packages. What's missing:
- demo Angular and NestJS apps that use the library like a real consumer would
- a layout where the library and the apps build and test separately ("lib", "apps", "both")
- a tidy dependency setup: Angular, Nest, rxjs and lodash are currently root `dependencies`, and the angular peer range `^17` doesn't match the Angular 20 actually in use
- the ability to put real framework code into the framework packages: Angular components, directives, pipes and injectables; Nest controllers, pipes, guards and modules

Constraints: no NX (use Angular CLI and Nest CLI directly), keep the dual ESM + CJS output, keep TS project references, upgrade to TypeScript 6.

Decisions made:
- **pnpm workspaces**, and the apps consume the **built library output** through workspace symlinks.
- **`@entity-space/angular` is built with ng-packagr** (Angular Package Format, ESM only). Angular decorators need the Angular compiler's partial compilation, which plain `tsc` can't do. The package leaves the `tsc -b` solution and builds afterwards. CJS is dropped for this package only; Angular itself is ESM only, so nobody loses anything.
- **`@entity-space/nestjs` stays on plain `tsc`** (dual ESM + CJS, project references). Nest decorators only need `experimentalDecorators` + `emitDecoratorMetadata`.

### Options considered (short)
| Option | Verdict |
|---|---|
| **pnpm workspaces** | Chosen. Strict dependency isolation, `--filter`, `workspace:*` turned into real versions on publish, catalogs for shared versions, each package/app can pin its own TS version |
| Yarn 4 workspaces | Viable, smallest migration. Less strict, and `foreach` filtering is clunkier |
| npm workspaces | Weakest filtering, no catalogs |
| Turborepo on top | Not needed now. Can be added later for caching without restructuring |
| Apps on lib source | Rejected. CJS and packaging would never be exercised |
| Angular lib via plain `tsc` | Rejected. Decorated classes would need JIT at runtime and break AOT builds |
| Angular lib via raw `ngc --compilationMode partial` | Possible, but skips APF bundling and ng-packagr's checks. ng-packagr preferred |

## Target layout
```
pnpm-workspace.yaml        packages: [packages/*, apps/*] + catalog (angular, nest, rxjs, lodash, typescript)
package.json               private root: scripts + shared devDeps only (typescript, vitest, prettier, rimraf, @types/node)
tsconfig.base.json         shared compilerOptions for the tsc-built library packages
tsconfig.build.json        solution file: references packages/*/tsconfig{,.cjs}.json (all except angular)
tsconfig.json              editor + vitest typecheck (noEmit, packages/*/src/**, test/**)
vitest.config.mts          library tests (all packages except angular), with a swc project for nestjs
test/                      was src/test (custom-matchers, types, smoke test)
tools/write-cjs-markers.mjs  writes dist/cjs/package.json {"type":"commonjs"} per tsc-built package
packages/
  utils|lexer|elements|execution|odata|common|nestjs/
    src/…                  was src/<pkg>/…  (git mv, history kept)
    package.json
    tsconfig.json          ESM -> dist/esm
    tsconfig.cjs.json      CJS -> dist/cjs
  angular/
    src/…                  was src/angular/…
    package.json           publishConfig.directory: "dist"
    angular.json           mini Angular CLI workspace: one library project (build + test targets)
    ng-package.json        ng-packagr config -> dist (APF)
    tsconfig.lib.json      compilationMode: partial
    tsconfig.spec.json     for ng test
apps/
  demo-angular/            ng new (standalone, Angular's vitest unit-test builder)
  demo-nestjs/             nest new (compiles to CJS, which exercises the lib's require export)
```

## Steps

### 1. Switch to pnpm
- Delete `yarn.lock`, `.yarnrc.yml`, `.yarn/`. Set `"packageManager": "pnpm@<latest 10.x>"` via `corepack use pnpm@latest`.
- Create `pnpm-workspace.yaml` with a `catalog:` holding the Angular, Nest, rxjs, lodash, @types/lodash and typescript versions. Add a second named catalog (e.g. `catalogs.angular-ts`) for the TS version the Angular compiler supports, if it differs from TS 6.
- Root `package.json` drops all runtime `dependencies`. Each package declares what it uses:
  - `peerDependencies` with real ranges, e.g. angular `>=20 <22`, `@nestjs/common ^11`, rxjs `^7.4`, lodash
  - the same packages as `devDependencies: "catalog:"`
  - internal dependencies as `"workspace:*"`

### 2. Move packages: `src/<pkg>` → `packages/<pkg>`
- `git mv src/<pkg>/package.json packages/<pkg>/`, and move the rest to `packages/<pkg>/src/`. Move `src/test` to `test/`.
- Package `package.json` pattern for the tsc-built packages (shown for `execution`):
  ```json
  {
    "name": "@entity-space/execution",
    "type": "module",
    "sideEffects": false,
    "files": ["dist"],
    "exports": {
      ".": {
        "@entity-space/source": "./src/index.ts",
        "import":  { "types": "./dist/esm/index.d.ts", "default": "./dist/esm/index.js" },
        "require": { "types": "./dist/cjs/index.d.ts", "default": "./dist/cjs/index.js" }
      },
      "./testing": { "@entity-space/source": "./src/testing/index.ts" }
    },
    "dependencies": { "@entity-space/elements": "workspace:*", "@entity-space/utils": "workspace:*" },
    "peerDependencies": { "rxjs": "^7.4.0" },
    "devDependencies": { "rxjs": "catalog:" }
  }
  ```
  The custom `@entity-space/source` condition replaces every `paths` mapping (root `tsconfig.json`, each package tsconfig, `vite-tsconfig-paths`). Tools that don't enable the condition, such as the apps, ng-packagr and npm consumers, fall through to `dist`.
- `packages/angular/package.json` is different, see step 5.
- Publishing: `pnpm -r --filter "./packages/**" publish --access public`. It runs from the package folders (or `publishConfig.directory`) and rewrites `workspace:*` to real versions. Delete `tools/publish-all.js`. The old step that copied package.json into dist goes away, so drop `./package.json` from the tsconfig `include`.

### 3. tsconfigs (TS 6)
- `tsconfig.base.json`: add `"customConditions": ["@entity-space/source"]`, `"composite": true`, `"declaration": true`, `"sourceMap": true`, `"emitDecoratorMetadata": true`. Keep the existing strict flags and `experimentalDecorators`.
- `packages/<pkg>/tsconfig.json`: extends base, `rootDir: ./src`, `outDir: ./dist/esm`, `tsBuildInfoFile: ./dist/esm.tsbuildinfo`, include `src/**/*.ts`, exclude `**/*.test.ts` and `**/testing`, `references` to its dependencies' `tsconfig.json`. No `paths`.
- `packages/<pkg>/tsconfig.cjs.json`: extends `./tsconfig.json`, `module: commonjs`, `moduleResolution: bundler`, `outDir: ./dist/cjs`, its own tsBuildInfo. TS 6 deprecates `moduleResolution: node`, which today's CJS configs use. TS 6 allows `bundler` together with `module: commonjs`; check this at implementation time. If it fails, the fallback is `"ignoreDeprecations": "6.0"`.
- Root `tsconfig.json`: remove `baseUrl` (deprecated in TS 6) and `paths`. Add `noEmit`, `types: ["node"]` (TS 6 defaults `types` to `[]`), include `packages/*/src/**/*.ts` and `test/**/*.ts`. This still typechecks the Angular package's sources in the editor; decorators typecheck fine under plain TS.
- `tsconfig.build.json`: point the references at `packages/*/tsconfig{,.cjs}.json`, **without** `packages/angular` (delete `src/angular/tsconfig.json` and `tsconfig.cjs.json`).
- Upgrade `typescript` to 6.x in the catalog. The Angular package and the apps keep whatever TS version their Angular/Nest CLI supports (Angular and ng-packagr have a strict TS peer range). They consume built `.d.ts` files of the other packages, so a mismatch is harmless.

### 4. CJS marker and ESM caveat
- `tools/write-cjs-markers.mjs` writes `packages/*/dist/cjs/package.json` = `{"type":"commonjs"}` for every package that has a `dist/cjs` folder. Without it, `"type":"module"` would make Node treat the CJS files as ESM. It runs as part of `build:lib`.
- Known limitation, not addressed in this plan: the tsc ESM output keeps extensionless relative imports, so it works in bundlers (Angular) but not in Node-native ESM. Node consumers such as Nest use the CJS build, which is fine. A later fix would be `.js` extensions or `rewriteRelativeImportExtensions`. (The ng-packagr output for `@entity-space/angular` is bundled FESM, so the caveat doesn't apply there.)

### 5. `@entity-space/angular` with ng-packagr
- devDependencies (in `packages/angular`): `@angular/cli`, `@angular/build`, `@angular/compiler-cli`, `@angular/compiler`, `ng-packagr`, `@angular/core`, `@angular/router`, `@angular/common`, `rxjs`, `vitest`, `jsdom`, and `typescript` at the version Angular supports (`catalog:angular-ts` if needed).
- `ng-package.json`:
  ```json
  {
    "$schema": "../../node_modules/ng-packagr/ng-package.schema.json",
    "dest": "dist",
    "lib": { "entryFile": "src/index.ts" },
    "allowedNonPeerDependencies": ["@entity-space/"]
  }
  ```
- `tsconfig.lib.json`: standalone (does **not** extend `tsconfig.base.json`, so no `customConditions` and no `composite`), `moduleResolution: bundler`, strict flags copied over, `"angularCompilerOptions": { "compilationMode": "partial", "strictTemplates": true }`. Without the source condition, `@entity-space/execution` etc. resolve to their built `dist` `.d.ts` files, so `tsc -b` must run first.
- `angular.json`: one project `entity-space-angular`, `projectType: library`:
  - `build`: `@angular/build:ng-packagr`, `project: ng-package.json`, `tsConfig: tsconfig.lib.json`
  - `test`: `@angular/build:unit-test` (vitest runner), `tsConfig: tsconfig.spec.json`. Library support of this builder needs checking at implementation time. The fallback is `@analogjs/vitest-angular` with a `vitest.config.mts` in `packages/angular`.
- `package.json`:
  ```json
  {
    "name": "@entity-space/angular",
    "sideEffects": false,
    "scripts": { "build": "ng build", "test": "ng test --watch=false" },
    "publishConfig": { "directory": "dist", "linkDirectory": true },
    "dependencies": { "@entity-space/elements": "workspace:*", "@entity-space/execution": "workspace:*", "@entity-space/utils": "workspace:*" },
    "peerDependencies": { "@angular/core": ">=20 <22", "@angular/router": ">=20 <22", "lodash": "4.17.21", "rxjs": "^7.4.0" }
  }
  ```
  ng-packagr writes its own `dist/package.json` with the APF `exports`. `publishConfig.directory` makes `pnpm publish` pack `dist` (still rewriting `workspace:*`), and `linkDirectory` makes the workspace symlink in the demo app point to `dist`, so the app consumes the real APF output. Check at implementation time that `linkDirectory` behaves as expected. The fallback is pointing the source `package.json`'s `exports` at the FESM files in `dist`.
- Move the Angular package's tests (if any) out of the root vitest run: root `vitest.config.mts` excludes `packages/angular/**`.

### 6. `@entity-space/nestjs` and its tests
- Stays tsc-built like the other packages (step 3), so controllers, pipes, guards and modules compile as they are.
- Add peers `@nestjs/core` and `reflect-metadata` once the package uses more than `@nestjs/common`; same packages as `catalog:` devDependencies.
- Nest CLI plugins (e.g. the `@nestjs/swagger` plugin) don't run under `tsc`. The package writes `@ApiProperty` etc. by hand. Note this in the package's readme.
- Tests: vitest compiles with esbuild, which doesn't emit decorator metadata, so Nest DI breaks in tests. Add `unplugin-swc` + `@swc/core` to the root devDependencies and use it only for the nestjs tests (step 7).

### 7. Library tests (root vitest)
- `vitest.config.mts`:
  - drop `vite-tsconfig-paths`
  - set `resolve.conditions` and `ssr.resolve.conditions` to `["@entity-space/source", ...defaults]`
  - `setupFiles: ["./test/custom-matchers.ts"]`
  - `typecheck.tsconfig: "./tsconfig.json"`
  - `test.projects`:
    - `lib`: `include: ["packages/*/src/**/*.test.ts", "test/**/*.test.ts"]`, `exclude: ["packages/angular/**", "packages/nestjs/**"]`, default esbuild transform
    - `nestjs`: `include: ["packages/nestjs/src/**/*.test.ts"]`, `plugins: [swc.vite({ jsc: { transform: { legacyDecorator: true, decoratorMetadata: true } } })]`
- Upgrade vitest and @vitest/coverage-v8 to the current major. vitest 2 is old, and the `projects` and conditions APIs differ between versions.

### 8. Demo apps
- `apps/demo-angular`: `ng new demo-angular --directory apps/demo-angular --standalone --skip-git --skip-install --package-manager pnpm`.
  - Add deps `@entity-space/angular`, `@entity-space/execution` and `@entity-space/elements` as `workspace:*`.
  - In `angular.json`, set `serve.options.prebundle.exclude: ["@entity-space/*"]` so the dev server picks up rebuilt `dist`.
  - Use `provideEntitySpace()` from `packages/angular/src/provide-entity-space.fn.ts`.
- `apps/demo-nestjs`: `nest new demo-nestjs --directory apps/demo-nestjs --skip-git --skip-install --package-manager pnpm`.
  - Add deps `@entity-space/nestjs`, `@entity-space/execution` and `@entity-space/elements` as `workspace:*`.
  - Use `provideEntitySpace()` from `packages/nestjs/src/provide-entity-space.fn.ts`. Keep Nest's default jest.
- Both apps are `"private": true` and have `build`, `test` and `start` scripts that call their own CLI.
- Optional follow-up: a private `packages/demo-model` (blueprints shared by both apps, built dual like the other packages).

### 9. Root scripts
```json
"clean":           "rimraf --glob packages/*/dist apps/*/dist coverage",
"build:lib":       "tsc -b tsconfig.build.json && node tools/write-cjs-markers.mjs && pnpm --filter @entity-space/angular build",
"build:apps":      "pnpm -r --filter \"./apps/**\" build",
"build":           "pnpm build:lib && pnpm build:apps",
"dev:lib":         "tsc -b tsconfig.build.json --watch",
"dev:lib:angular": "pnpm --filter @entity-space/angular build --watch",
"test:lib":        "vitest run --coverage --typecheck && pnpm --filter @entity-space/angular test",
"test:apps":       "pnpm -r --filter \"./apps/**\" test",
"test":            "pnpm test:lib && pnpm test:apps",
"publish:lib":     "pnpm build:lib && pnpm -r --filter \"./packages/**\" publish --access public"
```
- `build:apps` and `test:apps` expect the lib to be built already. The combined scripts handle that.
- The Angular package's test run needs the other packages built, because it resolves them through `dist`. Running `pnpm build:lib` once (or `dev:lib`) before `test:lib` on a fresh clone is enough; consider a `pretest:lib` hook that runs `tsc -b tsconfig.build.json` (a no-op when up to date).
- For live development on Angular, run `dev:lib` and `dev:lib:angular` in two terminals (or add `concurrently` later).

### 10. Housekeeping
- `.gitignore`: `packages/*/dist`, `apps/*/dist`, `.angular/`. Drop the `/dist`, `/tmp` and `/.yarn` entries.
- Update `CLAUDE.md`, `.claude/rules/*` and `.claude/skills/*` wherever they mention `src/<pkg>` paths. Also update `.vscode/settings.json` if needed.
- Remove the `tmp/` tsbuildinfo location (it now lives in each package's `dist`).

## Verification
1. `pnpm install` gives no peer warnings for the lib packages.
2. `pnpm build:lib` produces:
   - `packages/<pkg>/dist/{esm,cjs}` with `.d.ts` files and `dist/cjs/package.json` for the tsc-built packages. Run a second time, `tsc -b` is a no-op (project references working).
   - `packages/angular/dist` with `fesm2022/*.mjs`, `index.d.ts` and a generated `package.json`.
3. Add a throwaway `@Component` to `packages/angular/src`: the FESM output contains `ɵɵngDeclareComponent` (partial compilation), and the demo app renders it after `ng build` (AOT).
4. From `apps/demo-nestjs`: `node -e "console.log(Object.keys(require('@entity-space/execution')))"` works (CJS path). A throwaway controller in `packages/nestjs` gets mounted by the demo app and responds.
5. `pnpm dlx @arethetypeswrong/cli --pack packages/execution`: CJS and bundler resolve correctly. node16-ESM is expected to complain (see step 4).
6. `pnpm test:lib`: all existing tests and the typecheck pass, the same as before the move. A nestjs test that resolves an injected provider through `Test.createTestingModule` passes (swc metadata working). `ng test` in `packages/angular` passes.
7. `pnpm test:apps`, then `pnpm test`.
8. `pnpm build`, then run `pnpm --filter demo-nestjs start` and `pnpm --filter demo-angular start`. The Angular app loads entities from the Nest app.
9. `pnpm -r --filter "./packages/**" publish --dry-run`: packed manifests show real versions instead of `workspace:*`. The tsc-built tarballs contain only `dist` and `package.json`; the Angular tarball is the contents of `packages/angular/dist`.
