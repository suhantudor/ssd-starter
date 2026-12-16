# SDD Kit (`sdd-kit`)

A self-contained, project-agnostic **Spec-Driven Development (SDD)** plugin for Antigravity with a five-phase lifecycle CLI, SHA-256 spec drift detection, multi-language presets, executable Gherkin adapters, token/subagent expense tracking, and a CI gate.

## Quick Setup (Node.js 20+)

Clone `sdd-starter` once, then initialize any target repository (nothing is installed under `~/`):

```bash
git clone <your-sdd-starter-repo-url> sdd-starter

# Auto-detect languages & test runner
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project

# Specify one or more languages explicitly (ts, js, go, python, rust, java, csharp, ruby)
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project --lang ts,go

# Or use the 3-question guided setup
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project --interactive
```

Upgrade `.sdd/core/` later without touching `.sdd/project/`:

```bash
node /path/to/sdd-starter/.sdd/core/installer/init.mjs --dir /path/to/your-project --upgrade-core
```

### What Gets Installed

- `.agent/plugins.json` — Registers `.sdd/core` for the repository only
- `.sdd/core/` — Replaceable engine (hooks, CLI, language presets, templates, pricing)
- `.sdd/project/` — Project-owned `config.json`, `constitution.md`, `specs/`, `bdd/`, `dashboard.md`, and `ledger.csv`
- `.sdd/.cache/` — Gitignored generated BDD files and test telemetry (`last-results.json`)

## Basic Workflow

```bash
node .sdd/core/scripts/sdd.mjs new FEAT-001 user-auth --surfaces api,ui
node .sdd/core/scripts/sdd.mjs phase SCENARIOS
node .sdd/core/scripts/sdd.mjs approve
node .sdd/core/scripts/sdd.mjs phase TESTS
node .sdd/core/scripts/sdd.mjs phase BUILD
node .sdd/core/scripts/sdd.mjs phase VERIFY
node .sdd/core/scripts/sdd.mjs audit
node .sdd/core/scripts/sdd.mjs phase DONE --run-checks
```

## Documentation

| Guide | Covers |
| :--- | :--- |
| [Installation & Setup](docs/installation-and-setup.md) | Architecture tree, all `init.mjs` flags, interactive setup, and all 8 language presets (`--lang`, polyglot merging, `--upgrade-core`, `--force`) |
| [Configuration Reference](docs/configuration.md) | Minimal vs. full `.sdd/project/config.json`, all defaults, `guard`, `routing`, `budget`, `coverage`, `conventions`, `pricing`, `state.json`, and `constitution.md` |
| [Lifecycle CLI](docs/lifecycle-cli.md) | All 12 `sdd.mjs` commands and flags (`new`, `change`, `phase`, `approve`, `status`, `audit`, `verify`, `coverage`, `dashboard`, `context`, `pr-summary`, `upgrade`) |
| [BDD Adapters & Gherkin](docs/bdd-adapters.md) | Setup & wiring for `playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`, and `none`, plus scenario surfaces and tagging rules |
| [Guardrails, Hooks & Expense Engine](docs/expense-and-guardrails.md) | `phase-guard.mjs`, `budget-gate.mjs`, `expense-tracker.mjs`, subagent/rework attribution, efficiency hints, and `ledger.csv` |
| [CI/CD Gate, Agents & Testing](docs/ci-and-agents.md) | `ci-check.mjs` flags & GitHub Actions workflow, `sdd-architect` / `sdd-qa` / `sdd-reviewer` subagents, and self-tests |
| [Bundled Example Specs](.sdd/project/README.md) | Working example specs (`SDD-001`, `SDD-002`, `SDD-003`) with generated reports, `verification.json`, `dashboard.md`, and `ledger.csv` |

## Self-Test

```bash
node .sdd/core/installer/verify-hooks.mjs
```
