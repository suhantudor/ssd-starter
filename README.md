# 🧭 `sdd-kit` (`ssd-starter`)

> A self-contained, project-agnostic, IDE-independent **Spec-Driven Development (SDD)** kit with zero runtime dependencies (Node.js 20+). 🚀

![SDD Dashboard UI](screenshot.png)

*Live `sdd ui` dashboard: overview, groups, budget cards, change calendar, and spec navigation.*

---

## ✨ Features

- 🗂️ **Flat Specs, Spec-ID Grouping, Rigor Profiles & Tasks**: Each folder under `.sdd/project/specs/<PREFIX>-001-<slug>/` (or `<PREFIX>-<CODE>-001-<slug>/` when grouped across areas like `ADM`/`CUS`/`WEB` + `FND`) is a domain spec split into atomic **Tasks** (`tasks.md`). No extra folder nesting. Includes automatic landing-page bypass, `lite` / `standard` / `strict` profiles, group/domain/tag filters, monorepo `workspaces`, and `sdd archive`.
- 🤖 **Agent-Managed Spec Binding**: New conversations start in **Free-Form** mode so unrelated questions never hit a spec budget cap or pollute spec spend. The agent decides whether a request relates to a project spec, asks you to confirm only when it does, and binds the session internally for hooks.
- 💰 **Centralized Budgets & Circuit Breakers**: Track and enforce spend across **Task → Spec → Global → Period (daily/weekly/monthly)** plus non-monetary circuit breakers (tokens, invocations, failed tools, wall clock). Includes cross-agent transcript adapters (Antigravity, Claude Code, Codex/OpenAI, OTel `gen_ai.*`), `sdd budget record`, and an isolated **Ad-hoc** bucket in `.sdd/project/budget.json`.
- 🔍 **Pluggable Discovery (16 Languages & Non-HTTP Surfaces)**: Detects monorepos and toolchains across 16 built-in languages (+ custom languages). Scans Next.js, Express, Go, FastAPI, Django, Spring, ASP.NET, Axum, Actix, Rails, Laravel, GraphQL, gRPC, and custom regex scanners.
- ✅ **Universal Verification & Glob Guards**: Multi-adapter test telemetry parsing (**Playwright JSON**, **Cucumber JSON**, **CTRF**, **JUnit XML**, **TAP**, **`go test -json`**), glob + `!` negation `protectedPaths`/`strictPaths` (plus optional shell-write guard), SHA-256 spec drift detection, Clarify Gate, and stack-aware CI generators (`github`, `gitlab`, `circleci`, `bitbucket`, `azure`).
- 🧩 **MCP Server v3, Multi-IDE Sync, Stateful Workflows & Plugins**: Built-in stdio MCP server (16 `sdd_*` tools, `.feature` + spec resources, 3 `prompts`), multi-IDE sync (`claude-code`, `cursor`, `codex`, `copilot`, `windsurf`), stateful declarative workflows (`--input`, `when`, parallel groups, `create`/`status`/`resume`), JSON Schemas (`schemas/*.schema.json`), and plugins with lifecycle hooks (`onApprove`, `onPhaseChange`, `onVerify`, `onCiCheck`).
- 🖥️ **Live SDD Dashboard**: Run `sdd ui` for a zero-dependency local web UI with a docs-style layout, project lifecycle status, spec development status, dashboard name/logo settings, per-task and per-change cost tracking, ad-hoc changes, and daily activity charts.
- 🌍 **Real-World Examples**: Explore **[examples/README.md](examples/README.md)** for two workspaces: `examples/pulsebill/` (SaaS billing portal) and `examples/invoicely/` (normal single-app monolith). For microservices, use one `.sdd/` workspace per service.

---

## 🌐 Languages

`sdd-kit` auto-detects your stack and ships presets for 16 languages (plus `--allow-custom-lang` / `config.customLanguages`).

| Language | Key | Language | Key |
| :--- | :--- | :--- | :--- |
| 🟦 TypeScript | `ts` | 🐍 Python | `python` |
| 🟨 JavaScript | `js` | 🦀 Rust | `rust` |
| 🐹 Go | `go` | ☕ Java / Kotlin | `java`, `kotlin` |
| 💠 C# | `csharp` | 💎 Ruby | `ruby` |
| 🐘 PHP | `php` | 🦅 Swift | `swift` |
| 🎯 Dart | `dart` | 💧 Elixir | `elixir` |
| ⚙️ C++ | `cpp` | 🏗️ Terraform | `terraform` |
| 🗄️ SQL | `sql` | 🧪 Custom | `customLanguages` |

Use `sdd init --lang ts,go` to pick languages, or let `sdd init` detect them from project files.

---

## 🚀 Quick Start

Install directly from Git inside any repository:

```bash
# Auto-detect languages, test runner, and ID prefix; adds "sdd" script to package.json
npx github:suhantudor/ssd-starter init

# Set an explicit ID prefix, enable core plugins, and run brownfield discovery
npx github:suhantudor/ssd-starter init --prefix APP --plugins sdd-security --discover

# Guided 3-question setup
npx github:suhantudor/ssd-starter init --interactive
```

