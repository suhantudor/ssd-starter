# SDD Kit Stateful Portable Workflows

IDE-agnostic declarative workflows live in `.sdd/core/workflows/<name>/` and custom repository workflows in `.sdd/project/workflows/<name>/`. A project workflow with the same `name` overrides the core workflow.

Each workflow consists of:
- **`workflow.json`** — Declarative schema (`schemaVersion`, `name`, `description`, `mode`, `runbook`, `inputs`, `steps`) validated against `.sdd/core/schemas/workflow.schema.json`.
- **`WORKFLOW.md`** — Human- and agent-readable runbook usable in any IDE, terminal, or CI runner.

## Runtime Features

- **Generic Inputs**: `--input key=val` / `--inputs '{"k":"v"}'` interpolated via `{{inputs.<key>}}` and `{{<key>}}`.
- **Step Output Chaining**: `{{steps.<id>.stdout}}` and `{{steps.<id>.exitCode}}`.
- **Conditionals, Retries & Timeouts**: `when` expressions (`==`, `!=`, truthy), `retries`, and `timeoutMs`.
- **Parallel Command Groups**: Consecutive `command` steps sharing a `parallelGroup` execute concurrently.
- **Pause & Resume**: Live runs execute deterministic `command` steps until hitting an `agent` or `gate` step, keep downstream commands `pending`, and persist state to `.sdd/.cache/workflow-runs/<runId>.json` so `sdd workflow resume` can continue after approval or halt on `BLOCKED`/`CHANGES_REQUESTED`.

## CLI Commands

```bash
node .sdd/core/scripts/sdd.mjs workflow list [--json]
node .sdd/core/scripts/sdd.mjs workflow show <name> [--json]
node .sdd/core/scripts/sdd.mjs workflow create <name> [--mode sequential|parallel] [--description "..."] [--force]
node .sdd/core/scripts/sdd.mjs workflow run <name> [--spec <ID>] [--input k=v] [--run-checks] [--dry-run] [--json]
node .sdd/core/scripts/sdd.mjs workflow status [<runId>] [--json]
node .sdd/core/scripts/sdd.mjs workflow resume <runId> [--step <id>] [--verdict PASS|CHANGES_REQUESTED|BLOCKED] [--output <text|json>] [--json]
```
