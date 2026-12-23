# SDD Kit MCP Server

Zero-dependency stdio Model Context Protocol (MCP) server registered at `.sdd/core/mcp_config.json`.

## Exposed Tools

- `sdd_status`, `sdd_tree`, `sdd_explain`, `sdd_budget`
- `sdd_new`, `sdd_task`, `sdd_lifecycle`
- `sdd_discover`, `sdd_coverage`, `sdd_search`
- `sdd_doctor`, `sdd_plugins`, `sdd_workflows`

Every tool accepts an optional `dir` argument to target any repository path.

## Exposed Resources

- `sdd://config` — `.sdd/project/config.json`
- `sdd://budget` — `.sdd/project/budget.json`
- `sdd://constitution` — `.sdd/project/constitution.md`
- `sdd://context-map` — `.sdd/project/context-map.md`
- `sdd://dashboard` — `.sdd/project/dashboard.md`
- `sdd://commands` — `.sdd/core/COMMANDS.md`
- `sdd://spec/<ID>/{spec.md,tasks.md,state.json}`

## Quick Smoke Test

```bash
printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n' | node .sdd/core/mcp/server.mjs
```
