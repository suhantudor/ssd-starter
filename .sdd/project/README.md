# `sdd-starter` SDD Workspace (`.sdd/`)

`sdd-starter` uses the same self-contained `.sdd/` layout that `npx github:suhantudor/ssd-starter init` installs into target repositories:

- **Core Engine (`.sdd/core/`)**: Canonical `sdd-kit` plugin (`COMMANDS.md`, `plugin.json`, `hooks.json`, `rules/`, `agents/`, `skills/`, `templates/`, `scripts/`).
- **Project Workspace (`.sdd/project/`)**:
  - `config.json`: Prefix (`SDD`), guard mode (`advisory`), protected paths (`.sdd/core/`), agent-managed spec binding, BDD scopes (`@cli`, `@hooks`, `@adapter`), and verification command.
  - `budget.json`: Single source of truth for Global, Ad-hoc, Default, and Spec budgets.
  - `constitution.md`: Project invariants and verification gates.
  - `specs/`: Clean directory reserved for future specs authored for `sdd-kit` itself.
  - `context-map.md` / `dashboard.md` / `ledger.csv`: Generated maps, executive rollup, and spend ledger.
- **Cache (`.sdd/.cache/`)**: Gitignored runtime state (`focus.json`, `adhoc-expense.json`, `discovery-plan.json`, generated BDD files, and `last-results.json`).

## Example Specs

For full, runnable real-world example specs covering **spec-ID grouping** (`FND`, `ADM`, `CUS`, `WEB`), all 5 foundations, and every core template, see **[examples/README.md](../../examples/README.md)** (`examples/pulsebill/`, specs `BILL-FND-001`–`005`, `BILL-ADM-001`, `BILL-CUS-001`–`002`, `BILL-WEB-001`).

```bash
# Inspect the PulseBill example specs
node .sdd/core/scripts/sdd.mjs tree --budget --tasks --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs budget --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs explain BILL-WEB-001 --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs audit --spec BILL-WEB-001 --dir examples/pulsebill
```

## Inspecting This Root Workspace

```bash
npm run sdd:doctor
npm run sdd:dashboard
npm run sdd:context
npm run sdd:budget
npm test
```
