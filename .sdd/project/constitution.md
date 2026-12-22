# Project Constitution — `sdd-starter`

- **Languages**: JavaScript / ESM (Node.js 20+)
- **Updated**: 2026-12-23

## 1. Core Architectural Invariants

- **Zero Runtime Dependencies**: `.sdd/core/` and `bin/sdd.mjs` must run on standard Node.js 20+ built-ins only.
- **Clean Separation**:
  - `.sdd/core/` is the replaceable engine copied into target repositories (excluding `.sdd/core/installer/`).
  - `.sdd/project/` holds project-owned specs (`specs/<ID>-<slug>/` with `spec.md`, `tasks.md`, `scenarios/`), `config.json`, `budget.json`, `dashboard.md`, `context-map.md`, and `ledger.csv`.
- **Clean Naming**: Avoid version-tagged identifier suffixes in symbol names, filenames, CLI flags, keys, tests, and comments.

## 2. Session Focus & Budget Safety

- New conversations default to **unbound (Free-Form)** mode and must never be silently charged to or blocked by an unrelated spec budget.
- Global, Ad-hoc, Default, and Spec budgets live exclusively in `.sdd/project/budget.json`.

## 3. Verification & Quality Gates

- All core changes must pass `node .sdd/core/installer/verify-hooks.mjs`.
- Specs under `.sdd/project/specs/` and example specs under `examples/pulsebill/` must remain drift-free (`sdd doctor` / `sdd audit`).
