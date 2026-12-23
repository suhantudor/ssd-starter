# SDD Kit Portable Workflows

IDE-agnostic declarative workflows live in `.sdd/core/workflows/<name>/` (and custom repository workflows in `.sdd/project/workflows/<name>/`).

Each workflow consists of:
- **`workflow.json`** — Declarative schema (`schemaVersion`, `name`, `description`, `mode`, `runbook`, `inputs`, `steps`) using portable step kinds: `command`, `agent`, and `gate`.
- **`WORKFLOW.md`** — Human- and agent-readable runbook usable in any IDE, terminal, or CI runner.

## Included Workflows

| Workflow | Mode | Purpose |
| :--- | :--- | :--- |
| `discover-enrich` | `parallel` | Collect `sdd discover --enrich` briefs, fan out `sdd-architect` enrichment, refresh `context-map.md`, and audit specs |
| `multi-angle-review` | `parallel` | Gather context, run 3 read-only specialist reviews in parallel, and aggregate a single verdict |
| `spec-verify-pipeline` | `sequential` | Static Audit → QA Verification → Reviewer Gate → `sdd verify` snapshot + PR summary |

## CLI Commands

```bash
node .sdd/core/scripts/sdd.mjs workflow list [--json]
node .sdd/core/scripts/sdd.mjs workflow show <name> [--json]
node .sdd/core/scripts/sdd.mjs workflow run <name> [--spec <ID>] [--run-checks] [--dry-run] [--json]
```

`sdd workflow run` executes deterministic `command` steps directly via Node.js and emits structured `agent` steps (with model tier resolved from `config.routing`) and `gate` steps for any coding agent or CI orchestrator to dispatch.