Upgrade `.sdd/core/` later without touching `.sdd/project/`:

```bash
npx github:suhantudor/ssd-starter upgrade-core
```

---

## 🏗️ Architecture & Layers

```text
<your-repo>/
├── .agent/
│   └── plugins.json                    # Registers .sdd/core for this repository only
└── .sdd/
    ├── core/                           # LAYER 1: Replaceable Engine (upgraded cleanly)
    │   ├── COMMANDS.md                 # Full offline command catalog
    │   ├── plugin.json                 # Plugin manifest
    │   ├── hooks.json                  # SessionStart, Pre/PostToolUse, Pre/PostInvocation, Stop
    │   ├── mcp_config.json             # Built-in stdio MCP server registration
    │   ├── hooks/                      # Hook scripts + README
    │   ├── mcp/                        # Zero-dependency stdio MCP server (server.mjs)
    │   ├── workflows/                  # Portable declarative workflows (workflow.json + WORKFLOW.md)
    │   ├── plugins/                    # Opt-in core plugins (sdd-security, sdd-docs)
    │   ├── rules/AGENTS.md             # Lifecycle & focus rules injected into agent context
    │   ├── agents/                     # sdd-architect, sdd-qa, sdd-reviewer
    │   ├── skills/                     # sdd-workflow, sdd-discover, gherkin-bdd, expense-reporting
    │   ├── templates/                  # constitution.md, spec.md, tasks.md, spec-changes.md + {environments,devops,database,backend,frontend}/
    │   └── scripts/                    # sdd.mjs, ci-check.mjs, pricing.json, lib/, hook shims
    │
    ├── project/                        # LAYER 2: Project-Owned Specs & Knowledge (never overwritten)
    │   ├── config.json                 # idPrefix, languages, plugins, guard, routing, bdd, conventions
    │   ├── budget.json                 # Single source of truth for Global/Ad-hoc/Default/Spec budgets
    │   ├── constitution.md             # Project invariants & stack rules
    │   ├── context-map.md              # Generated map of specs, routes, schemas, services
    │   ├── dashboard.md                # Generated rollup of phase, drift, coverage, and spend
    │   ├── ledger.csv                  # Spend ledger (spec, adhoc)
    │   ├── plugins/                    # Project-owned plugins (survive upgrade-core)
    │   ├── specs/
    │   │   └── <PREFIX>-001-<slug>/
    │   │       ├── state.json          # Phase, approvedHash, activeTask, changeHistory
    │   │       ├── spec.md             # Technical contract (epic / feature / flow)
    │   │       ├── tasks.md            # Atomic T1..Tn checklist (per-task spend)
    │   │       ├── spec-changes.md     # Post-DONE change log (changeHistory)
    │   │       ├── scenarios/*.feature # Executable Gherkin scenarios
    │   │       ├── verification.json   # Immutable release evidence snapshot
    │   │       └── expense-report.*    # Spend breakdown (byPhase, byTask, byChange, byModel, subagents)
    │   └── bdd/                        # Adapter wiring & reusable step definitions
    │
    └── .cache/                         # LAYER 3: Gitignored Runtime State
        ├── focus.json                  # Per-conversation focus bindings (unbound/adhoc/spec)
        ├── adhoc-expense.json          # Isolated Free-Form spend tracker
        ├── discovery-plan.json         # Latest `sdd discover --scan` plan
        ├── bdd/                        # Generated BDD test output
        └── last-results.json           # Test telemetry consumed by audit/verify/expense-tracker
```

| Layer | Responsibility | Key Files |
| :--- | :--- | :--- |
| **1. Core Engine** | Reusable CLI, hooks, templates, rules, skills, and offline command catalog. Safe to replace on `upgrade-core`. | `.sdd/core/`, `.sdd/core/COMMANDS.md`, `bin/sdd.mjs` |
| **2. Specs & Knowledge** | Project-owned source of truth: Constitution → Specs (`tasks.md`, `scenarios/`), budgets, and reports. | `.sdd/project/specs/`, `budget.json`, `ledger.csv` |
| **3. Runtime Hooks & Focus** | Intercepts agent tool calls & invocations per `conversationId` to isolate Free-Form chats from spec budgets, log protected edits, and detect spec drift. | `.sdd/core/hooks/*.mjs`, `.sdd/.cache/focus.json`, `.sdd/.cache/edit-audit.jsonl` |
| **4. MCP, Workflows, Plugins & CI** | Stdio MCP server (`sdd_*` tools + `sdd://` resources), portable declarative workflows (`sdd workflow run`), core/project plugin extensions, subagents, skills, and automated PR verification. | `mcp/server.mjs`, `workflows/`, `plugins/`, `sdd-architect`, `sdd-qa`, `sdd-reviewer`, `ci-check.mjs` |

---

## 🆓 Free-Form Mode & Budgets

Per-conversation session binding (`.sdd/.cache/focus.json`) is managed automatically by the agent and hooks after confirming spec relevance in chat — there is no manual CLI workflow.

