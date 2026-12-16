# Lifecycle CLI (`sdd.mjs`)

All spec lifecycle operations run through `.sdd/core/scripts/sdd.mjs` (or via `npm run sdd -- <command>` in `sdd-starter`). Every command accepts `--dir <path>` (defaults to current working directory).

## End-to-End 5-Phase Workflow

```bash
# 0. Refresh brownfield context map & review .sdd/project/constitution.md
node .sdd/core/scripts/sdd.mjs context

# 1. Create a new active spec (scaffolds spec.md, tasks.md, and requested .feature surfaces)
node .sdd/core/scripts/sdd.mjs new FEAT-001 user-auth --title "User Authentication" --surfaces api,ui,security

# 2. Author scenarios in SCENARIOS, resolve all [NEEDS CLARIFICATION] markers, and approve
node .sdd/core/scripts/sdd.mjs phase SCENARIOS
node .sdd/core/scripts/sdd.mjs approve

# 3. Execute TESTS -> BUILD -> VERIFY -> audit -> DONE
node .sdd/core/scripts/sdd.mjs phase TESTS
node .sdd/core/scripts/sdd.mjs phase BUILD
node .sdd/core/scripts/sdd.mjs phase VERIFY
node .sdd/core/scripts/sdd.mjs audit
node .sdd/core/scripts/sdd.mjs phase DONE --run-checks

# 4. Generate repo-wide dashboard & PR summary
node .sdd/core/scripts/sdd.mjs dashboard
node .sdd/core/scripts/sdd.mjs pr-summary --spec FEAT-001
```

To reopen a `DONE` spec for follow-up changes:

```bash
node .sdd/core/scripts/sdd.mjs change FEAT-001 --title "Add passwordless login" --reason "Product requirement"
```

---

## Command Reference

### `new`
Scaffolds `.sdd/project/specs/<ID>-<slug>/` and sets it as the sole `"active": true` spec (deactivating any prior active spec).

