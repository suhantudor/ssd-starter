# Installation & Setup

`sdd-kit` installs cleanly inside each target repository under `.sdd/`, with zero global or home-directory (`~/`) installation and zero third-party npm dependencies.

## Prerequisites

- **Node.js 20+** (uses built-in Node ESM APIs only)
- A local clone of `sdd-starter`:

```bash
git clone <your-sdd-starter-repo-url> sdd-starter
```

## Architecture & Directory Layout

`.agent/plugins.json` loads `.sdd/core/` as a repo-scoped Antigravity plugin, while `.sdd/project/` holds your team's configuration, specs, tests, and cost reports.

```mermaid
flowchart LR
    OptIn["repo/.agent/plugins.json<br/>(5-line opt-in pointing to .sdd/core)"]
    Core["repo/.sdd/core/<br/>(Core Engine: plugin, hooks, CLI, presets, templates, pricing)"]
    Project["repo/.sdd/project/<br/>(Project Files: config.json, constitution.md, specs/, bdd/, ledger.csv)"]
    Cache["repo/.sdd/.cache/<br/>(Gitignored generated BDD tests & last-results.json)"]

    OptIn -- "loads plugin only in this repo" --> Core
    Core -- "reads config & writes specs/reports" --> Project
    Core -- "reads test telemetry" --> Cache
```

```text
your-project/                           # Self-contained opted-in repository
├── .agent/plugins.json                 # Registers .sdd (include_only: ["core"])
└── .sdd/
    ├── .gitignore                      # Ignores .cache/
    ├── .cache/                         # Gitignored generated tests & last-results.json
    ├── core/                           # Replaceable sdd-kit engine (upgraded via --upgrade-core)
    │   ├── plugin.json                 # Antigravity plugin manifest (v1.3.0)
    │   ├── hooks.json                  # PreToolUse, PreInvocation, PostInvocation, Stop
    │   ├── rules/AGENTS.md             # Project-agnostic SDD rules
    │   ├── agents/                     # sdd-architect.md, sdd-qa.md, sdd-reviewer.md
    │   ├── skills/                     # sdd-workflow, gherkin-bdd, expense-reporting
    │   ├── templates/                  # constitution.md, spec.md, tasks.md, changes.md, feature templates (api/ui/flows/webhooks/security)
    │   └── scripts/
    │       ├── sdd.mjs                 # Lifecycle CLI
    │       ├── ci-check.mjs            # CI gate script
    │       ├── phase-guard.mjs         # PreToolUse spec & drift guard
    │       ├── budget-gate.mjs         # PreInvocation debounced warnings & budget hard cap
    │       ├── expense-tracker.mjs     # PostInvocation & Stop telemetry + subagent/rework tracker
    │       ├── pricing.json            # Default USD per-1M-token model rates
    │       └── lib/
    │           ├── presets.mjs         # Language presets, marker detection, and polyglot merging
    │           └── sdd-utils.mjs       # Shared SDD utilities & config defaults
    └── project/                        # Project-owned files (untouched on --upgrade-core)
        ├── constitution.md             # Phase 0 immutable stack, auth, testing, and quality guardrails
        ├── config.json                 # Project rules, languages, guard mode, routing, BDD & conventions
        ├── context-map.md              # Auto-generated brownfield map (routes -> specs, schemas, services)
        ├── dashboard.md                # Auto-generated repo rollup of specs, coverage & spend
        ├── ledger.csv                  # Repo-wide cost ledger across specs
        ├── bdd/                        # Chosen BDD adapter & step definitions
        ├── unit/                       # Optional fast SDD unit tests (kept outside protected source dirs)
        └── specs/<ID>-<slug>/
            ├── state.json              # Phase, phaseHistory, changeHistory, approval hash, budget overrides
            ├── spec.md                 # Technical specification (+ Clarify Gate markers)
            ├── tasks.md                # Atomic slice checklist
            ├── changes.md              # Post-DONE delta & scope evolution log
            ├── scenarios/*.feature     # Executable Gherkin scenarios (api, ui, flows, webhooks, security)
            ├── verification.json       # Immutable release evidence snapshot (written on DONE / verify)
            ├── expense-report.json     # Machine-readable cost & telemetry report
            └── expense-report.md       # PR-ready Markdown expense report
```

## Setup Examples

### 1. Zero-Config Auto-Detection
Detects languages and BDD runners from root marker files (`tsconfig.json`, `package.json`, `go.mod`, `pyproject.toml`, `Cargo.toml`, `pom.xml`, `*.csproj`, `Gemfile`, `playwright.config.*`, `vitest.config.*`):

```bash
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project
```

### 2. Guided 3-Question Interactive Setup (`-i` / `--interactive`)
Prompts only for **Languages**, **BDD adapter**, and **Guard mode** with detected defaults pre-filled:

```bash
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project --interactive
```

```text
Languages (ts,js,go,python,rust,java,csharp,ruby) [ts]: ts,go
BDD adapter (playwright-bdd|vitest-cucumber|pytest-bdd|godog|none) [vitest-cucumber]: playwright-bdd
Guard mode (advisory|strict) [advisory]: strict
```

