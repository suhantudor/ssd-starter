# `sdd-kit` Commands Reference

Complete reference of every user-facing `sdd-kit` CLI command, flag, example, and standalone script.

An offline copy ships inside every installed repository at **[.sdd/core/COMMANDS.md](../.sdd/core/COMMANDS.md)** right next to the scripts.

## Invocation

Run any CLI command using one of:

```bash
node .sdd/core/scripts/sdd.mjs <command> [args] [flags]
npm run sdd -- <command> [args] [flags]
yarn sdd <command> [args] [flags]
```

You can also inspect live usage and examples in your terminal:

```bash
node .sdd/core/scripts/sdd.mjs help
node .sdd/core/scripts/sdd.mjs help <command>
node .sdd/core/scripts/sdd.mjs commands --json
```

---

## 1. Installer & Core Maintenance

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `init` | `npx github:suhantudor/ssd-starter init [--dir <path>] [--lang <list>] [--adapter <name>] [--prefix <PREFIX>] [--groups <list>] [--foundation-code <CODE>] [--profile lite\|standard\|strict] [--plugins <list>] [--ide <list>] [--ci <provider>] [--mode advisory\|strict] [--allow-custom-lang] [--foundations <list\|all> \| --no-foundations] [--discover] [--no-pkg-script] [--interactive] [--force]` | Install `.sdd/core/`, scaffold `.sdd/project/` (incl. `plugins/` and 5 default foundation specs), register `.agent/plugins.json`, optionally generate IDE/CI configs, and add `"sdd"` script to `package.json`. |
| `upgrade-core` | `npx github:suhantudor/ssd-starter upgrade-core [--dir <path>]` | Replace `.sdd/core/` and refresh `.agent/plugins.json` without modifying `.sdd/project/`. |
| `upgrade` | `sdd upgrade [--dir <path>]` | Check `.sdd/project/config.json` `schemaVersion` and print the core upgrade command. |
| `doctor` | `sdd doctor [--json]` | Validate `config.json` and `budget.json` schemas, `constitution.md`, `plugins.json`, `hooks.json`, `mcp_config.json`, `schemas/`, workflows, plugins, `COMMANDS.md`, and spec drift. |

**Key flags (`init`)**:
- `--lang <list>` — comma-separated languages (`ts,js,go,python,rust,java,kotlin,csharp,ruby,php,swift,dart,elixir,cpp,terraform,sql`)
- `--allow-custom-lang` — allow custom language identifiers not in built-in presets
- `--adapter <name>` — test/BDD adapter (`playwright-bdd | vitest-cucumber | pytest-bdd | godog | cucumber-jvm | cucumber-rs | reqnroll | behat | junit | ctrf | multi | none`)
- `--profile <name>` — rigor profile (`lite | standard | strict`, default: `standard`)
- `--prefix <PREFIX>` — project ID prefix for Specs (e.g., `APP`, `GK`, `CC`)
- `--groups <list>` — optional spec-ID groups (e.g., `admin,customer,web` or `merchant:MRC,driver:DRV,web:WEB`)
- `--foundation-code <CODE>` — code for foundation specs when grouping is active (default: `FND`)
- `--plugins <list>` — comma-separated opt-in core plugins to enable on init (e.g., `sdd-security,sdd-docs`)
- `--ide <list>` — generate IDE configs (`antigravity,claude-code,cursor,codex,copilot,windsurf`)
- `--ci <provider>` — generate CI workflow (`github | gitlab | circleci | bitbucket | azure`)
- `--mode advisory|strict` — guard mode for protected paths (default: `advisory`)
- `--foundations <list|all>` — comma-separated foundation specs to scaffold (`environments,devops,database,backend,frontend,all`; default: all 5)
- `--no-foundations` — skip default foundation specs and disable foundation discovery
- `--discover` — run `sdd discover --scan` immediately after setup
- `-i, --interactive` — guided 3-question setup using detected defaults

**Examples**:

```bash
npx github:suhantudor/ssd-starter init --prefix APP --discover
npx github:suhantudor/ssd-starter upgrade-core
node .sdd/core/scripts/sdd.mjs upgrade
node .sdd/core/scripts/sdd.mjs doctor
```

---

