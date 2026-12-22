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

## Self-Tests

```bash
npm test
# or
node .sdd/core/installer/verify-hooks.mjs
```
