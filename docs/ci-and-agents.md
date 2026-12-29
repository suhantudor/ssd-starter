# CI/CD Gate, IDE Sync, Agents & Self-Testing

## CI Gate (`ci-check.mjs`) & Generator (`sdd ci-init`)

```bash
node .sdd/core/scripts/ci-check.mjs [--allow-active] [--workspace <name>] [--max-budget <usd>] [--require-verified] [--min-coverage <pct>]
node .sdd/core/scripts/sdd.mjs ci-init --provider github|gitlab|circleci|bitbucket|azure [--out <path>] [--git-hooks] [--force]
```

Validates all non-archived specs under `.sdd/project/specs/` for active state, SHA-256 drift, Clarify Gate markers, tags, profile rules (`requireScenarios`, `requireNegativeTags`, `requireVerification`), optional `--max-budget`, optional `--min-coverage`, and enabled plugin `onCiCheck` lifecycle hooks.

## Multi-IDE Sync (`sdd sync`)

Generate non-destructive rules and MCP configs from the single `.sdd/project/` source of truth:

```bash
node .sdd/core/scripts/sdd.mjs sync --ide antigravity,claude-code,cursor,codex,copilot,windsurf
```

Updates managed `<!-- sdd-kit:start -->` ... `<!-- sdd-kit:end -->` blocks in `CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.windsurf/rules/sdd-kit.md`, plus `.cursor/rules/sdd-kit.mdc`, `.mcp.json`, `.claude/settings.json`, and `.cursor/mcp.json`.

## Built-in Subagents (`.sdd/core/agents/`)

- **`sdd-architect`** — Authors `spec.md`, `tasks.md`, scenarios, and enriches `sdd discover --enrich` briefs.
- **`sdd-qa`** — Binds BDD step definitions in `.sdd/project/bdd/` and tracks `tasks.md` execution.
- **`sdd-reviewer`** — Read-only Constitution & DevSecOps gate before transitioning a spec to `DONE`.

## Skills (`.sdd/core/skills/`)

- `sdd-workflow`, `sdd-discover`, `gherkin-bdd`, `expense-reporting`

## MCP Server v3 (`.sdd/core/mcp/`)

- `.sdd/core/mcp_config.json` registers the zero-dependency stdio MCP server at `.sdd/core/mcp/server.mjs` exposing:
  - **16 tools**: `sdd_status`, `sdd_tree`, `sdd_explain`, `sdd_budget` (incl. `record`), `sdd_new`, `sdd_task`, `sdd_lifecycle`, `sdd_discover`, `sdd_coverage`, `sdd_search`, `sdd_doctor`, `sdd_plugins`, `sdd_workflows` (incl. `create`/`status`/`resume`), `sdd_focus`, `sdd_archive`, `sdd_sync`.
  - **Resources**: `sdd://config`, `sdd://budget`, `sdd://constitution`, `sdd://context-map`, `sdd://dashboard`, `sdd://commands`, and per-spec `spec.md`, `tasks.md`, `state.json`, `spec-changes.md`, `verification.json`, `expense-report.md`, and `scenarios/*.feature`.
  - **Prompts**: `sdd-start-spec`, `sdd-review-spec`, `sdd-discover-repo`.

## Stateful Portable Workflows (`.sdd/core/workflows/` & `.sdd/project/workflows/`)

- `discover-enrich`, `multi-angle-review`, `spec-verify-pipeline` (project workflows with the same `name` override core workflows).
- Supports `--input key=val` / `--inputs`, `{{steps.<id>.stdout}}` chaining, `when` conditionals, parallel command `parallelGroup` batches, retries/timeouts, and persisted run state under `.sdd/.cache/workflow-runs/`:

```bash
node .sdd/core/scripts/sdd.mjs workflow list | show <name> | create <name> | run <name> [--input k=v] | status [<runId>] | resume <runId>
```

## Extensible Plugins (`.sdd/core/plugins/` & `.sdd/project/plugins/`)

- Opt-in bundled core packs: `sdd-security` (rules, audit skill, `PreToolUse` secret guard) and `sdd-docs` (docs/ADR rules and skill).
- Plugins may declare `lifecycleHooks` (`onApprove`, `onPhaseChange`, `onVerify`, `onCiCheck`) in `plugin.json`.
- Project-owned plugins under `.sdd/project/plugins/` survive `upgrade-core` and are managed via `sdd plugin list|create|enable|disable|sync`.

## Self-Tests

```bash
npm test
# or
node .sdd/core/installer/verify-hooks.mjs
```
