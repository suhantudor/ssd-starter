# SDD Dashboard — pulsebill

- **Generated**: 2026-12-22T23:16:09.866Z
- **Specs**: 4 total (3 approved, 0 drifted; DONE: 2, BUILD: 1, SPEC: 1)

## Executive Summary

| Metric | Value |
| :--- | :--- |
| Total Specs | 4 |
| Total Gherkin Scenarios | 40 |
| Verification Snapshots | 2 verified, 2 unverified, 0 failed |
| Surface Coverage (All Routes) | 0/0 (100.0%) |
| API Route Coverage | 0/0 (100.0%) |
| UI Page Coverage | 0/0 (100.0%) |
| Tracked Agent Spend (3 specs) | $13.4100 (avg $4.4700/spec) |
| Ad-hoc (Free-Form) Spend | $0.0000 |
| Rework Overhead / Avg Cache Hit | $0.7200 / 82.4% |

## Spec Status & Efficiency

| Spec | Phase | Approved | Drift | Scenarios | Negative Tags | Verification | Spend / Budget | Rework |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `BILL-001` (pricing-and-plans) | `DONE` | Yes | Clean | 13/13 | @conflict, @not-found, @validation | `verified` | $3.4200 / $12.00 | $0.0000 |
| `BILL-002` (subscription-checkout) | `DONE` | Yes | Clean | 15/15 | @auth, @conflict, @not-found, @security, @validation | `verified` | $6.8400 / $18.00 | $0.7200 |
| `BILL-003` (billing-ops-and-alerts) | `BUILD` (active) | Yes | Clean | 9 def | @not-found, @security, @validation | `unverified` | $3.1500 / $15.00 | $0.0000 |
| `BILL-004` (team-seat-management) | `SPEC` | No | Clean | 3 def | @conflict, @validation | `unverified` | — | — |

## Surface Coverage

- **Discovered Routes**: 0 (0 API, 0 UI pages)
- **Covered by Specs**: 0 (100.0%)
- **Uncovered Routes**: None (100% route coverage)

## Cost & Efficiency Insights

- Rework overhead ($0.7200, 10.5% of total spend) followed a failed raw-body signature test during T4; run targeted webhook tests before full Playwright runs.
