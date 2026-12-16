# BDD Adapters & Gherkin Authoring

All BDD wiring, fixtures, and step definitions live inside `.sdd/project/bdd/`, while generated runner files and test result JSON live inside the gitignored `.sdd/.cache/` directory.

## Supported Adapters

### 1. `playwright-bdd` (Playwright + Gherkin)
Scaffolded files: `.sdd/project/bdd/playwright.ts`, `fixtures.ts`, and per-surface step files under `steps/` (`api.steps.ts`, `ui.steps.ts`, `flows.steps.ts`, `seo.steps.ts`, `a11y.steps.ts`, `webhooks.steps.ts`, `security.steps.ts`, `integrations.steps.ts`, `cli.steps.ts`).

`createSddBddProjects()` defines three Playwright projects filtered by tag:
- `bdd-web` (`@web`, output in `.sdd/.cache/bdd/web`)
- `bdd-customer` (`@customer`, uses `authenticatedStorageState`)
- `bdd-admin` (`@admin`, uses `authenticatedStorageState`)

Wire it into `playwright.config.ts`:

```ts
import { createSddBddProjects } from "./.sdd/project/bdd/playwright";

export default defineConfig({
  reporter: [["list"], ["json", { outputFile: ".sdd/.cache/last-results.json" }]],
  projects: [
    ...existingProjects,
    ...createSddBddProjects({ authenticatedStorageState: manualStorageState() }),
  ],
});
```

> **Note for JS/TS linters & TypeScript:** Exclude `.sdd/core/**` and `.sdd/.cache/**` from your linter/formatter (e.g., `biome.jsonc` / `eslint`) and `tsconfig.json` `exclude`.

### 2. `vitest-cucumber` (Headless TypeScript BDD)
Scaffolded files: `.sdd/project/bdd/vitest.bdd.config.ts` and `.sdd/project/bdd/steps/example.steps.ts`.

```bash
npm install -D vitest @amiceli/vitest-cucumber
npx vitest run --config .sdd/project/bdd/vitest.bdd.config.ts
```

### 3. `pytest-bdd` (Python)
Scaffolded files: `.sdd/project/bdd/conftest.py` and `.sdd/project/bdd/test_bdd.py` (automatically binds `../specs`).

```bash
pip install pytest pytest-bdd
pytest .sdd/project/bdd
```

### 4. `godog` (Go)
Scaffolded files: `.sdd/project/bdd/sdd_test.go`, `api_steps.go`, and `README.md`.

`sdd_test.go` reads `../specs`, supports `SDD_BASE_URL` (default `http://localhost:8080`) and `SDD_TAGS`, includes an optional commented `httptest.NewServer(...)` block for zero-server in-process testing, and emits Cucumber JSON to `../../.cache/last-results.json`.

> **Important:** `go test ./...` intentionally skips dot-prefixed directories like `.sdd/`. Target `./.sdd/project/bdd` explicitly:

```bash
go get github.com/cucumber/godog@latest
SDD_BASE_URL=http://localhost:8080 go test -v ./.sdd/project/bdd

# Optional tag filter
SDD_TAGS="@api && not @wip" go test -v ./.sdd/project/bdd
```

### 5. `none`
No files are scaffolded under `.sdd/project/bdd/`. Use for spec-only workflows or languages without a built-in adapter (`rust`, `java`, `csharp`, `ruby`, `js` by default) while still tracking specs, drift, `verifyCommands`, and expense reports.

---

## Gherkin Surfaces & Tagging Rules

### Surfaces (`sdd new --surfaces ...`)
- `api` -> `scenarios/api.feature` (default)
- `ui` -> `scenarios/ui.feature`
- `flows` -> `scenarios/flows.feature` (multi-step stateful journeys)
- `webhooks` -> `scenarios/webhooks.feature` (signature verification & idempotency)
- `security` -> `scenarios/security.feature` (IDOR / RBAC boundaries)

### Required Tags
Every `Feature` or `Scenario` checked by `sdd audit` and `ci-check.mjs` must resolve:
1. **Project Scope Tag**: At least one tag listed in `.sdd/project/config.json` `bdd.scopes` (e.g., `@web`, `@api`, `@cli`).
2. **Spec Tag**: `@spec:<ID>` (e.g., `@spec:FEAT-001`).
3. **Behavior Tag**: `@happy-path` paired with negative contract tags (`@validation`, `@auth`, `@not-found`, `@conflict`, `@security`).

### Telemetry Correlation (`last-results.json`)
`parseTestResults()` in `sdd-utils.mjs` automatically detects whether `bdd.resultsFile` (default `.sdd/.cache/last-results.json`) is:
- **Cucumber JSON** (array of feature objects, e.g., from `godog`), or
- **Playwright JSON** (`{ suites: [...] }`),

matching scenarios by `@spec:<ID>` tag or spec folder name (`<ID>-<slug>`) to feed `sdd status`, `sdd verify`, `expense-tracker.mjs`, and `dashboard.md`.
