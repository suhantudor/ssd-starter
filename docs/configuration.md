# Configuration Reference

`sdd-kit` stores project-level settings in `.sdd/project/config.json`, architectural guardrails in `.sdd/project/constitution.md`, and per-spec workflow state in `.sdd/project/specs/<ID>-<slug>/state.json`.

## Concise vs. Full `config.json`

`loadProjectConfig()` in [`.sdd/core/scripts/lib/sdd-utils.mjs`](../.sdd/core/scripts/lib/sdd-utils.mjs) merges `DEFAULT_PROJECT_CONFIG` on load, so hand-written configs can stay minimal while supporting full overrides.

### Minimal Example
```json
{
  "enabled": true,
  "projectName": "my-service",
  "languages": ["go"]
}
```

### Full Reference Example
```json
{
  "schemaVersion": 1,
  "enabled": true,
  "projectName": "my-project",
  "languages": ["ts", "go"],
  "specsDir": ".sdd/project/specs",
  "ledgerFile": ".sdd/project/ledger.csv",
  "guard": {
    "mode": "advisory",
    "protectedPaths": ["src/", "cmd/", "internal/", "pkg/"],
    "strictPaths": ["src/auth/"]
  },
  "routing": {
    "SPEC": "pro",
    "SCENARIOS": "pro",
    "TESTS": "fast",
    "BUILD": "fast",
    "VERIFY": "fast",
    "REVIEW": "pro"
  },
  "budget": {
    "defaultUsd": 5.0,
    "softWarnPct": 75,
    "hardStopPct": 100
  },
  "bdd": {
    "adapter": "playwright-bdd",
    "generatedDir": ".sdd/.cache/bdd",
    "resultsFile": ".sdd/.cache/last-results.json",
    "scopes": ["@web", "@customer", "@admin", "@api", "@cli", "@unit"]
  },
  "coverage": {
    "roots": ["src/", "cmd/"],
    "ignore": ["/api/health-internal"]
  },
  "conventions": {
    "architectureDocs": ["docs/APP_ARCHITECTURE.md"],
    "implementationSkills": [],
    "errorCodePattern": "ERR_[A-Z]{3}_[1-5][0-9]{3}",
    "verifyCommands": ["npx tsc --noEmit", "go vet ./...", "go test ./..."]
  },
  "pricing": {
    "defaultRate": {
      "inputPer1M": 2.0,
      "cacheReadPer1M": 0.25,
      "outputPer1M": 10.0
    },
    "models": {
      "custom-model": {
        "inputPer1M": 1.5,
        "cacheReadPer1M": 0.15,
        "outputPer1M": 6.0
      }
    }
  }
}
```

## Field Reference

### Top-Level Keys

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `schemaVersion` | `number` | `1` | Config schema version checked by `sdd upgrade`. |
| `enabled` | `boolean` | `true` | Setting `false` disables all hooks and CLI commands cleanly. |
| `projectName` | `string` | Repo folder name | Displayed in `sdd status`, `dashboard.md`, and `context-map.md`. |
| `languages` | `string[]` | `[]` | Configured language keys (`ts`, `js`, `go`, `python`, `rust`, `java`, `csharp`, `ruby`). Scopes `sdd coverage` route discovery and populates `context-map.md`. |
| `specsDir` | `string` | `".sdd/project/specs"` | Relative path where spec folders are stored. |
| `ledgerFile` | `string` | `".sdd/project/ledger.csv"` | Repo-wide CSV expense rollup path. |

### `guard`

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `guard.mode` | `"advisory" \| "strict"` | `"advisory"` | `"advisory"` logs one-time warnings for unapproved/drifted edits; `"strict"` blocks writes to `protectedPaths` with `decision: "deny"`. |
| `guard.protectedPaths` | `string[]` | `["src/"]` | Path prefixes guarded by `phase-guard.mjs` (also used as fallback roots by `sdd coverage`). |
| `guard.strictPaths` | `string[]` | `[]` | Sensitive path prefixes (e.g., `["src/auth/"]`) always enforced in `strict` mode even when `guard.mode` is `"advisory"`. |

### `routing`

Advisory model-tier hints displayed by `sdd status` for each phase:

| Key | Default |
| :--- | :--- |
| `routing.SPEC` | `"pro"` |
| `routing.SCENARIOS` | `"pro"` |
| `routing.TESTS` | `"fast"` |
| `routing.BUILD` | `"fast"` |
| `routing.VERIFY` | `"fast"` |
| `routing.REVIEW` | `"pro"` |