## 2. Brownfield Discovery

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `discover --scan` | `sdd discover --scan [--json]` | Static two-pass scan (`$0` cost) of foundation files (`001`–`005`) plus routes, schemas (Drizzle/Prisma), services, repositories, integrations, auth libs, and error codes (`006+`) → `.sdd/.cache/discovery-plan.json`. |
| `discover --scaffold` | `sdd discover --scaffold [--force] [--json]` | Create `.sdd/project/specs/<ID>-<slug>/` (`state.json`, `spec.md`, `tasks.md`, `scenarios/`), update `budget.json`, and regenerate `context-map.md` (with `## Foundation Specs`). |
| `discover --enrich` | `sdd discover --enrich [--spec <ID>] [--json]` | Print per-spec source file briefs (including `ownedPaths`) for `sdd-architect` enrichment. |
| `discover --diff` | `sdd discover --diff [--json]` | Detect newly added uncovered routes, uncovered foundation files, and suggest owning domains. |

**Examples**:

```bash
node .sdd/core/scripts/sdd.mjs discover --scan
node .sdd/core/scripts/sdd.mjs discover --scaffold
node .sdd/core/scripts/sdd.mjs discover --enrich --spec APP-001
node .sdd/core/scripts/sdd.mjs discover --diff
```

---

## 3. Specs & Tasks

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `new` | `sdd new [<ID>] <slug> [--title "..."] [--budget <usd>] [--surfaces ...] [--template <name>] [--type feature\|bugfix\|hotfix\|refactor\|spike\|chore\|foundation] [--group <name>] [--domain <d>] [--owner <o>] [--tags a,b] [--workspace <w>] [--force]` | Create a spec (auto-assigns `<PREFIX>-001` or `<PREFIX>-<CODE>-001` with `--group` when ID is omitted) with `tasks.md` and requested scenario templates (supports `--template environments\|devops\|database\|backend\|frontend`, `environments`/`database` surfaces, and `.sdd/project/templates/` overrides). |
| `archive` | `sdd archive <ID-or-dir> [--unarchive]` | Move a completed spec between `.sdd/project/specs/` and `.sdd/project/archive/`. |
| `task list` | `sdd task list [--spec <ID>] [--json]` | List checklist tasks from `tasks.md`. |
| `task add` | `sdd task add [--type task\|bugfix\|feature\|hotfix\|refactor\|spike\|chore\|docs] [--tag <TAG>] <title>` | Append a numbered `T#` checkbox task with a classification to `tasks.md`. |
| `task start` | `sdd task start <T#> [--spec <ID>] [--conversation <id>]` | Mark `T#` active so token spend is attributed to `byTask[]`. |
| `task done` | `sdd task done [<T#>] [--spec <ID>]` | Check off `T#` in `tasks.md` and clear `activeTask`. |

Supported `--surfaces`: `api`, `ui`, `flows`, `webhooks`, `security`, `integrations`, `cli`, `a11y`, `seo`, `mobile`, `data`, `infra` (plus custom entries in `config.surfaces`).

**Examples**:

```bash
node .sdd/core/scripts/sdd.mjs new checkout --surfaces api,ui,flows
node .sdd/core/scripts/sdd.mjs new APP-001 checkout --title "Checkout" --budget 25 --surfaces api,ui
node .sdd/core/scripts/sdd.mjs task add --type task --tag API "Add checkout route"
node .sdd/core/scripts/sdd.mjs task start T1
node .sdd/core/scripts/sdd.mjs task done T1
```

---

## 4. Spec Lifecycle & Verification

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `change` | `sdd change <ID-or-dir> --title "<summary>" [--reason "..."] [--type task\|bugfix\|feature\|hotfix\|refactor\|spike\|chore\|docs]` | Reopen a `DONE` spec into `SPEC`, append a numbered, classified entry to `spec-changes.md`, preserve `previousApprovedHash`, and auto-bind the current session. |
| `approve` | `sdd approve [--spec <ID-or-dir>]` | Enforce Clarify Gate (zero `[NEEDS CLARIFICATION]` markers), set `approved: true`, and compute SHA-256 `approvedHash`. |
| `phase` | `sdd phase <SPEC\|SCENARIOS\|TESTS\|BUILD\|VERIFY\|DONE> [--spec <ID-or-dir>] [--run-checks] [--skip-verification]` | Transition lifecycle phase and write `verification.json` on `DONE`. |
| `status` | `sdd status [--spec <ID-or-dir>]` | Show active/specified spec status, phase, routing tier, drift, tasks, scenarios, and spend. |
| `audit` | `sdd audit [--spec <ID-or-dir>]` | Validate Clarify Gate, scope/`@spec` tags, negative contracts, task completion, drift, and execution coverage. |
| `verify` | `sdd verify [--spec <ID-or-dir> \| --all] [--run-checks] [--json]` | Write immutable `verification.json` evidence snapshot (git commit, drift, scenario counts, optional `verifyCommands`). |
| `pr-summary` | `sdd pr-summary [--spec <ID-or-dir>]` | Print a PR-ready Markdown summary. |

