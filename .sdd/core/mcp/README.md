# SDD Kit MCP Server (v3.0.0)

Zero-dependency stdio Model Context Protocol (MCP) server registered at `.sdd/core/mcp_config.json`.

## Exposed Tools (16)

- `sdd_status`, `sdd_tree` (filters: `domain`, `phase`, `tag`, `workspace`, `include_archived`), `sdd_explain`, `sdd_budget` (incl. `record`)
- `sdd_new` (`type`, `domain`, `owner`, `tags`, `workspace`), `sdd_task`, `sdd_lifecycle`, `sdd_archive`
- `sdd_focus` (`spec`, `adhoc`, `unbound`, `status`), `sdd_sync` (`ide`, `ci`, `git_hooks`)
- `sdd_discover`, `sdd_coverage`, `sdd_search`
- `sdd_doctor`, `sdd_plugins`, `sdd_workflows` (incl. `create`, `status`, `resume`)

Every tool accepts an optional `dir` argument to target any repository path.

## Exposed Resources

- `sdd://config` — `.sdd/project/config.json`
- `sdd://budget` — `.sdd/project/budget.json`
- `sdd://constitution` — `.sdd/project/constitution.md`
- `sdd://context-map` — `.sdd/project/context-map.md`
- `sdd://dashboard` — `.sdd/project/dashboard.md`
- `sdd://commands` — `.sdd/core/COMMANDS.md`
- `sdd://spec/<ID>/{spec.md,tasks.md,state.json,spec-changes.md,verification.json,expense-report.md}`
- `sdd://spec/<ID>/scenarios/<file>.feature`

## Exposed Prompts (3)

- `sdd-start-spec`, `sdd-review-spec`, `sdd-discover-repo`

## Quick Smoke Test

```bash
printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n{"jsonrpc":"2.0","id":3,"method":"prompts/list"}\n' | node .sdd/core/mcp/server.mjs
```