```bash
node .sdd/core/scripts/sdd.mjs new <ID> <slug> [options]
```

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--title "<text>"` | Slug with hyphens replaced by spaces | Title substituted into `spec.md`, `tasks.md`, and `.feature` templates. |
| `--budget <usd>` | `config.budget.defaultUsd` (`5.0`) | Per-spec spend limit in USD stored in `state.json`. |
| `--surfaces <list>` | `"api"` | Comma-separated feature templates to scaffold: `api`, `ui`, `flows`, `webhooks`, `security`. |
| `--force` | `false` | Overwrite an existing `<ID>-<slug>` spec directory. |

### `change`
Reopens an existing spec (typically `DONE`) back to `SPEC` with `active: true` and `approved: false`, appends a numbered entry in `changes.md`, and records `changeHistory` with `previousApprovedHash` in `state.json`.

```bash
node .sdd/core/scripts/sdd.mjs change <ID-or-specDir> [--title "<summary>"] [--reason "<why>"]
```

### `approve`
Runs the **Clarify Gate** and records approval:
1. Scans `spec.md` and `scenarios/*.feature` (skipping fenced code blocks and inline code spans) for `[NEEDS CLARIFICATION...]` markers. Exits non-zero if any remain.
2. Computes SHA-256 `approvedHash` across `spec.md` and sorted `scenarios/*.feature` files.
3. Sets `approved: true`, `approvedAt`, and `approvedHash` in `state.json`.

```bash
node .sdd/core/scripts/sdd.mjs approve [--spec <ID-or-dir>]
```

### `phase`
Transitions the spec to `SPEC`, `SCENARIOS`, `TESTS`, `BUILD`, `VERIFY`, or `DONE` and appends `{ phase, at }` to `phaseHistory`.

```bash
node .sdd/core/scripts/sdd.mjs phase <PHASE> [--spec <ID-or-dir>] [--run-checks] [--skip-verification]
```

On `DONE`:
- Sets `active: false` in `state.json`.
- Updates `expense-report.json` `status` to `"DONE"` and upserts `.sdd/project/ledger.csv` (if `expense-report.json` exists).
- Writes `verification.json` automatically unless `--skip-verification` is passed. Pass `--run-checks` to execute `conventions.verifyCommands` as part of the snapshot.

### `status`
Prints a live summary of the active spec (or `--spec <ID-or-dir>`): phase + `routing` tier, approval/drift status, scenario pass/fail/skip counts, spend/budget, rework, subagents, `tasks.md` progress, unresolved clarifications, and `verification.json` verdict.

```bash
node .sdd/core/scripts/sdd.mjs status [--spec <ID-or-dir>]
```

### `audit`
Validates spec hygiene before `DONE`:
- **Errors** (non-zero exit): spec drift (`approvedHash` mismatch), unresolved `[NEEDS CLARIFICATION]` markers, zero scenarios, missing project scope tag (`bdd.scopes`), missing `@spec:<ID>` tag.
- **Warnings**: `@happy-path` defined without negative contract tags (`@validation`, `@auth`, `@not-found`, `@conflict`, `@security`), unchecked tasks in `tasks.md` during `VERIFY`/`DONE`, or fewer executed scenarios in `last-results.json` than defined.

```bash
node .sdd/core/scripts/sdd.mjs audit [--spec <ID-or-dir>]
```

### `verify`
Builds and writes `verification.json` (git commit/branch/dirty state, drift state, scenario pass/fail/skip counts, negative tags, expense summary, and `verifyCommands` results).

```bash
node .sdd/core/scripts/sdd.mjs verify [--spec <ID-or-dir> | --all] [--run-checks] [--json]
```

Verdict rules:
- `"failed"`: spec drift detected, any scenario failed, or any `verifyCommands` item failed.
- `"verified"`: zero drift, `approved === true`, test results present with `passed > 0` and `failed === 0`, and no failed `verifyCommands`.
- `"unverified"`: otherwise (e.g., no test run results yet or unapproved).

### `coverage`
Discovers API routes and UI pages and matches them against quoted paths in `scenarios/*.feature` (expanding `Scenario Outline` `Examples:` tables).

```bash
node .sdd/core/scripts/sdd.mjs coverage [--fail-under <pct>] [--include-spec-md] [--include-dev] [--json]
```

| Flag | Description |
| :--- | :--- |
| `--fail-under <pct>` | Exits with code 1 if overall route coverage is below `<pct>`. |
| `--include-spec-md` | Also counts backtick-quoted `/...` paths in `spec.md` as covered. |
| `--include-dev` | Includes Next.js `(dev)` route groups (skipped by default). |
| `--json` | Emits machine-readable JSON summary (`total`, `covered`, `coveragePct`, `api`, `pages`, `routes`, `uncoveredRoutes`). |

Route discovery modes:
- **Next.js App Router** (`src/app` or `app`): discovers `route.{ts,tsx,js,jsx,mjs}` (`api`) and `page.{ts,tsx,js,jsx,mjs}` (`page`), stripping route groups `(...)` and parallel slots `@...`.
- **Generic** (Express, Fastify, Go `net/http`/`gin`/`chi`, FastAPI): scans `coverage.roots` (or `guard.protectedPaths`), filtered by file extensions matching `config.languages`.

### `dashboard`
Generates `.sdd/project/dashboard.md` summarizing all specs, approval/drift status, scenario pass counts, verification verdicts, route coverage, spend/rework totals, and efficiency hints.

```bash
node .sdd/core/scripts/sdd.mjs dashboard [--out <path> | --stdout]
```

### `context`
Generates `.sdd/project/context-map.md` mapping discovered API/UI routes to owning specs alongside inventories of `src/db/schemas`, `src/services`, `src/repositories`, `src/integrations`, and `.sdd/project/unit/`.

```bash
node .sdd/core/scripts/sdd.mjs context [--out <path> | --stdout]
```

### `pr-summary`
Outputs a compact Markdown table ready to paste into a pull request description, including phase breakdown and verification verdict.

```bash
node .sdd/core/scripts/sdd.mjs pr-summary [--spec <ID-or-dir>]
```

### `upgrade`
Checks `.sdd/project/config.json` `schemaVersion` against `CURRENT_CONFIG_SCHEMA_VERSION` and prints `.sdd/core/` upgrade instructions.

```bash
node .sdd/core/scripts/sdd.mjs upgrade [--dir <path>]
```

---

## Bundled Examples

Inspect the three working example specs and generated artifacts inside `.sdd/project/`:
- [`.sdd/project/README.md`](../.sdd/project/README.md) — Walkthrough of `SDD-001` (`DONE`, `verified`), `SDD-002` (`DONE`, `verified`, with rework `Efficiency Insights`), and `SDD-003` (`SCENARIOS` draft awaiting approval)
- [`.sdd/project/dashboard.md`](../.sdd/project/dashboard.md)
- [`.sdd/project/ledger.csv`](../.sdd/project/ledger.csv)
