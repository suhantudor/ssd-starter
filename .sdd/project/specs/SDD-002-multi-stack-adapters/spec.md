# Spec `SDD-002`: `Multi-Stack BDD Adapters & Coverage Telemetry`

- **Status**: `DONE`
- **Owner**: `sdd-architect`
- **Target Budget**: `$4.00` (from `.sdd/project/config.json`)

## 1. Problem Statement & Goals

### Problem
Teams adopt `sdd-kit` across TypeScript, Python, and Go repositories with different test runners and JSON report schemas. Manual setup is error-prone, and upgrading `.sdd/core/` must never clobber project-specific `.sdd/project/` configuration or specs.

### Goals
- Auto-detect `playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, and `godog` in `init.mjs` and scaffold the matching adapter into `.sdd/project/bdd/`.
- Support `--upgrade-core` to refresh `.sdd/core/` cleanly while preserving `.sdd/project/`.
- Parse both Playwright JSON and Cucumber JSON (`last-results.json`) into unified scenario telemetry and compute surface route coverage (`sdd.mjs coverage`), including `Scenario Outline` table expansion.

### Non-Goals
- Installing language-specific runtime dependencies (`npm`, `pip`, or `go get`) automatically during `init.mjs`.

## 2. Data Model & Persistence Impact

- **Project Config (`.sdd/project/config.json`)**:
  - `bdd.adapter`: `"playwright-bdd" | "vitest-cucumber" | "pytest-bdd" | "godog" | "none"`
  - `bdd.resultsFile`: `.sdd/.cache/last-results.json`
  - `bdd.scopes`: Stack-appropriate scope tags (e.g., `["@web", "@customer", "@admin"]` or `["@api", "@cli", "@unit"]`).
- **Generated Cache (`.sdd/.cache/last-results.json`)**:
  - Gitignored JSON output consumed by `sdd.mjs status`, `sdd.mjs verify`, and `expense-tracker.mjs`.

## 3. Error Contracts & Validation

- **Validation**:
  - `--adapter` only accepts `playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`, or `none`.
  - Existing `.sdd/project/config.json` and `specs/` are preserved on re-initialization unless `--force` is passed.
  - `sdd.mjs coverage --fail-under <pct>` exits non-zero when discovered routes fall below the threshold.

| Condition | Surface | Behavior / Exit Code |
| :--- | :--- | :--- |
| Unsupported `--adapter` value | `init.mjs` | Exits non-zero (`Unsupported adapter "..."`) |
| Re-running `init.mjs` without `--force` | `init.mjs` | Preserves existing `.sdd/project/config.json` and `bdd/` |
| Self-copy inside `sdd-starter` | `init.mjs --upgrade-core` | Skips overwriting `.sdd/core/` onto itself |
| Uncovered routes below `--fail-under` | `sdd.mjs coverage` | Exits non-zero (`Coverage check FAILED`) |

## 4. Auth & Access Control

| Operation | Surface / Command | Protection | Notes |
| :--- | :--- | :--- | :--- |
| Upgrade core engine | `init.mjs --upgrade-core` | Never writes to `.sdd/project/` | Refreshes `.sdd/core/` and `.agent/plugins.json` only |
| Overwrite project starter files | `init.mjs --force` | Explicit opt-in flag required | Off by default |

## 5. Architecture & Implementation Plan

- `.sdd/core/installer/init.mjs`: Implements `detectAdapter`, `installCoreEngine`, and adapter template copying from `.sdd/core/installer/adapters/`.
- `.sdd/core/scripts/lib/sdd-utils.mjs`: Implements `parseTestResults`, `parseCucumberJsonResults`, `expandFeaturePaths`, `discoverProjectRoutes`, and `scanSurfaceCoverage`.

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/installer.feature` | Auto-detecting project stack scaffolds the matching BDD adapter | `@adapter @cli @happy-path @spec:SDD-002` |
| `scenarios/installer.feature` | Upgrading core refreshes .sdd/core without touching .sdd/project | `@adapter @cli @happy-path @spec:SDD-002` |
| `scenarios/installer.feature` | Passing an unsupported adapter name fails with a clear error | `@adapter @cli @validation @spec:SDD-002` |
| `scenarios/installer.feature` | Re-running init preserves existing project config unless --force is passed | `@adapter @cli @conflict @spec:SDD-002` |
| `scenarios/coverage-telemetry.feature` | Go adapter Cucumber JSON telemetry correlates passing healthcheck scenarios | `@adapter @cli @happy-path @spec:SDD-002` |
| `scenarios/coverage-telemetry.feature` | Surface coverage tracks negative contract routes alongside happy paths | `@adapter @cli @not-found @spec:SDD-002` |
