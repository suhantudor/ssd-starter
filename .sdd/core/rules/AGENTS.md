# Spec-Driven Development (`sdd-kit`) Rules

When `.sdd/project/config.json` (or legacy `.sdd/config.json`) exists with `"enabled": true`, follow the 5-phase SDD lifecycle using `.sdd/core/scripts/sdd.mjs`:

1. **SPEC (`SPEC`)**: Run `node .sdd/core/scripts/sdd.mjs new <ID> <slug>` (only one spec active at a time) and complete `.sdd/project/specs/<ID>-<slug>/spec.md`.
2. **GHERKIN (`GHERKIN`)**: Move to `GHERKIN` (`node .sdd/core/scripts/sdd.mjs phase GHERKIN`), author `.sdd/project/specs/<ID>-<slug>/scenarios/*.feature` with `@<scope>`, `@<surface>`, behavior tags (`@happy-path`, `@validation`, `@auth`, `@not-found`, `@conflict`), and `@spec:<ID>`.
3. **APPROVAL GATE**: Present `spec.md` and `scenarios/*.feature` to the user. After explicit approval, run `node .sdd/core/scripts/sdd.mjs approve` (records `approvedHash` for spec drift detection).
4. **RED (`RED`)**: Run `node .sdd/core/scripts/sdd.mjs phase RED`, bind steps in `.sdd/project/bdd/`, and confirm new scenarios fail for missing implementation.
5. **IMPLEMENT & VERIFY (`IMPLEMENT` -> `VERIFY` -> `DONE`)**: Run `node .sdd/core/scripts/sdd.mjs phase IMPLEMENT`, build changes per `.sdd/project/config.json` `conventions`, run `node .sdd/core/scripts/sdd.mjs phase VERIFY`, execute `conventions.verifyCommands` + BDD suite, run `node .sdd/core/scripts/sdd.mjs audit`, then `node .sdd/core/scripts/sdd.mjs phase DONE` (which freezes `verification.json`). Use `sdd.mjs verify`, `sdd.mjs coverage`, and `sdd.mjs dashboard` for release snapshots and repo-wide reporting.

## Project Configuration & Guardrails

Read `.sdd/project/config.json` first for `guard.mode` (`advisory` or `strict`), `guard.protectedPaths`, `budget`, `bdd`, and `conventions`. Do not silently edit `spec.md` or `scenarios/*.feature` after approval without re-running `node .sdd/core/scripts/sdd.mjs approve`.
