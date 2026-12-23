# Workflow: `spec-verify-pipeline`

Sequential end-to-end verification pipeline before transitioning a spec to `DONE`.

## Steps

1. **Static audit (`command`)**
   ```bash
   node .sdd/core/scripts/sdd.mjs audit [--spec <ID>]
   ```
2. **QA verification (`agent` — `sdd-qa`, tier from `routing.VERIFY`)**
   - Verify BDD scenario bindings, test telemetry, and edge cases.
3. **Reviewer constitution gate (`agent` — `sdd-reviewer`, read-only, tier from `routing.REVIEW`)**
   - Audit implementation diff against `.sdd/project/constitution.md`, spec contracts, and security invariants.
4. **Freeze verification snapshot (`command`)**
   ```bash
   node .sdd/core/scripts/sdd.mjs verify [--spec <ID>] [--run-checks] --json
   ```
5. **Generate PR summary (`command`)**
   ```bash
   node .sdd/core/scripts/sdd.mjs pr-summary [--spec <ID>]
   ```

## Portable Execution

```bash
node .sdd/core/scripts/sdd.mjs workflow run spec-verify-pipeline --spec <ID> --dry-run --json
node .sdd/core/scripts/sdd.mjs workflow run spec-verify-pipeline --spec <ID> --run-checks --json
```