### `budget`

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `budget.defaultUsd` | `number` | `5.0` | Default per-spec budget in USD when `sdd new` is run without `--budget`. |
| `budget.softWarnPct` | `number` | `75` | Utilization percentage triggering a one-time `Budget Warning` system message. |
| `budget.hardStopPct` | `number` | `100` | Utilization percentage triggering `terminationBehavior: "terminate"` in `budget-gate.mjs`. |

### `bdd`

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `bdd.adapter` | `string` | `"none"` | Active BDD adapter (`playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`, `none`). |
| `bdd.generatedDir` | `string` | `".sdd/.cache/bdd"` *(when `playwright-bdd`)* | Output folder for generated BDD specs. |
| `bdd.resultsFile` | `string` | `".sdd/.cache/last-results.json"` | Path to Playwright JSON or Cucumber JSON test results parsed by `status`, `audit`, `verify`, and `expense-tracker`. |
| `bdd.scopes` | `string[]` | `["@web"]` | Allowed project scope tags enforced by `sdd audit` and `ci-check.mjs`. |
| `bdd.runCommand` | `string` | `"go test -v ./.sdd/project/bdd"` *(when `godog`)* | Informational test execution command for the configured adapter. |

### `coverage`

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `coverage.roots` | `string[]` | Falls back to `guard.protectedPaths` or `["src", "cmd", "internal", "pkg", "app"]` | Directory roots scanned by generic route discovery (ignored when Next.js `src/app` or `app` App Router is detected). |
| `coverage.ignore` | `string[]` | `[]` | Route patterns (e.g., `"/api/auth/[...all]"`) excluded from `sdd coverage` denominator. |

### `conventions`

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `conventions.architectureDocs` | `string[]` | `[]` | Paths read by `sdd-architect` before authoring specs. |
| `conventions.implementationSkills` | `string[]` | `[]` | Skill names referenced during implementation. |
| `conventions.errorCodePattern` | `string` | `""` | Regex pattern documented in `spec.md` and checked by `sdd-reviewer` (e.g., `"ERR_[A-Z]{3}_[1-5][0-9]{3}"`). |
| `conventions.verifyCommands` | `string[]` | `[]` | Shell commands executed by `sdd verify --run-checks` and `sdd phase DONE --run-checks`. |

### `pricing`

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `pricing.defaultRate` | `object` | `{ inputPer1M: 2.0, cacheReadPer1M: 0.25, outputPer1M: 10.0 }` | Fallback per-1M-token USD rates for models not listed in `pricing.json` or `pricing.models`. |
| `pricing.models` | `object` | `{}` | Per-model rate overrides keyed by model name or prefix (`{ inputPer1M, cacheReadPer1M, outputPer1M }`). |

## Per-Spec `state.json`

Created by `sdd new` inside `.sdd/project/specs/<ID>-<slug>/state.json` (manage via `sdd.mjs`, except `budgetUsd` / `budgetHardCapBypass` overrides):

| Field | Description |
| :--- | :--- |
| `specId`, `featureSlug` | Spec identifier (e.g., `"SDD-001"`) and slug. |
| `active` | Only one spec should have `"active": true` at a time. `sdd new` and `sdd change` deactivate other specs; `sdd phase DONE` sets `active: false`. |
| `phase` | Current lifecycle phase: `SPEC`, `SCENARIOS`, `TESTS`, `BUILD`, `VERIFY`, or `DONE`. |
| `approved`, `approvedAt`, `approvedHash` | Set by `sdd approve`. `approvedHash` is the SHA-256 hex digest of `spec.md` + `scenarios/*.feature`. |
| `budgetUsd`, `softWarnPct`, `hardStopPct` | Per-spec budget overrides copied from `config.json` / `--budget` at creation. |
| `budgetHardCapBypass` | Set to `true` manually to allow continuing past `hardStopPct` (`100%`). |
| `phaseHistory`, `changeHistory` | Timestamped audit trails updated by `sdd phase` and `sdd change`. |

## Phase 0 `constitution.md`

`init.mjs` scaffolds `.sdd/project/constitution.md` from [`.sdd/core/templates/constitution.md`](../.sdd/core/templates/constitution.md) with `<Project Name>` and `<Languages>` pre-filled. Document immutable stack, runtime/database, auth/RBAC, error-contract, and testing boundary invariants here so `sdd-architect`, `sdd-qa`, and `sdd-reviewer` enforce them on every feature.
