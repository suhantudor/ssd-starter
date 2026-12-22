# `sdd-kit` Core Commands Reference

This file ships inside `.sdd/core/COMMANDS.md` so every repository with `sdd-kit` installed has the complete offline command catalog right next to the scripts.

Invoke CLI commands with any of:

```bash
node .sdd/core/scripts/sdd.mjs <command> [args] [flags]
npm run sdd -- <command> [args] [flags]
yarn sdd <command> [args] [flags]
```

Run `sdd help` or `sdd help <command>` directly in the terminal for live usage and examples.

---

## 1. Installer & Core Maintenance

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `init` | `npx github:suhantudor/ssd-starter init [--dir <path>] [--lang <list>] [--adapter <name>] [--prefix <PREFIX>] [--mode advisory\|strict] [--discover] [--no-pkg-script] [--interactive] [--force]` | Install `.sdd/core/`, scaffold `.sdd/project/`, register `.agent/plugins.json`, and add `"sdd"` script to `package.json`. |
| `upgrade-core` | `npx github:suhantudor/ssd-starter upgrade-core [--dir <path>]` | Replace `.sdd/core/` and refresh `.agent/plugins.json` without modifying `.sdd/project/`. |
| `upgrade` | `sdd upgrade [--dir <path>]` | Check `.sdd/project/config.json` `schemaVersion` and print core upgrade command. |
| `doctor` | `sdd doctor [--json]` | Validate `config.json`, `budget.json`, `constitution.md`, `plugins.json`, `hooks.json`, and spec drift. |

## 2. Brownfield Discovery

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `discover --scan` | `sdd discover --scan [--json]` | Static scan (`$0` cost) of routes, schemas (Drizzle/Prisma), services, repositories, integrations, auth libs, and error codes → `.sdd/.cache/discovery-plan.json`. |
| `discover --scaffold` | `sdd discover --scaffold [--force] [--json]` | Create `.sdd/project/specs/<ID>-<slug>/` (`state.json`, `spec.md`, `tasks.md`, `scenarios/`), update `budget.json`, and regenerate `context-map.md`. |
| `discover --enrich` | `sdd discover --enrich [--spec <ID>] [--json]` | Print per-spec source file briefs for `sdd-architect` enrichment. |
| `discover --diff` | `sdd discover --diff [--json]` | Detect newly added uncovered routes and suggest owning domains. |

## 3. Specs & Tasks

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `new` | `sdd new [<ID>] <slug> [--title "..."] [--budget <usd>] [--surfaces api,ui,...]` | Create a spec (auto-assigns `<PREFIX>-001` when ID is omitted) with `tasks.md` and requested scenarios. |
| `task list` | `sdd task list [--spec <ID>] [--json]` | List checklist tasks from `tasks.md`. |
| `task add` | `sdd task add [--tag <TAG>] <title>` | Append a numbered `T#` checkbox task to `tasks.md`. |
| `task start` | `sdd task start <T#> [--spec <ID>] [--conversation <id>]` | Mark `T#` active so token spend is attributed to `byTask[]`. |
| `task done` | `sdd task done [<T#>] [--spec <ID>]` | Check off `T#` in `tasks.md` and clear `activeTask`. |

## 4. Spec Lifecycle & Verification

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `change` | `sdd change <ID-or-dir> --title "<summary>" [--reason "..."]` | Reopen a `DONE` spec into `SPEC` and log a numbered entry in `changes.md`. |
| `approve` | `sdd approve [--spec <ID-or-dir>]` | Enforce Clarify Gate (zero `[NEEDS CLARIFICATION]`), set `approved: true`, and compute SHA-256 `approvedHash`. |
| `phase` | `sdd phase <SPEC\|SCENARIOS\|TESTS\|BUILD\|VERIFY\|DONE> [--spec <ID>] [--run-checks] [--skip-verification]` | Transition phase and write `verification.json` on `DONE`. |
| `status` | `sdd status [--spec <ID-or-dir>]` | Show focused spec status, phase, routing tier, drift, tasks, scenarios, and spend. |
| `audit` | `sdd audit [--spec <ID-or-dir>]` | Validate Clarify Gate, tags, negative contracts, task completion, drift, and execution coverage. |
| `verify` | `sdd verify [--spec <ID-or-dir> \| --all] [--run-checks] [--json]` | Write frozen `verification.json` evidence snapshot. |
| `pr-summary` | `sdd pr-summary [--spec <ID-or-dir>]` | Print PR-ready Markdown summary. |

## 5. Understanding & Navigation

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `explain` | `sdd explain [ID \| /route \| file] [--json]` | Explain project overview, a spec, or reverse-lookup route/file ownership and guard status. |
| `tree` | `sdd tree [--budget] [--tasks] [--json]` | Print ASCII tree of Project → Specs → Tasks. |
| `search` | `sdd search <query> [--json]` | Search specs, `spec.md`, and `tasks.md`. |
| `coverage` | `sdd coverage [--fail-under <pct>] [--include-spec-md] [--include-dev] [--json]` | Check API/UI route coverage across `scenarios/*.feature`. |
| `dashboard` | `sdd dashboard [--out <path> \| --stdout]` | Generate `.sdd/project/dashboard.md`. |
| `context` | `sdd context [--out <path> \| --stdout]` | Generate `.sdd/project/context-map.md`. |

## 6. Budgets & Spend Tracking

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `budget` | `sdd budget [show] [--json]` | Display Global, Ad-hoc, Default, and Spec budgets with progress bars. |
| `budget set` | `sdd budget set <global\|default\|adhoc\|SPEC-ID> <usd>` | Update `.sdd/project/budget.json` safely. |
| `budget report` | `sdd budget report [SPEC-ID\|adhoc] [--json]` | Show spend by phase, task, model, subagents, rework, cache hit %, and efficiency hints. |
| `budget bypass` | `sdd budget bypass <SPEC-ID> <on\|off>` | Toggle `hardCapBypass` for a spec. |
| `budget reset-adhoc` | `sdd budget reset-adhoc` | Reset `.sdd/.cache/adhoc-expense.json`. |

## 7. Help & Introspection

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `help` | `sdd help [command]` | Show all commands or detailed help/examples for one command. |
| `commands` | `sdd commands [--json]` | Output the full command catalog as text or JSON. |

## 8. Standalone Scripts in `.sdd/core/scripts/`

| Script | Syntax | Purpose |
| :--- | :--- | :--- |
| `ci-check.mjs` | `node .sdd/core/scripts/ci-check.mjs [--allow-active] [--max-budget <usd>] [--require-verified] [--min-coverage <pct>]` | CI gate validating active state, drift, Clarify Gate, tags, verification, and coverage. |
| `expense-tracker.mjs` | `node .sdd/core/scripts/expense-tracker.mjs --transcript <file.jsonl> --spec <ID-or-path> [--task <T#>]` | Manual/offline transcript cost calculation for a spec. |

> Note: Per-conversation session binding (`.sdd/.cache/focus.json`) is managed automatically by the agent and hooks after confirming spec relevance in chat — it is not a user-facing CLI workflow.