**Examples**:

```bash
node .sdd/core/scripts/sdd.mjs change APP-001 --title "Add refund flow" --reason "Support partial refunds"
node .sdd/core/scripts/sdd.mjs approve
node .sdd/core/scripts/sdd.mjs phase BUILD
node .sdd/core/scripts/sdd.mjs status
node .sdd/core/scripts/sdd.mjs audit
node .sdd/core/scripts/sdd.mjs verify --run-checks
node .sdd/core/scripts/sdd.mjs phase DONE --run-checks
node .sdd/core/scripts/sdd.mjs pr-summary
```

---

## 5. Understanding & Navigation

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `explain` | `sdd explain [ID \| /route \| file] [--json]` | Explain project overview, a specific spec, or reverse-lookup which spec owns a route or source file. |
| `tree` | `sdd tree [--budget] [--tasks] [--domain <d>] [--phase <p>] [--tag <t>] [--workspace <w>] [--include-archived] [--json]` | Print ASCII tree of Project → Specs → Tasks with optional spend, checklist items, and filters. |
| `search` | `sdd search <query> [--json]` | Search specs, `spec.md`, and `tasks.md` for a keyword, ID, or route. |
| `coverage` | `sdd coverage [--fail-under <pct>] [--include-spec-md] [--include-dev] [--json]` | Check discovered API/UI route coverage across `scenarios/*.feature`. |
| `dashboard` | `sdd dashboard [--out <path> \| --stdout]` | Generate `.sdd/project/dashboard.md` with specs, route coverage, ad-hoc spend, and efficiency insights. |
| `ui` | `sdd ui [--port <n>] [--host <address>]` | Start a local web dashboard (default `http://127.0.0.1:4400`) with specs, spec pages, daily spend, changes per day, budgets, dashboard name/logo settings, project lifecycle status (stored in `config.json` as `lifecycleStatus`), and spec development status (stored in each spec `state.json` as `devStatus`). |
| `context` | `sdd context [--out <path> \| --stdout]` | Generate `.sdd/project/context-map.md` mapping specs, routes, schemas, services, and repositories. |

**Examples**:

```bash
node .sdd/core/scripts/sdd.mjs explain
node .sdd/core/scripts/sdd.mjs explain APP-001
node .sdd/core/scripts/sdd.mjs explain /api/plans
node .sdd/core/scripts/sdd.mjs tree --budget --tasks
node .sdd/core/scripts/sdd.mjs search checkout
node .sdd/core/scripts/sdd.mjs coverage --fail-under 90
node .sdd/core/scripts/sdd.mjs dashboard
node .sdd/core/scripts/sdd.mjs context
```

### `sdd ui` dashboard

`sdd ui [--port <n>] [--host <address>] [--dir <path>]` starts a live local server (default `http://127.0.0.1:4400`). The UI uses zero runtime dependencies and a docs-style layout: a cream background, a white content card, a sidebar with the dashboard logo/name, group selector, spec search (`Cmd/Ctrl+K`), and collapsible groups, plus an "On this page" column on wide screens (1680px and more).

- **Overview**: KPI cards (budget spend, today/week/month spend, specs, ad-hoc spend), group cards, a GitHub-style "Changes per day" calendar with a selected-day detail panel, the daily spend chart, "Where the money went", the specs table, and recent changes. Click a group card or pick a group to filter. Group labels use one pattern: `Foundations (FND)`, `Admin (ADM)`, `Customer (CUS)`, `Web (WEB)`.
- **Spec page**: development status selector, SDD phase badge, KPI cards, and tabs for Specification, Tasks, Scenarios, Changes, Spend, and Verification. The SDD phase filter and Phase column are not shown on the overview; the phase badge stays on the spec detail page.
- **Project lifecycle**: edit it from the Overview header. Values: `planning`, `in-development` (Development), `in-testing` (Testing), `released`, `maintenance`, `archived`. Stored in `.sdd/project/config.json` as `lifecycleStatus`.
- **Spec development status**: edit it from the sidebar spec badges or the spec page. Values: `not-started`, `in-progress`, `in-review`, `blocked`, `done`. Stored in each spec's `state.json` as `devStatus`.
- **Dashboard settings**: the gear button opens a dialog for the dashboard name (saved as `projectName` in `config.json`) and logo (`config.json` `dashboard.logo`). The logo can be an emoji or short text, an image path inside the project (PNG, JPG, SVG, WebP, up to 2 MB, served from `/api/logo`), or an image URL.
- **HTTP API**: `POST /api/status` (`{ "projectLifecycle": "..." }` or `{ "specId": "...", "status": "..." }`), `POST /api/config` (`{ "name": "...", "logo": "..." }`), `GET /api/overview`, `GET /api/spec/<ref>`, and `GET /api/logo`.

