# `sdd-starter` SDD Workspace (`.sdd/`)

`sdd-starter` uses the same self-contained `.sdd/` layout that `npx github:suhantudor/ssd-starter init` installs into target repositories:

- **Core Engine (`.sdd/core/`)**: Canonical `sdd-kit` plugin (`COMMANDS.md`, `plugin.json`, `hooks.json`, `rules/`, `agents/`, `skills/`, `templates/`, `scripts/`).
- **Project Workspace (`.sdd/project/`)**:
  - `config.json`: Prefix (`SDD`), guard mode (`advisory`), protected paths (`.sdd/core/`), agent-managed spec binding, BDD scopes (`@cli`, `@hooks`, `@adapter`), and verification command.
  - `budget.json`: Single source of truth for Global, Ad-hoc, Default, and Spec budgets.
  - `constitution.md`: Project invariants and verification gates.
  - `specs/<ID>-<slug>/`: Domain specs containing `state.json`, `spec.md`, `tasks.md`, `scenarios/*.feature`, `verification.json`, and `expense-report.{json,md}`.
  - `context-map.md` / `dashboard.md` / `ledger.csv`: Generated maps, executive rollup, and spend ledger.
- **Cache (`.sdd/.cache/`)**: Gitignored runtime state (`focus.json`, `adhoc-expense.json`, `discovery-plan.json`, generated BDD files, and `last-results.json`).

## Example Specs

| Spec | Phase | Tasks | Verification | Demonstrates |
| :--- | :--- | :--- | :--- | :--- |
| `SDD-001` (`lifecycle-drift-guard`) | `DONE` | 3/3 | `verified` | Full lifecycle, SHA-256 `approvedHash` drift detection, multi-model spend + subagent rollup. |
| `SDD-002` (`multi-stack-adapters`) | `DONE` | 3/3 | `verified` | `Scenario Outline` expansion, `@adapter` & `@cli` coverage (`100%`), Cucumber JSON telemetry, and rework insights. |
| `SDD-003` (`budget-gate-alerts`) | `SCENARIOS` | 1/3 | `unverified` | In-progress draft awaiting human approval (`sdd approve`) with pending `tasks.md` items. |

## Inspecting the Examples

```bash
npm run sdd:doctor
npm run sdd:tree -- --budget --tasks
npm run sdd:budget
npm run sdd:explain -- SDD-001
npm run sdd:dashboard
npm run sdd:context
npm run sdd:coverage
npm test
```
