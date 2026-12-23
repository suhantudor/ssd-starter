# Workflow: `discover-enrich`

Enrich scaffolded brownfield specs using any coding agent, CLI runner, or orchestrator.

## Steps

1. **Collect enrichment briefs (`command`)**
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --enrich --json [--spec <ID>]
   ```
2. **Enrich scaffolded specs (`agent` — `sdd-architect`, tier from `routing.SPEC`, fan-out per brief)**
   - Inspect each brief's listed routes, schemas, services, and repositories.
   - Refine `spec.md`, `tasks.md`, and `scenarios/*.feature` with exact contracts and tags (`@<scope>`, `@<surface>`, behavior tags, `@spec:<ID>`).
   - Mark genuine ambiguities with `[NEEDS CLARIFICATION: ...]`.
   - Never edit application source files.
3. **Refresh context map (`command`)**
   ```bash
   node .sdd/core/scripts/sdd.mjs context
   ```
4. **Audit enriched specs (`command`, optional)**
   ```bash
   node .sdd/core/scripts/sdd.mjs audit [--spec <ID>]
   ```

## Portable Execution

```bash
node .sdd/core/scripts/sdd.mjs workflow run discover-enrich --dry-run --json
node .sdd/core/scripts/sdd.mjs workflow run discover-enrich --spec <ID> --json
```
