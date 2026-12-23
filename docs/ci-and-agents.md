# CI/CD Gate, Agents & Self-Testing

## CI Gate (`ci-check.mjs`)

```bash
node .sdd/core/scripts/ci-check.mjs [--allow-active] [--max-budget <usd>] [--require-verified] [--min-coverage <pct>]
```

Validates all specs under `.sdd/project/specs/` for active state, SHA-256 drift, Clarify Gate markers, tags, optional `--max-budget`, optional `--require-verified`, and optional `--min-coverage`.

## Built-in Subagents (`.sdd/core/agents/`)

- **`sdd-architect`** — Authors `spec.md`, `tasks.md`, scenarios, and enriches `sdd discover --enrich` briefs.
- **`sdd-qa`** — Binds BDD step definitions in `.sdd/project/bdd/` and tracks `tasks.md` execution.
- **`sdd-reviewer`** — Read-only Constitution & DevSecOps gate before transitioning a spec to `DONE`.

## Skills (`.sdd/core/skills/`)

- `sdd-workflow`, `sdd-discover`, `gherkin-bdd`, `expense-reporting`

## MCP Server (`.sdd/core/mcp/`)

- `.sdd/core/mcp_config.json` registers the zero-dependency stdio MCP server at `.sdd/core/mcp/server.mjs` exposing `sdd_*` tools and `sdd://` resources.

## Portable Workflows (`.sdd/core/workflows/`)

- `discover-enrich` — Collect `sdd discover --enrich` briefs, enrich specs with `sdd-architect`, refresh `context-map.md`, and audit
- `multi-angle-review` — Gather context, run parallel read-only Constitution/Security, Spec/Scenario Parity, and QA reviews, and aggregate a verdict
- `spec-verify-pipeline` — Staged Static Audit → QA Verification → Reviewer Gate → `sdd verify` snapshot + PR summary

List, inspect, and execute deterministic steps via `node .sdd/core/scripts/sdd.mjs workflow list | show <name> | run <name> [--spec <ID>] [--dry-run] [--json]`.

## Extensible Plugins (`.sdd/core/plugins/` & `.sdd/project/plugins/`)

- Opt-in bundled core packs: `sdd-security` (rules, audit skill, `PreToolUse` secret guard) and `sdd-docs` (docs/ADR rules and skill).
- Project-owned plugins under `.sdd/project/plugins/` survive `upgrade-core` and are managed via `sdd plugin list|create|enable|disable|sync`.

## Self-Tests

```bash
npm test
# or
node .sdd/core/installer/verify-hooks.mjs
```