```bash
node .sdd/core/scripts/sdd.mjs ui
node .sdd/core/scripts/sdd.mjs ui --port 4415 --dir /path/to/project
```

---

## 6. Budgets & Spend Tracking

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `budget` | `sdd budget [show] [--json]` | Display Global, Period, Limit, Ad-hoc, Default, and Spec budgets with progress bars. |
| `budget set` | `sdd budget set <global\|default\|adhoc\|SPEC-ID> <usd>` | Update `.sdd/project/budget.json` safely. |
| `budget report` | `sdd budget report [SPEC-ID\|adhoc] [--json]` | Show spend by phase, task, model, subagents, rework, cache hit %, and efficiency hints. |
| `budget record` | `sdd budget record --spec <ID\|adhoc> --model <name> --input <n> --output <n> [--cache-read <n>] [--cache-write <n>] [--reasoning <n>] [--cost <usd>] [--task <T#>] [--phase <PHASE>]` | Manually record external/CI agent spend into `expense-report.*`, `ledger.csv`, and rolling period spend. |
| `budget bypass` | `sdd budget bypass <SPEC-ID> <on\|off>` | Toggle `hardCapBypass` for a spec. |
| `budget reset-adhoc` | `sdd budget reset-adhoc` | Reset `.sdd/.cache/adhoc-expense.json`. |

**Examples**:

```bash
node .sdd/core/scripts/sdd.mjs budget
node .sdd/core/scripts/sdd.mjs budget set APP-001 50
node .sdd/core/scripts/sdd.mjs budget set default 25
node .sdd/core/scripts/sdd.mjs budget report APP-001
node .sdd/core/scripts/sdd.mjs budget bypass APP-001 on
node .sdd/core/scripts/sdd.mjs budget reset-adhoc
```

---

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

**Examples**:

```bash
node .sdd/core/scripts/sdd.mjs plugin list
node .sdd/core/scripts/sdd.mjs plugin enable sdd-security
node .sdd/core/scripts/sdd.mjs plugin create team-pack --with-hooks --with-mcp
node .sdd/core/scripts/sdd.mjs workflow list
node .sdd/core/scripts/sdd.mjs workflow show multi-angle-review --json
node .sdd/core/scripts/sdd.mjs workflow run multi-angle-review --spec APP-001 --dry-run --json
```

---

## 8. Help & Introspection

| Command | Syntax | Description |
| :--- | :--- | :--- |
| `help` | `sdd help [command]` | Show all available commands or detailed help and examples for one command. |
| `commands` | `sdd commands [--json]` | Output the full command catalog as text or JSON. |

**Examples**:

```bash
node .sdd/core/scripts/sdd.mjs help
node .sdd/core/scripts/sdd.mjs help budget
node .sdd/core/scripts/sdd.mjs commands --json
```

---

## 9. Standalone Scripts & MCP Server in `.sdd/core/`

| Script | Syntax | Purpose |
| :--- | :--- | :--- |
| `mcp/server.mjs` | `node .sdd/core/mcp/server.mjs` | Zero-dependency stdio MCP server v3 exposing 16 `sdd_*` tools, `.feature`/spec `sdd://` resources, and 3 prompts (configured in `.sdd/core/mcp_config.json`). |
| `ci-check.mjs` | `node .sdd/core/scripts/ci-check.mjs [--allow-active] [--workspace <name>] [--max-budget <usd>] [--require-verified] [--min-coverage <pct>]` | CI gate validating active state, drift, Clarify Gate, tags, profile rules, verification, coverage, and plugin `onCiCheck` hooks. |
| `expense-tracker.mjs` | `node .sdd/core/scripts/expense-tracker.mjs --transcript <file.jsonl> --spec <ID-or-path> [--task <T#>]` | Manual/offline transcript cost calculation for a spec (shim forwarding to `hooks/expense-tracker.mjs`). |

**Examples**:

```bash
node .sdd/core/scripts/ci-check.mjs --require-verified --min-coverage 100
node .sdd/core/scripts/expense-tracker.mjs --transcript transcript.jsonl --spec APP-001 --task T1
```

---

> **Note**: Per-conversation session binding (`.sdd/.cache/focus.json`) is managed automatically by the agent and hooks after confirming spec relevance in chat — it is not a user-facing CLI workflow.
