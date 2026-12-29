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
| `init` | `npx github:suhantudor/ssd-starter init [--dir <path>] [--lang <list>] [--adapter <name>] [--prefix <PREFIX>] [--groups <list>] [--foundation-code <CODE>] [--profile lite\|standard\|strict] [--plugins <list>] [--ide <list>] [--ci <provider>] [--mode advisory\|strict] [--allow-custom-lang] [--foundations <list\|all> \| --no-foundations] [--discover] [--no-pkg-script] [--interactive] [--force]` | Install `.sdd/core/`, scaffold `.sdd/project/` (incl. `plugins/` and 5 default foundation specs), register `.agent/plugins.json`, optionally generate IDE/CI configs, and add `"sdd"` script to `package.json`. |
| `upgrade-core` | `npx github:suhantudor/ssd-starter upgrade-core [--dir <path>]` | Replace `.sdd/core/` and refresh `.agent/plugins.json` without modifying `.sdd/project/`. |
| `upgrade` | `sdd upgrade [--dir <path>]` | Check `.sdd/project/config.json` `schemaVersion` and print core upgrade command. |
| `doctor` | `sdd doctor [--json]` | Validate `config.json`, `budget.json`, `constitution.md`, `plugins.json`, `hooks.json`, `mcp_config.json`, `schemas/`, workflows, plugins, and spec drift. |

## 2. Brownfield Discovery

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `discover --scan` | `sdd discover --scan [--json]` | Static two-pass scan (`$0` cost) of foundation files (`001`–`005`) plus routes, schemas (Drizzle/Prisma), services, repositories, integrations, auth libs, and error codes (`006+`) → `.sdd/.cache/discovery-plan.json`. |
| `discover --scaffold` | `sdd discover --scaffold [--force] [--json]` | Create `.sdd/project/specs/<ID>-<slug>/` (`state.json`, `spec.md`, `tasks.md`, `scenarios/`), update `budget.json`, and regenerate `context-map.md` (with `## Foundation Specs`). |
| `discover --enrich` | `sdd discover --enrich [--spec <ID>] [--json]` | Print per-spec source file briefs (including `ownedPaths`) for `sdd-architect` enrichment. |
| `discover --diff` | `sdd discover --diff [--json]` | Detect newly added uncovered routes, uncovered foundation files, and suggest owning domains. |

## 3. Specs & Tasks

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `new` | `sdd new [<ID>] <slug> [--title "..."] [--budget <usd>] [--surfaces ...] [--template <name>] [--type feature\|bugfix\|hotfix\|refactor\|spike\|chore\|foundation] [--group <name>] [--domain <d>] [--owner <o>] [--tags a,b] [--workspace <w>]` | Create a spec (auto-assigns `<PREFIX>-001` or `<PREFIX>-<CODE>-001` with `--group` when ID is omitted) with `tasks.md` and requested scenarios (supports `--template environments\|devops\|database\|backend\|frontend`, `environments`/`database` surfaces, and `.sdd/project/templates/` overrides). |
| `archive` | `sdd archive <ID-or-dir> [--unarchive]` | Move a completed spec between `.sdd/project/specs/` and `.sdd/project/archive/`. |
| `task list` | `sdd task list [--spec <ID>] [--json]` | List checklist tasks from `tasks.md`. |
| `task add` | `sdd task add [--type task\|bugfix\|feature\|hotfix\|refactor\|spike\|chore\|docs] [--tag <TAG>] <title>` | Append a numbered `T#` checkbox task with a classification to `tasks.md`. |
| `task start` | `sdd task start <T#> [--spec <ID>] [--conversation <id>]` | Mark `T#` active so token spend is attributed to `byTask[]`. |
| `task done` | `sdd task done [<T#>] [--spec <ID>]` | Check off `T#` in `tasks.md` and clear `activeTask`. |

## 4. Spec Lifecycle & Verification

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `change` | `sdd change <ID-or-dir> --title "<summary>" [--reason "..."] [--type task\|bugfix\|feature\|hotfix\|refactor\|spike\|chore\|docs]` | Reopen a `DONE` spec into `SPEC` and log a numbered, classified entry in `spec-changes.md`. |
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
| `tree` | `sdd tree [--budget] [--tasks] [--group <g>] [--flat] [--domain <d>] [--phase <p>] [--tag <t>] [--workspace <w>] [--include-archived] [--json]` | Print ASCII tree of Project → Foundations / Groups → Specs → Tasks with optional filtering and budget rollups. |
| `search` | `sdd search <query> [--json]` | Search specs, `spec.md`, and `tasks.md`. |
| `coverage` | `sdd coverage [--fail-under <pct>] [--include-spec-md] [--include-dev] [--json]` | Check API/UI route coverage across `scenarios/*.feature`. |
| `dashboard` | `sdd dashboard [--out <path> \| --stdout]` | Generate `.sdd/project/dashboard.md`. |
| `ui` | `sdd ui [--port <n>] [--host <address>]` | Start a local web dashboard (`http://127.0.0.1:4400`) with specs, spec pages, daily spend, changes per day, budgets, dashboard name/logo settings, project lifecycle status (stored in `config.json` as `lifecycleStatus`), and spec development status (stored in each spec `state.json` as `devStatus`). |
| `context` | `sdd context [--out <path> \| --stdout]` | Generate `.sdd/project/context-map.md`. |

