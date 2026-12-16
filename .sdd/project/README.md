# `sdd-starter` SDD Workspace (`.sdd/`)

`sdd-starter` uses the same self-contained `.sdd/` layout that `.sdd/core/installer/init.mjs` installs into target repositories:

- **Core Engine (`.sdd/core/`)**: Canonical `sdd-kit` plugin (`plugin.json`, `hooks.json`, `rules/`, `agents/`, `skills/`, `templates/`, `scripts/`), loaded via `.agent/plugins.json` and copied into opted-in repositories by `.sdd/core/installer/init.mjs` (excluding the starter-only `.sdd/core/installer/` directory).
- **Project Workspace (`.sdd/project/`)**:
  - `config.json`: Guard mode (`advisory`), protected paths (`.sdd/core/`), default budget (`$5.00`), BDD scopes (`@cli`, `@hooks`, `@adapter`), and verification command (`node .sdd/core/installer/verify-hooks.mjs`).
  - `ledger.csv`: Repo-wide agent execution cost rollup across specs.
  - `specs/`: Feature specs for `sdd-starter` itself.
- **Cache (`.sdd/.cache/`)**: Gitignored temporary runtime artifacts.
