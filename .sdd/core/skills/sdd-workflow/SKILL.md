---
name: sdd-workflow
description: Guides Spec-Driven Development across five phases (Spec, Scenarios, Tests, Build, Verify & Report) using .sdd/core/scripts/sdd.mjs CLI commands, drift detection, .sdd/project/config.json, and ci-check.mjs.
---

# SDD Workflow (`sdd-kit`)

`sdd-kit` keeps the core engine in `.sdd/core/` (loaded via `.agent/plugins.json`) and all project-owned artifacts in `.sdd/project/`. Use `.sdd/core/scripts/sdd.mjs` to manage spec lifecycles cleanly without editing `state.json` by hand.

## Bootstrapping or Upgrading a Repository

From the root of a repository, run `init.mjs` from an `sdd-starter` checkout:

```bash
node <path-to-sdd-starter>/.sdd/core/installer/init.mjs
node <path-to-sdd-starter>/.sdd/core/installer/init.mjs --lang ts,go
node <path-to-sdd-starter>/.sdd/core/installer/init.mjs --interactive
```
Auto-detects repository languages (`ts`, `js`, `go`, `python`, `rust`, `java`, `csharp`, `ruby`) and BDD adapters (`playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`, or `none`) — override with `--lang` or `--adapter`. Creates `.agent/plugins.json`, `.sdd/.gitignore`, `.sdd/core/`, and `.sdd/project/`.

To refresh `.sdd/core/` later without touching `.sdd/project/`:

```bash
node <path-to-sdd-starter>/.sdd/core/installer/init.mjs --upgrade-core
```

## Lifecycle CLI (`.sdd/core/scripts/sdd.mjs`)

- `node .sdd/core/scripts/sdd.mjs context [--out <path> | --stdout]` — generates `.sdd/project/context-map.md` mapping routes to owning specs plus schemas, services, repositories, integrations, and unit tests
- `node .sdd/core/scripts/sdd.mjs new <ID> <slug> [--title "..."] [--budget 20] [--surfaces api,ui,flows,webhooks,security,integrations,cli,a11y,seo]` — deactivates any prior active spec, registers the story in `.sdd/project/budget.json`, and creates `.sdd/project/specs/<ID>-<slug>/` (`state.json`, `spec.md`, `tasks.md`, and requested scenarios; add optional surfaces only where needed)
- `node .sdd/core/scripts/sdd.mjs change <ID-or-dir> --title "..." [--reason "..."]` — reopens a `DONE` spec into `SPEC`, logs a numbered entry in `changes.md`, and preserves `previousApprovedHash`
- `node .sdd/core/scripts/sdd.mjs phase <SPEC|SCENARIOS|TESTS|BUILD|VERIFY|DONE> [--run-checks]` — transitions phase, auto-deactivates on `DONE` and writes `verification.json` (running `conventions.verifyCommands`, including unit tests, when `--run-checks` is passed)
- `node .sdd/core/scripts/sdd.mjs approve [--spec <ID-or-dir>]` — enforces the Clarify Gate (fails if `[NEEDS CLARIFICATION` markers remain), sets `approved: true`, and stores SHA-256 `approvedHash` over `spec.md` + `scenarios/*.feature`
- `node .sdd/core/scripts/sdd.mjs status` — shows active spec, phase & `routing` tier, drift status, task progress, unresolved clarifications, scenario pass/fail counts, spend, rework, and subagent rollup
- `node .sdd/core/scripts/sdd.mjs audit` — validates Clarify Gate, tags, negative contract coverage, task completion, spec drift, and execution coverage
- `node .sdd/core/scripts/sdd.mjs verify [--spec <ID-or-dir> | --all] [--run-checks] [--json]` — writes frozen `verification.json` evidence snapshot (git commit, drift, scenario pass/fail, optional `verifyCommands`)
- `node .sdd/core/scripts/sdd.mjs coverage [--fail-under <pct>] [--include-spec-md] [--json]` — audits API/page routes against `.feature` scenarios (expanding `Scenario Outline` tables)
- `node .sdd/core/scripts/sdd.mjs dashboard [--out <path> | --stdout]` — generates `.sdd/project/dashboard.md` summarizing phase, drift, verification, coverage, and spend across all specs
- `node .sdd/core/scripts/sdd.mjs pr-summary` — prints PR-ready Markdown summary
- `node .sdd/core/scripts/sdd.mjs upgrade` — checks `.sdd/project/config.json` `schemaVersion` and prints core upgrade instructions

## Factory Governance, Agents, & Guardrails

- **Phase 0 Constitution**: Read `.sdd/project/constitution.md` before `SPEC`, `change`, or `REVIEW`.
- **Specialized Agents** (`.sdd/core/agents/`): `sdd-architect` (specs, `tasks.md`, scenarios), `sdd-qa` (`.sdd/project/bdd/` steps & `.sdd/project/unit/` tests), `sdd-reviewer` (read-only DevSecOps/Constitution gate before `DONE`).
- **Model Routing & Strict Paths**: Configure per-phase tiers in `routing` and promote sensitive directories (e.g., `src/auth/`) with `guard.strictPaths` even when `guard.mode` is `"advisory"`.
