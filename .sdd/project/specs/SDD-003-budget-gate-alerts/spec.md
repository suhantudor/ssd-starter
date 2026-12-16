# Spec `SDD-003`: `PreInvocation Budget Gate & Soft-Warn Alerts`

- **Status**: `SCENARIOS`
- **Owner**: `sdd-architect`
- **Target Budget**: `$3.00` (from `.sdd/project/config.json`)

## 1. Problem Statement & Goals

### Problem
Long-running agent loops can silently overshoot a feature's token budget unless spend is checked before each model invocation, while one-off non-SDD sessions should never be interrupted or pollute `.sdd/project/`.

### Goals
- Evaluate active spec spend against `softWarnPct` (default `75%`) and `hardStopPct` (default `100%`) in `budget-gate.mjs` on `PreInvocation`.
- Inject a debounced one-time system warning at the soft threshold and terminate execution cleanly at the hard cap unless `budgetHardCapBypass: true` is set in `state.json`.
- Ensure non-SDD sessions (where no spec has `active: true`) never trigger budget termination or dirty `.sdd/project/`.

### Non-Goals
- Mid-streaming token cancellation within a single model invocation.

## 2. Data Model & Persistence Impact

- **Hook State (`<artifactDir>/scratch/.hook_state.json`)**:
  - Stores per-conversation debounce keys (`budget_warn:<specId>:<softWarnPct>`) so soft warnings fire once per threshold per conversation.
- **Spec Budget Fields (`state.json`)**:
  - `budgetUsd`, `softWarnPct`, `hardStopPct`, and `budgetHardCapBypass`.

## 3. Error Contracts & Validation

- **Validation**:
  - When `utilizationPct >= hardStopPct` and `budgetHardCapBypass !== true`, `budget-gate.mjs` returns `terminationBehavior: "terminate"` with an actionable `errorMessage`.
  - When `budgetUsd <= 0`, utilization safely defaults to `0%` without division-by-zero errors.

| Condition | Hook | Output / Behavior |
| :--- | :--- | :--- |
| `utilizationPct >= 75%` (first time) | `PreInvocation` | `injectSteps` includes `SDD Kit Budget Warning`, `terminationBehavior: ""` |
| `utilizationPct >= 100%` (no bypass) | `PreInvocation` | `terminationBehavior: "terminate"` with bypass instructions |
| `budgetHardCapBypass: true` | `PreInvocation` | Continues execution (`terminationBehavior: ""`) |
| No active spec in `.sdd/project/specs/` | `PreInvocation` | Returns empty `injectSteps` and `terminationBehavior: ""` |

## 4. Auth & Access Control

| Action | Mechanism | Authorization | Notes |
| :--- | :--- | :--- | :--- |
| Raise budget cap | Edit `budgetUsd` in `state.json` or pass `--budget` to `sdd new` | Human / project owner | Resets utilization below cap |
| Bypass hard cap | Set `"budgetHardCapBypass": true` in `state.json` | Explicit human override | Allows remaining verification steps |

## 5. Architecture & Implementation Plan

- `.sdd/core/scripts/budget-gate.mjs`: Reads `expense-report.json` for the active spec, checks utilization against `softWarnPct` / `hardStopPct`, and manages debounced warnings in `.hook_state.json`.
- `.sdd/core/scripts/expense-tracker.mjs`: Keeps `expense-report.json` updated after each `PostInvocation` and `Stop`.

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/budget-gate.feature` | Reaching the soft budget threshold injects a one-time warning | `@hooks @cli @happy-path @spec:SDD-003` |
| `scenarios/budget-gate.feature` | Reaching the hard budget cap terminates execution unless bypassed | `@hooks @cli @auth @spec:SDD-003` |
| `scenarios/budget-gate.feature` | Setting budgetHardCapBypass allows execution past the hard cap | `@hooks @cli @happy-path @spec:SDD-003` |
| `scenarios/budget-gate.feature` | Non-SDD sessions without an active spec never trigger budget termination | `@hooks @cli @validation @spec:SDD-003` |
