# Installation & Setup

## One-Command Git Install

Run from the root of any target repository (Node.js 20+):

```bash
npx github:suhantudor/ssd-starter init
npx github:suhantudor/ssd-starter init --prefix APP --profile standard --plugins sdd-security --discover
npx github:suhantudor/ssd-starter init --lang ts,go --mode strict --ide claude-code,cursor,codex,copilot --ci github
npx github:suhantudor/ssd-starter init --lang zig --allow-custom-lang
npx github:suhantudor/ssd-starter init --interactive
```

Built-in language presets (16): `ts`, `js`, `go`, `python`, `rust`, `java`, `kotlin`, `csharp`, `ruby`, `php`, `swift`, `dart`, `elixir`, `cpp`, `terraform`, `sql` (plus `--allow-custom-lang` / `config.customLanguages`).

Monorepo sub-directories (`apps/*`, `packages/*`, `services/*`, `backend`, `frontend`, `api`, `web`, `mobile`) and toolchains (`pnpm`/`yarn`/`bun`/`npm`, `uv`/`poetry`/`pytest`, Maven/Gradle) are detected automatically.

When `package.json` exists, `init` adds `"sdd": "node .sdd/core/scripts/sdd.mjs"` unless `--no-pkg-script` is passed.

## Upgrading `.sdd/core/`

```bash
npx github:suhantudor/ssd-starter upgrade-core
node .sdd/core/scripts/sdd.mjs upgrade
```

## Directory Structure

- `.agent/plugins.json` — Registers `.sdd/core` plus enabled core/project plugins for the repo only
- `.sdd/core/` — Replaceable engine (`COMMANDS.md`, `hooks.json`, `hooks/`, `mcp_config.json`, `mcp/`, `schemas/`, `workflows/`, `plugins/`, `scripts/`, `templates/`, `agents/`, `rules/`, `skills/`, pricing)
- `.sdd/project/` — Project-owned `config.json`, `budget.json`, `constitution.md`, `plugins/`, `templates/`, `workflows/`, `specs/`, `archive/`, `bdd/`, `dashboard.md`, `context-map.md`, `ledger.csv`
- `.sdd/.cache/` — Gitignored runtime state (`focus.json`, `adhoc-expense.json`, `period-spend.json`, `workflow-runs/`, `edit-audit.jsonl`, `discovery-plan.json`, `bdd/`, `last-results.json`)
