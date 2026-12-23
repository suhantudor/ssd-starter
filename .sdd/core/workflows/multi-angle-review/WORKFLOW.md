# Workflow: `multi-angle-review`

Run three independent read-only specialist reviews against a spec and aggregate a single verdict.

## Steps

1. **Gather spec status (`command`)**
   ```bash
   node .sdd/core/scripts/sdd.mjs status [--spec <ID>]
   ```
2. **Gather spec context (`command`)**
   ```bash
   node .sdd/core/scripts/sdd.mjs explain [<ID>] --json
   ```
3. **Parallel specialist reviews (`parallelGroup: "reviews"`, read-only, tier from `routing.REVIEW`)**
   - `review-constitution-security` (`sdd-reviewer`): Constitution compliance, auth/RBAC, IDOR, webhook verification, secrets, error contracts.
   - `review-spec-parity` (`sdd-reviewer`): Parity with `spec.md`, `tasks.md`, and `scenarios/*.feature` with no unapproved drift.
   - `review-qa-edge-cases` (`sdd-qa`): Test bindings, boundary inputs, error paths, and missing scenario/unit coverage.
4. **Aggregate verdict (`gate`)**
   - `BLOCKED` if any review returns `BLOCKED`.
   - `CHANGES_REQUESTED` if any review returns `CHANGES_REQUESTED`.
   - `PASS` otherwise.

## Portable Execution

```bash
node .sdd/core/scripts/sdd.mjs workflow run multi-angle-review --spec <ID> --dry-run --json
node .sdd/core/scripts/sdd.mjs workflow run multi-angle-review --spec <ID> --json
```
