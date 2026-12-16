# Spec `SDD-001`: `Lifecycle CLI & SHA-256 Spec Drift Guard`

- **Status**: `DONE`
- **Owner**: `sdd-architect`
- **Target Budget**: `$5.00` (from `.sdd/project/config.json`)

## 1. Problem Statement & Goals

### Problem
Autonomous coding sessions can start editing protected source directories before a feature specification and its Gherkin contracts are finalized, or silently modify `spec.md` and `.feature` files after human approval without re-running approval.

### Goals
- Provide a deterministic CLI (`sdd.mjs`) to scaffold specs (`new`), record human approval (`approve`), transition phases (`phase`), inspect status (`status`), and validate scenario hygiene (`audit`).
- Compute a canonical SHA-256 `approvedHash` across `spec.md` and all `scenarios/*.feature` files so post-approval edits are detected immediately.
- Enforce `advisory` vs `strict` protection via the `phase-guard.mjs` `PreToolUse` hook whenever edits target paths listed in `guard.protectedPaths`.

### Non-Goals
- Replacing Git branch protection or CI code review workflows.
- Blocking edits to non-protected documentation or scratch files.

## 2. Data Model & Persistence Impact

- **Spec State (`.sdd/project/specs/<ID>-<slug>/state.json`)**:
  - Stores `specId`, `featureSlug`, `active`, `phase`, `approved`, `approvedAt`, `approvedHash`, `budgetUsd`, `softWarnPct`, `hardStopPct`, `budgetHardCapBypass`, and `phaseHistory[]`.
- **Single Active Spec Invariant**:
  - Running `sdd.mjs new` sets `active: false` on any previously active spec before activating the newly created spec.
- **Verification Snapshot (`verification.json`)**:
  - Written automatically on `sdd.mjs phase DONE` (unless `--skip-verification`) or manually via `sdd.mjs verify`, capturing git metadata, drift state, scenario counts, and `verifyCommands` results.

## 3. Error Contracts & Validation

- **Validation**:
  - `sdd.mjs new` requires both `<ID>` and `<slug>` and refuses to overwrite an existing spec directory unless `--force` is passed.
  - `sdd.mjs phase` accepts only `SPEC`, `SCENARIOS`, `TESTS`, `BUILD`, `VERIFY`, or `DONE`.
  - `sdd.mjs audit` requires at least one `.feature` scenario, a configured project scope tag (`@cli`, `@hooks`, `@adapter`), and `@spec:<ID>`.

| Condition | Surface | Behavior / Exit Code |
| :--- | :--- | :--- |
| Unknown lifecycle phase | `sdd.mjs phase` | Exits non-zero (`Invalid phase ...`) |
| Missing spec directory or `state.json` | `sdd.mjs audit` / `--spec` | Exits non-zero (`No state.json found...`) |
| Unapproved spec edit to protected path (`strict`) | `phase-guard.mjs` | Returns `{"decision":"deny","reason":"..."}` |
| Post-approval spec drift (`strict`) | `phase-guard.mjs` | Returns `{"decision":"deny","reason":"...drift..."}` |
| Post-approval spec drift (`advisory`) | `phase-guard.mjs` + `budget-gate.mjs` | Allows edit and injects one-time `Spec Drift Advisory` |

## 4. Auth & Access Control

| Operation | Surface / Hook | Guard Requirement | Allowed Mode |
| :--- | :--- | :--- | :--- |
| Edit protected source files | `PreToolUse` (`phase-guard.mjs`) | Active spec approved & zero drift | Enforced in `strict`, warned in `advisory` |
| Record human approval | CLI (`sdd.mjs approve`) | Computes SHA-256 over `spec.md` + `scenarios/*.feature` | Explicit CLI invocation |
| Finalize spec (`DONE`) | CLI (`sdd.mjs phase DONE`) | Deactivates spec & freezes `verification.json` | Explicit CLI invocation |

## 5. Architecture & Implementation Plan

- `.sdd/core/scripts/sdd.mjs`: Implements `new`, `approve`, `phase`, `status`, and `audit`.
- `.sdd/core/scripts/lib/sdd-utils.mjs`: Implements `computeSpecHash`, `checkSpecDrift`, `inspectFeatureFiles`, and `buildVerificationSnapshot`.
- `.sdd/core/scripts/phase-guard.mjs`: Evaluates `PreToolUse` file write/edit calls against `guard.protectedPaths`, `active` spec approval, and drift state.

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/cli.feature` | Scaffolding and approving a new spec records its SHA-256 hash | `@cli @happy-path @spec:SDD-001` |
| `scenarios/cli.feature` | Creating a new spec deactivates any previously active spec | `@cli @conflict @spec:SDD-001` |
| `scenarios/cli.feature` | Transitioning to an unknown lifecycle phase is rejected | `@cli @validation @spec:SDD-001` |
| `scenarios/cli.feature` | Auditing a non-existent spec directory returns an error | `@cli @not-found @spec:SDD-001` |
| `scenarios/drift-guard.feature` | Approved non-drifted spec allows edits to protected paths | `@hooks @happy-path @spec:SDD-001` |
| `scenarios/drift-guard.feature` | Unapproved spec blocks edits to protected paths in strict mode | `@hooks @auth @spec:SDD-001` |
| `scenarios/drift-guard.feature` | Editing a feature file after approval triggers drift protection | `@hooks @conflict @spec:SDD-001` |
