# Lifecycle CLI (`sdd.mjs`)

Invoke via `node .sdd/core/scripts/sdd.mjs <command>` or `npm run sdd -- <command>` / `yarn sdd <command>`.
See **[docs/commands.md](commands.md)** (and the offline copy at **[.sdd/core/COMMANDS.md](../.sdd/core/COMMANDS.md)**) or run `sdd help [command]` for complete syntax and examples.

## Command Groups

- **Maintenance**: `upgrade`, `doctor`
- **Discovery**: `discover --scan | --scaffold | --enrich | --diff`
- **Specs & Tasks**: `new [<ID>] <slug> [--type ...] [--domain ...] [--owner ...] [--tags ...] [--workspace ...]`, `archive <ID> [--unarchive]`, `task list | add | start | done`
- **Lifecycle**: `change`, `approve`, `phase`, `status`, `audit`, `verify`, `pr-summary`
- **Understanding**: `explain [ID | /route | file]`, `tree [--budget] [--tasks] [--domain|--phase|--tag|--workspace|--include-archived]`, `search`, `coverage`, `dashboard`, `ui`, `context`
- **Budgets**: `budget [show | set | report | record | bypass | reset-adhoc]`
- **Extensions & Ecosystem**: `plugin list|create|enable|disable|sync`, `workflow list|show|create|run|status|resume`, `sync --ide ...`, `ci-init --provider ... [--git-hooks]`
- **Help**: `help [command]`, `commands [--json]`
