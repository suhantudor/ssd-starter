# SDD Dashboard — sdd-starter

- **Generated**: 2026-12-22T23:01:38.056Z
- **Specs**: 3 total (2 approved, 0 drifted; DONE: 2, SCENARIOS: 1)

## Executive Summary

| Metric | Value |
| :--- | :--- |
| Total Specs | 3 |
| Total Gherkin Scenarios | 17 |
| Verification Snapshots | 2 verified, 1 unverified, 0 failed |
| Surface Coverage (All Routes) | 2/2 (100.0%) |
| API Route Coverage | 2/2 (100.0%) |
| UI Page Coverage | 0/0 (100.0%) |
| Tracked Agent Spend (3 specs) | $2.2732 (avg $0.7577/spec) |
| Ad-hoc (Free-Form) Spend | $0.0000 |
| Rework Overhead / Avg Cache Hit | $0.5314 / 77.9% |

## Spec Status & Efficiency

| Spec | Phase | Approved | Drift | Scenarios | Negative Tags | Verification | Spend / Budget | Rework |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SDD-001` (lifecycle-drift-guard) | `DONE` | Yes | Clean | 7/7 | @auth, @conflict, @not-found, @validation | `verified` | $0.8832 / $20.00 | $0.0314 |
| `SDD-002` (multi-stack-adapters) | `DONE` | Yes | Clean | 6/6 | @conflict, @not-found, @validation | `verified` | $1.0959 / $20.00 | $0.5000 |
| `SDD-003` (budget-gate-alerts) | `SCENARIOS` | No | Clean | 4 def | @auth, @validation | `unverified` | $0.2940 / $20.00 | $0.0000 |

## Surface Coverage

- **Discovered Routes**: 2 (2 API, 0 UI pages)
- **Covered by Specs**: 2 (100.0%)
- **Uncovered Routes**: None (100% route coverage)

## Cost & Efficiency Insights

- High retry/rework overhead ($0.5000, 45.6% of total spend) following failed tool commands. Run targeted checks earlier.
