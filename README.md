# SDD Kit (`sdd-kit`)

A reusable, project-agnostic **Spec-Driven Development (SDD)** plugin for Antigravity combining:
- **Five-Phase Lifecycle CLI** (`SPEC` → `GHERKIN` → Human Approval → `RED` → `IMPLEMENT` → `VERIFY` → `DONE`) with SHA-256 **spec drift detection**
- **Executable Gherkin Scenarios** with multi-stack adapters (`playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`)
- **Agent Execution Expense Engine v2** (uncached/cached/output token billing, **subagent rollup**, **rework/retry overhead**, **efficiency insights**, and **cost per passing scenario**)
- **Self-Contained Per-Repo Isolation** with zero machine-user (`~/`) installation and a clean separation between the core engine (`.sdd/core/`) and project files (`.sdd/project/`)
- **CI/CD Gate** (`ci-check.mjs`) and PR summary generator

---

## Architecture

`sdd-kit` keeps everything inside the target repository under `.sdd/`, cleanly split between the replaceable engine (`.sdd/core/`) and project-owned workspace files (`.sdd/project/`), activated by a 5-line `.agent/plugins.json` pointer.

`sdd-starter` itself uses this exact layout: `.sdd/core/` holds the canonical `sdd-kit` plugin copied into opted-in repositories by `.sdd/core/installer/init.mjs`, and `.sdd/project/` holds `sdd-starter`'s own SDD workspace.

```mermaid
flowchart LR
    OptIn["repo/.agent/plugins.json<br/>(5-line opt-in pointing to .sdd/core)"]
    Core["repo/.sdd/core/<br/>(Core Engine: plugin, hooks, CLI, templates, pricing)"]
    Project["repo/.sdd/project/<br/>(Project Files: config.json, specs/, bdd/, ledger.csv)"]
    Cache["repo/.sdd/.cache/<br/>(Gitignored generated BDD tests & last-results.json)"]

    OptIn -- "loads plugin only in this repo" --> Core
    Core -- "reads config & writes specs/reports" --> Project
    Core -- "reads test telemetry" --> Cache
```

### Directory Layout

```text
your-project/                           # Self-contained opted-in repository
├── .agent/plugins.json                 # Registers .sdd (include_only: ["core"])
└── .sdd/
    ├── .gitignore                      # Ignores .cache/
    ├── .cache/                         # Gitignored generated tests & last-results.json
    ├── core/                           # Replaceable sdd-kit engine (upgraded via --upgrade-core)
    │   ├── plugin.json                 # Antigravity plugin manifest (v1.2.0)
    │   ├── hooks.json                  # PreToolUse, PreInvocation, PostInvocation, Stop
    │   ├── rules/AGENTS.md             # Project-agnostic SDD rules
    │   ├── agents/sdd-architect.md     # Specialist SDD + Gherkin subagent
    │   ├── skills/                     # sdd-workflow, gherkin-bdd, expense-reporting
    │   ├── templates/                  # spec.md, feature.feature
    │   └── scripts/
    │       ├── sdd.mjs                 # Lifecycle CLI (new, approve, phase, status, audit, verify, coverage, dashboard, pr-summary, upgrade)
    │       ├── ci-check.mjs            # CI gate script
    │       ├── phase-guard.mjs         # PreToolUse spec & drift guard (advisory or strict)
    │       ├── budget-gate.mjs         # PreInvocation debounced warnings & budget hard cap
    │       ├── expense-tracker.mjs     # PostInvocation & Stop telemetry + subagent/rework tracker
    │       ├── pricing.json            # Default USD per-1M-token model rates
    │       └── lib/sdd-utils.mjs       # Shared SDD utilities
    └── project/                        # Project-owned files (untouched on --upgrade-core)
        ├── config.json                 # Project rules, guard mode, budget, BDD scopes & conventions
        ├── dashboard.md                # Auto-generated repo rollup of specs, coverage & spend
        ├── ledger.csv                  # Repo-wide cost ledger across specs
        ├── bdd/                        # Chosen BDD adapter & step definitions
        └── specs/<ID>-<slug>/
            ├── state.json              # Phase, phaseHistory, approval hash, budget overrides
            ├── spec.md                 # Technical specification
            ├── scenarios/*.feature     # Executable Gherkin scenarios
            ├── verification.json       # Immutable release evidence snapshot (written on DONE / verify)
            ├── expense-report.json     # Machine-readable cost & telemetry report
            └── expense-report.md       # PR-ready Markdown expense report
```

---

## Quick Start (Opting a Project In)