**`sdd ui` notes**: the dashboard uses a docs-style layout with a sidebar (logo/name, group selector, search, collapsible groups) and an "On this page" column at 1680px+. Group labels use one pattern, e.g. `Web (WEB)`. The Overview has no Phase filter or Phase column; the SDD phase badge shows on the spec detail page. Edit project lifecycle from the Overview header (`config.json` `lifecycleStatus`) and spec development status from the sidebar or spec page (`state.json` `devStatus`). The gear button opens settings for the dashboard name (`config.json` `projectName`) and logo (`config.json` `dashboard.logo`: emoji/text, project image path, or URL).

## 6. Budgets & Spend Tracking

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `budget` | `sdd budget [show] [--json]` | Display Global, Ad-hoc, Default, and Spec budgets with progress bars. |
| `budget set` | `sdd budget set <global\|default\|adhoc\|SPEC-ID> <usd>` | Update `.sdd/project/budget.json` safely. |
| `budget report` | `sdd budget report [SPEC-ID\|adhoc] [--json]` | Show spend by phase, task, model, subagents, rework, cache hit %, and efficiency hints. |
| `budget record` | `sdd budget record --spec <ID\|adhoc> --model <name> --input <n> --output <n> [--cache-read <n>] [--cache-write <n>] [--reasoning <n>] [--cost <usd>] [--task <T#>] [--phase <PHASE>]` | Manually record external/CI agent spend into `expense-report.*`, `ledger.csv`, and rolling period spend. |
| `budget bypass` | `sdd budget bypass <SPEC-ID> <on\|off>` | Toggle `hardCapBypass` for a spec. |
| `budget reset-adhoc` | `sdd budget reset-adhoc` | Reset `.sdd/.cache/adhoc-expense.json`. |

## 7. Extensions & Orchestration

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `plugin list` | `sdd plugin list [--json]` | List bundled core plugins (`.sdd/core/plugins/`) and project plugins (`.sdd/project/plugins/`) with capabilities and enabled state. |
| `plugin create` | `sdd plugin create <name> [--description "..."] [--with-hooks] [--with-mcp] [--with-skill] [--with-agent] [--force]` | Scaffold a project-owned plugin under `.sdd/project/plugins/<name>/` and sync `.agent/plugins.json`. |
| `plugin enable` | `sdd plugin enable <name>` | Enable a core or project plugin in `config.json` and sync `.agent/plugins.json`. |
| `plugin disable` | `sdd plugin disable <name>` | Disable a core or project plugin in `config.json` and sync `.agent/plugins.json`. |
| `plugin sync` | `sdd plugin sync [--json]` | Rebuild managed entries in `.agent/plugins.json` while preserving unrelated user entries. |
| `workflow list` | `sdd workflow list [--json]` | List portable declarative workflows in `.sdd/core/workflows/` and `.sdd/project/workflows/` (project overrides core). |
| `workflow show` | `sdd workflow show <name> [--json]` | Show workflow runbook path, description, mode, and declarative steps. |
| `workflow create` | `sdd workflow create <name> [--mode sequential\|parallel] [--description "..."] [--force]` | Scaffold a project-owned workflow under `.sdd/project/workflows/<name>/`. |
| `workflow run` | `sdd workflow run <name> [--spec <ID>] [--input k=v] [--run-checks] [--dry-run] [--continue-on-error] [--json]` | Execute `command` steps (parallel groups, `when`, retries, timeouts), persist run state, and emit structured `agent`/`gate` steps. |
| `workflow status` | `sdd workflow status [<runId>] [--json]` | List recent workflow runs or inspect a persisted run state. |
| `workflow resume` | `sdd workflow resume <runId> [--step <id>] [--verdict PASS\|CHANGES_REQUESTED\|BLOCKED] [--output <text\|json>] [--json]` | Complete a paused step and continue executing remaining workflow steps. |
| `sync` | `sdd sync [--ide antigravity,claude-code,cursor,codex,copilot,windsurf] [--json]` | Generate IDE instruction blocks and MCP configs non-destructively. |
| `ci-init` | `sdd ci-init [--provider github\|gitlab\|circleci\|bitbucket\|azure] [--out <path>] [--git-hooks] [--force] [--json]` | Generate a stack-aware CI verification pipeline and optional git pre-push hook. |

## 8. Help & Introspection

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `help` | `sdd help [command]` | Show all commands or detailed help/examples for one command. |
| `commands` | `sdd commands [--json]` | Output the full command catalog as text or JSON. |

## 9. Standalone Scripts & MCP Server in `.sdd/core/`

| Script | Syntax | Purpose |
| :--- | :--- | :--- |
| `mcp/server.mjs` | `node .sdd/core/mcp/server.mjs` | Zero-dependency stdio MCP server exposing `sdd_*` tools and `sdd://` resources (configured in `.sdd/core/mcp_config.json`). |
| `ci-check.mjs` | `node .sdd/core/scripts/ci-check.mjs [--allow-active] [--max-budget <usd>] [--require-verified] [--min-coverage <pct>]` | CI gate validating active state, drift, Clarify Gate, tags, verification, and coverage. |
| `expense-tracker.mjs` | `node .sdd/core/scripts/expense-tracker.mjs --transcript <file.jsonl> --spec <ID-or-path> [--task <T#>]` | Manual/offline transcript cost calculation for a spec (shim forwarding to `hooks/expense-tracker.mjs`). |

> Note: Per-conversation session binding (`.sdd/.cache/focus.json`) is managed automatically by the agent and hooks after confirming spec relevance in chat — it is not a user-facing CLI workflow.
