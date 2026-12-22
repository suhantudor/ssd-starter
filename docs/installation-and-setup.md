# Installation & Setup

## One-Command Git Install

Run from the root of any target repository (Node.js 20+):

```bash
npx github:suhantudor/ssd-starter init
npx github:suhantudor/ssd-starter init --prefix APP --discover
npx github:suhantudor/ssd-starter init --lang ts,go --mode strict
npx github:suhantudor/ssd-starter init --interactive
```

When `package.json` exists, `init` adds `"sdd": "node .sdd/core/scripts/sdd.mjs"` unless `--no-pkg-script` is passed.

## Upgrading `.sdd/core/`

```bash
npx github:suhantudor/ssd-starter upgrade-core
```

## Directory Structure

- `.agent/plugins.json` — Registers `.sdd/core` for the repo only
- `.sdd/core/` — Replaceable engine (`COMMANDS.md`, scripts, hooks, templates, agents, rules, skills, pricing)
- `.sdd/project/` — Project-owned `config.json`, `budget.json`, `constitution.md`, `specs/`, `bdd/`, `dashboard.md`, `context-map.md`, `ledger.csv`
- `.sdd/.cache/` — Gitignored runtime state (`focus.json`, `adhoc-expense.json`, `discovery-plan.json`, `bdd/`, `last-results.json`)