Clone `sdd-starter` anywhere and run `init.mjs` targeting your repository (nothing is installed under `~/`):

```bash
git clone <your-sdd-starter-repo-url> sdd-starter
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project
```

To upgrade `.sdd/core/` later without touching `.sdd/project/`:

```bash
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project --upgrade-core
```

Options:
- `--dir <path>`: target repo (defaults to CWD)
- `--adapter <playwright-bdd|vitest-cucumber|pytest-bdd|godog|none>`: auto-detected by default from `playwright.config.*`, `vitest.config.*`, `pyproject.toml`/`pytest.ini`, or `go.mod`
- `--mode <advisory|strict>`: `advisory` (warn only, default) or `strict` (hard-block edits to protected paths before approval or on spec drift)
- `--protected <paths>`: comma-separated protected path prefixes (default: `src/`)
- `--project-name <name>`: override project name in `.sdd/project/config.json`
- `--force`: overwrite existing starter files (including `.sdd/core/` and `.sdd/project/` starter files)
- `--upgrade-core`: refresh `.sdd/core/` and `.agent/plugins.json` only, leaving `.sdd/project/` untouched

For `playwright-bdd` projects, wire `.sdd/project/bdd/playwright.ts` into `playwright.config.ts`:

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

> **Note for JS/TS linters & TypeScript:** Exclude `.sdd/core/**` and `.sdd/.cache/**` from your project's linter/formatter (e.g., `biome.jsonc` / `eslint`) and `tsconfig.json` `exclude`.

### Go (`godog`) Adapter

When `go.mod` is present (or `--adapter godog` is passed), `init.mjs` scaffolds:
- `.sdd/project/bdd/sdd_test.go` (`godog.TestSuite` reading `../specs`, emitting Cucumber JSON to `../../.cache/last-results.json`)
- `.sdd/project/bdd/api_steps.go` (reusable HTTP + JSON dot-path + `error.code` regex steps with per-scenario reset)
- `.sdd/project/bdd/README.md` (setup & `httptest.NewServer` guide)

Defaults set for Go: `guard.protectedPaths: ["cmd/", "internal/", "pkg/"]`, `bdd.scopes: ["@api", "@cli", "@unit"]`, `conventions.verifyCommands: ["go vet ./...", "go test ./..."]`.

