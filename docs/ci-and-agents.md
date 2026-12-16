# CI/CD Gate, Subagents & Self-Testing

## CI/CD Gate (`ci-check.mjs`)

Run `.sdd/core/scripts/ci-check.mjs` locally or in CI to enforce spec hygiene before merge:

```bash
node .sdd/core/scripts/ci-check.mjs [--dir <path>] [--allow-active] [--max-budget <usd>] [--require-verified] [--min-coverage <pct>]
```

### Flags

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--dir <path>` | CWD | Target repository path. |
| `--allow-active` | `false` | Allows specs with `"active": true` (by default CI fails if an unfinished active spec is committed). |
| `--max-budget <usd>` | Unset | Fails if any spec's `expense-report.json` `totals.costUsd` exceeds `<usd>`. |
| `--require-verified` | `false` | Requires every `DONE` spec to have `verification.json` with `verdict: "verified"`. |
| `--min-coverage <pct>` | Unset | Fails if `scanSurfaceCoverage()` falls below `<pct>`%. |

### Enforced Checks
1. Valid, enabled `.sdd/project/config.json`.
2. No `"active": true` specs remaining (unless `--allow-active`).
3. Zero **spec drift** (`approvedHash` matches `spec.md` and `scenarios/*.feature`).
4. Every scenario carries at least one configured `bdd.scopes` tag and `@spec:<ID>`.
5. Zero unresolved `[NEEDS CLARIFICATION]` markers in `spec.md` or `scenarios/*.feature`.
6. Optional budget cap (`--max-budget`), verified snapshot (`--require-verified`), and route coverage (`--min-coverage`).

### GitHub Actions Template
Copy [`.sdd/core/installer/ci/sdd-check.yml`](../.sdd/core/installer/ci/sdd-check.yml) into `.github/workflows/sdd-check.yml` to run the gate on PRs and append `sdd pr-summary` output to `$GITHUB_STEP_SUMMARY`.

---

## Specialized SDD Subagents

Core subagent definitions live in `.sdd/core/agents/` and read `.sdd/project/constitution.md`, `.sdd/project/context-map.md`, and `.sdd/project/config.json`:

- **`sdd-architect`** ([`sdd-architect.md`](../.sdd/core/agents/sdd-architect.md)): Authors `spec.md`, `tasks.md`, `changes.md`, and Gherkin `scenarios/*.feature` using `languages`, `conventions.architectureDocs`, `conventions.errorCodePattern`, and `bdd.scopes`; marks open questions with `[NEEDS CLARIFICATION: ...]`; never edits application code under `guard.protectedPaths`.
- **`sdd-qa`** ([`sdd-qa.md`](../.sdd/core/agents/sdd-qa.md)): Authors negative/edge Gherkin scenarios, binds step definitions in `.sdd/project/bdd/`, writes fast domain unit tests under `.sdd/project/unit/` (kept outside `guard.protectedPaths`), and verifies `TESTS` -> `VERIFY` execution.
- **`sdd-reviewer`** ([`sdd-reviewer.md`](../.sdd/core/agents/sdd-reviewer.md)): Read-only DevSecOps & Constitution gate run before `VERIFY` -> `DONE`; audits diffs against `constitution.md`, `spec.md`, auth/RBAC rules, error contracts, and verification evidence (`PASS` vs `CHANGES REQUIRED`).

---

## Self-Testing `sdd-kit`

Run the isolated verification suite in `sdd-starter` (creates temporary repos in `os.tmpdir()` and verifies uninitialized no-ops, multi-stack & polyglot `--lang` `init.mjs`, `--upgrade-core`, `sdd.mjs` lifecycle, Clarify Gate, `sdd change`, `sdd context`, `strictPaths`, spec drift detection, subagent + rework rollup, Playwright & Cucumber JSON parsing, budget gates, and `ci-check.mjs`):

```bash
node .sdd/core/installer/verify-hooks.mjs
```