### 3. Single-Language Setup (`--lang`)
```bash
# TypeScript (vitest-cucumber, src/, npx tsc --noEmit)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/app --lang ts

# TypeScript + Playwright E2E/BDD
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/web-app --lang ts --adapter playwright-bdd

# JavaScript
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/node-app --lang js

# Go (godog, cmd/ + internal/ + pkg/, go vet/test)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/go-api --lang go

# Python (pytest-bdd, src/ + app/, pytest)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/py-svc --lang python

# Rust (src/, cargo test)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/rust-cli --lang rust

# Java (src/)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/java-svc --lang java

# C# / .NET (src/, dotnet test)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/dotnet-api --lang csharp

# Ruby (app/ + lib/)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/rails-app --lang ruby
```

### 4. Polyglot / Multi-Language Setup
Pass comma-separated languages to `--lang` (or let `init.mjs` detect multiple markers):

```bash
# TypeScript + Go monorepo
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/monorepo --lang ts,go

# TypeScript UI (Playwright BDD) + Python backend
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/monorepo --lang ts,python --adapter playwright-bdd
```

### 5. Strict Guardrails, Custom Protected Paths, & Project Name
```bash
node /path/to/sdd-starter/.sdd/core/installer/init.mjs \
  --dir /path/to/your-project \
  --lang ts \
  --adapter playwright-bdd \
  --mode strict \
  --protected src/,drizzle/ \
  --project-name my-api
```

### 6. Upgrading Core or Resetting Starter Files
```bash
# Refresh .sdd/core/ and .agent/plugins.json ONLY (leaves .sdd/project/ untouched)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project --upgrade-core

# Overwrite existing .sdd/core/ and .sdd/project/ starter files (config.json, constitution.md, bdd/, ledger.csv, .gitignore)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project --lang ts --force
```

## Installer Options Reference

Source: [`.sdd/core/installer/init.mjs`](../.sdd/core/installer/init.mjs)

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--dir <path>` | CWD | Target repository path. |
| `--lang <list>`, `--languages <list>` | Auto-detected | Comma-separated language keys or aliases (`ts`, `js`, `go`, `python`, `rust`, `java`, `csharp`, `ruby`). |
| `--adapter <name>` | Auto-detected or preset default | BDD runner: `playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`, or `none`. |
| `--mode <advisory\|strict>` | `advisory` | `advisory` logs a one-time warning on unapproved/drifted edits; `strict` hard-blocks edits to `protectedPaths`. |
| `--protected <paths>` | From `--lang` presets (`src/` fallback) | Comma-separated path prefixes guarded before approval or on spec drift. |
| `--project-name <name>` | Target folder basename | Sets `projectName` in `config.json` and substitutes `<Project Name>` in `constitution.md`. |
| `-i`, `--interactive` | `false` | Runs the 3-question interactive prompt pre-filled with detected defaults. |
| `--force` | `false` | Overwrites existing `.sdd/core/` and `.sdd/project/` starter files (`config.json`, `constitution.md`, `bdd/`, `ledger.csv`, `.gitignore`). |
| `--upgrade-core` | `false` | Replaces `.sdd/core/` (excluding `installer/`) and registers `.agent/plugins.json` without modifying `.sdd/project/`. |
| `-h`, `--help` | `false` | Prints usage and supported languages. |

## Supported Language Presets

Source: [`.sdd/core/scripts/lib/presets.mjs`](../.sdd/core/scripts/lib/presets.mjs)

| Key | Aliases | Auto-Detect Markers | Default `protectedPaths` | Default `bdd.adapter` | Default `bdd.scopes` | Default `verifyCommands` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ts` | `typescript` | `tsconfig.json`, `playwright.config.ts`, `vitest.config.ts` | `src/` | `vitest-cucumber` | `@web`, `@api` | `npx tsc --noEmit` |
| `js` | `javascript`, `node` | `package.json`, `playwright.config.js`, `vitest.config.js` *(when `ts` absent)* | `src/` | `none` | `@web`, `@api` | `—` |
| `go` | `golang` | `go.mod` | `cmd/`, `internal/`, `pkg/` | `godog` | `@api`, `@cli`, `@unit` | `go vet ./...`, `go test ./...` |
| `python` | `py` | `pyproject.toml`, `pytest.ini`, `requirements.txt` | `src/`, `app/` | `pytest-bdd` | `@api`, `@cli` | `pytest` |
| `rust` | `rs` | `Cargo.toml` | `src/` | `none` | `@cli`, `@api` | `cargo test` |
| `java` | `—` | `pom.xml`, `build.gradle`, `build.gradle.kts` | `src/` | `none` | `@api`, `@unit` | `—` |
| `csharp` | `cs`, `dotnet`, `c#` | `*.csproj`, `*.sln` (repo root) | `src/` | `none` | `@api`, `@unit` | `dotnet test` |
| `ruby` | `rb` | `Gemfile` | `app/`, `lib/` | `none` | `@web`, `@api` | `—` |

### How Polyglot Merging Works
When multiple languages are configured or detected (for example `--lang ts,go`):
- `guard.protectedPaths`, `bdd.scopes`, and `conventions.verifyCommands` are **unioned and deduplicated** in order.
- `bdd.adapter` picks explicit runner marker files first (`playwright.config.*` -> `playwright-bdd`, `vitest.config.*` -> `vitest-cucumber`, `pyproject.toml`/`pytest.ini` -> `pytest-bdd`, `go.mod` -> `godog`), or otherwise the first language preset with a non-`none` `defaultAdapter` (overridable with `--adapter`).
- If `adapter === "godog"` is chosen explicitly or via preset, `go vet ./...` and `go test ./...` are ensured in `verifyCommands`.
- `sdd coverage` filters generic route scanning by the file extensions of the configured `languages`.