Install `godog` and run scenarios explicitly (Go's `./...` skips dot-prefixed folders like `.sdd/`):
```bash
go get github.com/cucumber/godog@latest
SDD_BASE_URL=http://localhost:8080 go test -v ./.sdd/project/bdd
```

---

## Lifecycle CLI (`.sdd/core/scripts/sdd.mjs`)

| Command | Purpose |
| :--- | :--- |
| `node .sdd/core/scripts/sdd.mjs new <ID> <slug> [--title "..."] [--budget 5]` | Deactivates any prior active spec and scaffolds `.sdd/project/specs/<ID>-<slug>/` (`state.json`, `spec.md`, `scenarios/api.feature`). |
| `node .sdd/core/scripts/sdd.mjs phase <SPEC\|GHERKIN\|RED\|IMPLEMENT\|VERIFY\|DONE> [--run-checks]` | Transitions phase, records timestamp in `phaseHistory`, and on `DONE` sets `active: false`, updates `.sdd/project/ledger.csv`, and writes `verification.json`. |
| `node .sdd/core/scripts/sdd.mjs approve [--spec <dir>]` | Marks `approved: true` and stores SHA-256 `approvedHash` of `spec.md` + `scenarios/*.feature` for drift detection. |
| `node .sdd/core/scripts/sdd.mjs status [--spec <dir>]` | Prints active spec, phase, approval/drift status, scenario pass/fail counts, verification verdict, spend, rework, and subagent rollup. |
| `node .sdd/core/scripts/sdd.mjs audit [--spec <dir>]` | Validates scope tags, `@spec:<ID>` tags, negative contract coverage, spec drift, and execution coverage against `last-results.json`. |
| `node .sdd/core/scripts/sdd.mjs verify [--spec <dir> \| --all] [--run-checks] [--json]` | Generates/refreshes `verification.json` (git commit, drift state, scenario pass/fail counts, optional `verifyCommands` execution). |
| `node .sdd/core/scripts/sdd.mjs coverage [--fail-under <pct>] [--include-spec-md] [--json]` | Scans API routes and UI pages (Next.js App Router or Express/Go/FastAPI) against Gherkin scenarios (expanding `Scenario Outline` tables). |
| `node .sdd/core/scripts/sdd.mjs dashboard [--out <path> \| --stdout]` | Generates `.sdd/project/dashboard.md` combining spec phase/drift/verification, route coverage, cost metrics, and efficiency hotspots. |
| `node .sdd/core/scripts/sdd.mjs pr-summary [--spec <dir>]` | Outputs a compact Markdown block ready to paste into a pull request description. |
| `node .sdd/core/scripts/sdd.mjs upgrade` | Checks `.sdd/project/config.json` `schemaVersion` and prints core upgrade instructions. |

---

## Expense Reporting v2 & Budget Guardrails

`expense-tracker.mjs` incrementally reads Antigravity's `transcript.jsonl` on `PostInvocation` and `Stop` hooks (using `.expense_cursor.json` for idempotency):

1. **Exact Token Billing**: Computes `(input_tokens / 1e6) * inputPer1M + (cache_read_tokens / 1e6) * cacheReadPer1M + (output_tokens / 1e6) * outputPer1M`. Rates come from `.sdd/core/scripts/pricing.json` and can be overridden per project in `.sdd/project/config.json` (`"pricing": { "models": { ... } }`).
2. **Subagent Cost Rollup**: Automatically detects child subagent conversations invoked during the run, reads their transcripts, and aggregates tokens, tool calls, failures, and spend into `totals.subagentCostUsd` and `subagents[]`.
3. **Rework / Retry Overhead**: Any model invocation immediately following a failed tool/command (`exit_code !== 0`) is attributed to `totals.reworkCostUsd` and `totals.reworkInvocations`.
4. **Scenario Cost Efficiency**: Reads `.sdd/.cache/last-results.json` to compute `passedScenarios`, `failedScenarios`, `costPerScenarioUsd`, and `costPerPassingScenarioUsd`.
5. **Budget Gate (`budget-gate.mjs`)**:
   - **75% (`softWarnPct`)**: Injects a one-time debounced budget warning.
   - **100% (`hardStopPct`)**: Terminates execution with instructions to raise `budgetUsd` or set `"budgetHardCapBypass": true` in `state.json`.
6. **Clean Non-SDD Sessions**: When no spec has `"active": true`, telemetry is written only to the conversation scratch directory — never dirtying `.sdd/project/` in Git.

Manual regeneration from any transcript:
```bash
node .sdd/core/scripts/expense-tracker.mjs --transcript <path-to-transcript.jsonl> --spec .sdd/project/specs/<ID>-<slug>
```

---

## CI/CD Gate (`ci-check.mjs`)

Run in CI (see `.sdd/core/installer/ci/sdd-check.yml`) to enforce spec hygiene before merge:

```bash
node .sdd/core/scripts/ci-check.mjs [--allow-active] [--max-budget 5.0] [--require-verified] [--min-coverage 80]
```

Checks:
- Valid `.sdd/project/config.json`
- No unfinished `"active": true` specs merged by mistake (unless `--allow-active`)
- Zero **spec drift** (`approvedHash` matches `spec.md` + `scenarios/*.feature`)
- Every scenario carries a valid project scope tag and `@spec:<ID>` tag
- Optional `--max-budget` enforcement against `expense-report.json`
- Optional `--require-verified` enforcement requiring `verification.json` with `verdict: "verified"` on `DONE` specs
- Optional `--min-coverage` enforcement against `sdd coverage` route percentage

---

## Configuration Schema (`.sdd/project/config.json`)

```json
{
  "schemaVersion": 1,
  "version": 1,
  "enabled": true,
  "projectName": "my-project",
  "specsDir": ".sdd/project/specs",
  "ledgerFile": ".sdd/project/ledger.csv",
  "guard": {
    "mode": "advisory",
    "protectedPaths": ["src/"]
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
    "scopes": ["@web", "@customer", "@admin"]
  },
  "conventions": {
    "architectureDocs": ["docs/APP_ARCHITECTURE.md"],
    "implementationSkills": [],
    "errorCodePattern": "",
    "verifyCommands": ["yarn tsc --noEmit"]
  },
  "pricing": {
    "models": {}
  }
}
```

---

## Self-Testing `sdd-kit`

Run the isolated verification suite from `sdd-starter` (tests uninitialized no-ops, multi-stack `init.mjs` + `--upgrade-core`, `sdd.mjs` lifecycle, spec drift detection, subagent + rework rollup, Playwright & Cucumber JSON parsing, budget gates, and `ci-check.mjs`):

```bash
node .sdd/core/installer/verify-hooks.mjs
```
