# Lifecycle CLI (`sdd.mjs`)

Invoke via `node .sdd/core/scripts/sdd.mjs <command>` or `npm run sdd -- <command>` / `yarn sdd <command>`.
See **[docs/commands.md](commands.md)** (and the offline copy at **[.sdd/core/COMMANDS.md](../.sdd/core/COMMANDS.md)**) or run `sdd help [command]` for complete syntax and examples.

## Command Groups

- **Maintenance**: `upgrade`, `doctor`
- **Discovery**: `discover --scan | --scaffold | --enrich | --diff`
- **Specs & Tasks**: `new [<ID>] <slug>`, `task list | add | start | done`
- **Lifecycle**: `change`, `approve`, `phase`, `status`, `audit`, `verify`, `pr-summary`
- **Understanding**: `explain [ID | /route | file]`, `tree [--budget] [--tasks]`, `search`, `coverage`, `dashboard`, `context`
- **Budgets**: `budget [show | set | report | bypass | reset-adhoc]`
- **Help**: `help [command]`, `commands [--json]`
