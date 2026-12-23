---
name: sdd-workflow
description: Guides Spec-Driven Development with Specs, Tasks, agent-managed session binding, budgets, discovery, and CI gates via .sdd/core/scripts/sdd.mjs.
---

# SDD Workflow (`sdd-kit`)

`sdd-kit` keeps the core engine in `.sdd/core/` (loaded via `.agent/plugins.json`) and all project-owned artifacts in `.sdd/project/`.

## Installing or Upgrading a Repository

```bash
npx github:suhantudor/ssd-starter init
npx github:suhantudor/ssd-starter init --prefix APP --discover
npx github:suhantudor/ssd-starter init --interactive

# Refresh .sdd/core/ later without touching .sdd/project/
npx github:suhantudor/ssd-starter upgrade-core
```

## Structure & Agent-Managed Spec Binding

- **Specs** (`.sdd/project/specs/<PREFIX>-001-<slug>/`): each spec is a domain feature/epic/flow with `state.json`, `spec.md`, `tasks.md`, `scenarios/*.feature`, `verification.json`, and `expense-report.{json,md}`.
- **Tasks** (`T1`, `T2`, ...): dependency-ordered slices inside `tasks.md` with per-task spend attribution (`byTask[]`).
- **Agent-Managed Spec Binding**: New conversations start in Free-Form mode. The agent decides whether a request matches a spec, asks the user only if so, and binds the session internally for hooks (users never run `focus` manually).

## Key Commands (full catalog in `.sdd/core/COMMANDS.md` or `sdd help`)

- **Setup & Discovery**: `discover --scan | --scaffold | --enrich | --diff`, `doctor`, `upgrade`
- **Specs & Tasks**: `new [<ID>] <slug>`, `task list|add|start|done`
- **Lifecycle**: `change`, `approve`, `phase <SPEC|SCENARIOS|TESTS|BUILD|VERIFY|DONE> [--run-checks]`, `status`, `audit`, `verify`, `pr-summary`
- **Understanding**: `explain [ID|/route|file]`, `tree [--budget] [--tasks]`, `search <query>`, `context`, `coverage`, `dashboard`
- **Budget**: `budget [show]`, `budget set <target> <usd>`, `budget report [ID|adhoc]`, `budget bypass <ID> <on|off>`, `budget reset-adhoc`
- **Extensions & Orchestration**: `plugin list|create|enable|disable|sync`, `workflow list|show|run` (portable `workflow.json` + `WORKFLOW.md` workflows)
- **MCP & Hooks**: Built-in stdio MCP server (`.sdd/core/mcp/server.mjs`, `sdd_*` tools + `sdd://` resources) and `SessionStart`/`PreToolUse`/`PostToolUse`/`PreInvocation`/`PostInvocation`/`Stop` hooks under `.sdd/core/hooks/`.