| Mode | How Entered | Spec Budget Enforced? | Phase Guard | Spend Bucket |
| :--- | :--- | :--- | :--- | :--- |
| **Unbound (default)** | Every new chat | No — agent evaluates spec relevance quietly | Advisory hint (or deny in `strict` mode) | `ADHOC` |
| **Ad-hoc (Free-Form)** | Agent keeps/marks unrelated chat ad-hoc | No (optional `adhoc.warnAtUsd` notice) | Allows protected paths | `ADHOC` |
| **Spec Binding** | Agent binds internally after user confirms (or via `sdd new` / `sdd change` / `sdd task start`) | Yes — Spec (+ optional Global) | Checks approval & drift for **that spec only** | Spec `expense-report.*` (`byTask[]`, `byChange[]`) |

```text
Task (byTask[] inside spec report via `sdd task start T1`)
  └── Spec (.sdd/project/specs/<ID>-<slug>/expense-report.json)
        └── Global (all Specs + Ad-hoc)

Ad-hoc / Free-Form (.sdd/.cache/adhoc-expense.json) ── isolated row in ledger.csv
```

---

## 🖥️ Dashboard (`sdd ui`)

```bash
node .sdd/core/scripts/sdd.mjs ui
# or after init
npm run sdd:ui
```

- 📊 **Overview**: KPI cards, group cards, changes-per-day calendar, spend charts, specs table, recent changes, and ad-hoc changes.
- 📄 **Spec page**: development status, SDD phase badge, tasks with tokens/cost, spec changes with cost, scenarios, spend, verification.
- ⚙️ **Settings**: configure the dashboard name and logo; changes write to `.sdd/project/config.json`.
- 🏷️ **Statuses**: project lifecycle (`Planning`, `Development`, `Testing`, `Released`, `Maintenance`, `Archived`) and spec development status (`Not started`, `In progress`, `In review`, `Blocked`, `Done`).

---

## 📚 Command Reference

Full syntax, flags, and examples are in **[docs/commands.md](docs/commands.md)** (and offline inside every repo at **[.sdd/core/COMMANDS.md](.sdd/core/COMMANDS.md)**). You can also use live CLI help:

```bash
node .sdd/core/scripts/sdd.mjs help
node .sdd/core/scripts/sdd.mjs help budget
node .sdd/core/scripts/sdd.mjs commands --json
```

| Category | Commands |
| :--- | :--- |
| 🛠️ **Installer & Maintenance** | `npx github:suhantudor/ssd-starter init`, `upgrade-core`, `sdd upgrade`, `sdd doctor` |
| 🔎 **Brownfield Discovery** | `sdd discover --scan \| --scaffold \| --enrich \| --diff` |
| 📝 **Specs & Tasks** | `sdd new [<ID>] <slug>`, `sdd task list \| add \| start \| done` |
| 🔁 **Lifecycle & Verification** | `sdd change`, `sdd approve`, `sdd phase`, `sdd status`, `sdd audit`, `sdd verify`, `sdd pr-summary` |
| 🧭 **Understanding & Reports** | `sdd explain [ID \| /route \| file]`, `sdd tree [--budget] [--tasks]`, `sdd search`, `sdd coverage`, `sdd dashboard`, `sdd ui`, `sdd context` |
| 💵 **Budgets** | `sdd budget [show]`, `sdd budget set`, `sdd budget report`, `sdd budget bypass`, `sdd budget reset-adhoc` |
| 🧱 **Extensions & Orchestration** | `sdd plugin list \| create \| enable \| disable \| sync`, `sdd workflow list \| show \| run` |
| 🆘 **Help & CI** | `sdd help [command]`, `sdd commands [--json]`, `node .sdd/core/scripts/ci-check.mjs` |

---

## 📖 Documentation Index

| Document | Covers |
| :--- | :--- |
| 📘 **[docs/commands.md](docs/commands.md)** | Full CLI commands reference with flags and examples |
| 📗 **[.sdd/core/COMMANDS.md](.sdd/core/COMMANDS.md)** | Offline copy of the command reference shipped inside every repo |
| [docs/installation-and-setup.md](docs/installation-and-setup.md) | Git `npx` install, `init.mjs` flags, upgrading, and language presets |
| [docs/configuration.md](docs/configuration.md) | Full `config.json` and `budget.json` reference |
| [docs/lifecycle-cli.md](docs/lifecycle-cli.md) | Lifecycle CLI command guide |
| [docs/bdd-adapters.md](docs/bdd-adapters.md) | Wiring `playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, and `godog` |
| [docs/expense-and-guardrails.md](docs/expense-and-guardrails.md) | Agent-managed session binding, hooks, Free-Form isolation, budgets, and `ledger.csv` |
| [docs/ci-and-agents.md](docs/ci-and-agents.md) | `ci-check.mjs`, subagents, skills, and self-tests |
| 📙 **[examples/README.md](examples/README.md)** | PulseBill (`BILL`) walkthrough + Invoicely (`INV`) normal-app example |
| [.sdd/project/README.md](.sdd/project/README.md) | Root `.sdd/project/` workspace guide (links to `examples/pulsebill/`) |

---

## 🧪 Self-Test

```bash
npm test
# or
node .sdd/core/installer/verify-hooks.mjs
```
