---
name: sdd-workflow
description: Guides Spec-Driven Development with Specs, Profiles, Workspaces, Tasks, agent-managed session binding, budgets, discovery, stateful workflows, and CI gates via .sdd/core/scripts/sdd.mjs.
---

# SDD Workflow (`sdd-kit` v3)

`sdd-kit` keeps the core engine in `.sdd/core/` (loaded via `.agent/plugins.json`) and all project-owned artifacts in `.sdd/project/`.

## Installing or Upgrading a Repository

```bash
npx github:suhantudor/ssd-starter init
npx github:suhantudor/ssd-starter init --prefix APP --profile standard --ide claude-code,cursor --ci github --discover
npx github:suhantudor/ssd-starter init --interactive

# Refresh .sdd/core/ later without touching .sdd/project/
npx github:suhantudor/ssd-starter upgrade-core
```

## Structure & Agent-Managed Spec Binding

- **Profiles**: `lite` (`SPEC -> BUILD -> VERIFY -> DONE`), `standard` (default 6-phase), `strict` (adds `SECURITY_REVIEW`, transition checks, strict + shell-write guards).
- **Specs** (`.sdd/project/specs/<ID>-<slug>/`): flat folder layout using `<PREFIX>-001` (ungrouped / landing pages) or `<PREFIX>-<CODE>-001` (grouped across areas like `ADM`, `CUS`, `WEB`, plus `FND` for foundations) via `--group <name>` and customizable `config.grouping` / `config.groups`. Supports `--type feature|bugfix|hotfix|refactor|spike|chore|foundation`, `--template environments|devops|database|backend|frontend`, `--group`, `--domain`, `--owner`, `--tags`, `--workspace`, `ownedPaths`, `.sdd/project/templates/` overrides, and `sdd archive <ID>`. Default `init` scaffolds the 5 foundation specs unless `--no-foundations` is passed.
- **Tasks** (`T1`, `T2`, ...): dependency-ordered slices inside `tasks.md` with per-task spend attribution (`byTask[]`).
- **Agent-Managed Spec Binding**: New conversations start in Free-Form mode. The agent decides whether a request matches a spec, asks the user only if so, and binds the session internally via MCP `sdd_focus` or `sdd focus`.

## Key Commands (full catalog in `.sdd/core/COMMANDS.md` or `sdd help`)

- **Setup & Discovery**: `discover --scan | --scaffold | --enrich | --diff`, `doctor`, `upgrade`
- **Specs & Tasks**: `new [<ID>] <slug> [--group ...] [--type ...] [--domain ...] [--workspace ...]`, `archive <ID> [--unarchive]`, `task list|add|start|done`
- **Lifecycle**: `change`, `approve`, `phase <PHASE> [--run-checks]`, `status`, `audit`, `verify`, `pr-summary`
- **Understanding**: `explain [ID|group/slug|/route|file]`, `tree [--budget] [--tasks] [--group|--flat|--domain|--phase|--tag|--workspace|--include-archived]`, `search <query> [--include-archived]`, `context`, `coverage`, `dashboard`
- **Budget**: `budget [show]`, `budget set <target> <usd>`, `budget record ...`, `budget report [ID|adhoc]`, `budget bypass <ID> <on|off>`, `budget reset-adhoc`
- **Extensions, Workflows, IDE & CI**: `plugin list|create|enable|disable|sync`, `workflow list|show|create|run|status|resume`, `sync --ide ...`, `ci-init --provider ... [--git-hooks]`
