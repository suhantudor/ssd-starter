---
name: sdd-workflow
description: Guides Spec-Driven Development across five phases (Spec, Gherkin, Red, Implement, Verify & Report) using .sdd/core/scripts/sdd.mjs CLI commands, drift detection, .sdd/project/config.json, and ci-check.mjs.
---

# SDD Workflow (`sdd-kit`)

`sdd-kit` keeps the core engine in `.sdd/core/` (loaded via `.agent/plugins.json`) and all project-owned artifacts in `.sdd/project/`. Use `.sdd/core/scripts/sdd.mjs` to manage spec lifecycles cleanly without editing `state.json` by hand.

## Bootstrapping or Upgrading a Repository

From the root of a repository, run `init.mjs` from an `sdd-starter` checkout:

```bash
node <path-to-sdd-starter>/.sdd/core/installer/init.mjs
```
Auto-detects `playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`, or `none` (override with `--adapter`). Creates `.agent/plugins.json`, `.sdd/.gitignore`, `.sdd/core/`, and `.sdd/project/`.

To refresh `.sdd/core/` later without touching `.sdd/project/`:

```bash
node <path-to-sdd-starter>/.sdd/core/installer/init.mjs --upgrade-core
```

## Lifecycle CLI (`.sdd/core/scripts/sdd.mjs`)

- `node .sdd/core/scripts/sdd.mjs new <ID> <slug> [--title "..."] [--budget 5]` — deactivates any prior active spec and creates `.sdd/project/specs/<ID>-<slug>/`
- `node .sdd/core/scripts/sdd.mjs phase <SPEC|GHERKIN|RED|IMPLEMENT|VERIFY|DONE> [--run-checks]` — transitions phase, appends `phaseHistory`, auto-deactivates on `DONE` and writes `verification.json`
- `node .sdd/core/scripts/sdd.mjs approve` — sets `approved: true` and stores SHA-256 `approvedHash` over `spec.md` + `scenarios/*.feature`
- `node .sdd/core/scripts/sdd.mjs status` — shows active spec, drift status, scenario pass/fail counts, spend, rework, and subagent rollup
- `node .sdd/core/scripts/sdd.mjs audit` — validates tags, negative contract coverage, spec drift, and execution coverage
- `node .sdd/core/scripts/sdd.mjs verify [--spec <dir> | --all] [--run-checks] [--json]` — writes frozen `verification.json` evidence snapshot (git commit, drift, scenario pass/fail, optional `verifyCommands`)
- `node .sdd/core/scripts/sdd.mjs coverage [--fail-under <pct>] [--include-spec-md] [--json]` — audits API/page routes against `.feature` scenarios (expanding `Scenario Outline` tables)
- `node .sdd/core/scripts/sdd.mjs dashboard [--out <path> | --stdout]` — generates `.sdd/project/dashboard.md` summarizing phase, drift, verification, coverage, and spend across all specs
- `node .sdd/core/scripts/sdd.mjs pr-summary` — prints PR-ready Markdown summary
- `node .sdd/core/scripts/sdd.mjs upgrade` — checks `.sdd/project/config.json` `schemaVersion` and prints core upgrade instructions
