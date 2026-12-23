# SDD Kit Plugins

`sdd-kit` supports two plugin scopes, both registered cleanly in `.agent/plugins.json` by `sdd plugin` and `init.mjs`:

1. **Core Plugins (`.sdd/core/plugins/`)** — Optional starter packs bundled with `.sdd/core/`. They ship `"disabled": true` and are opt-in via `sdd plugin enable <name>` or `init --plugins <list>`.
   - `sdd-security` — Security rules, `sdd-security-audit` skill, and a `PreToolUse` hardcoded secret guard (`hooks/secret-guard.mjs`).
   - `sdd-docs` — Docs/ADR rules and `sdd-adr-authoring` skill.
2. **Project Plugins (`.sdd/project/plugins/`)** — Repository-owned plugins that survive `upgrade-core`. Enabled by default unless disabled via `sdd plugin disable <name>`.

## CLI Commands

```bash
node .sdd/core/scripts/sdd.mjs plugin list [--json]
node .sdd/core/scripts/sdd.mjs plugin create <name> [--description "..."] [--with-hooks] [--with-mcp] [--with-skill] [--with-agent]
node .sdd/core/scripts/sdd.mjs plugin enable <name>
node .sdd/core/scripts/sdd.mjs plugin disable <name>
node .sdd/core/scripts/sdd.mjs plugin sync
```

Each plugin follows a portable plugin layout (`plugin.json`, optional `hooks.json`, `mcp_config.json`, `rules/AGENTS.md`, `skills/<skill>/SKILL.md`, `agents/<agent>.md`).
