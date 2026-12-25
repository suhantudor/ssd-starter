# SDD Dashboard — pulsebill

- **Generated**: 2026-12-25T17:35:33.745Z
- **Specs**: 9 total (8 approved, 0 drifted; BUILD: 1, DONE: 7, SPEC: 1)

## Executive Summary

| Metric | Value |
| :--- | :--- |
| Total Specs | 9 |
| Total Gherkin Scenarios | 70 |
| Verification Snapshots | 7 verified, 2 unverified, 0 failed |
| Surface Coverage (All Routes) | 0/0 (100.0%) |
| API Route Coverage | 0/0 (100.0%) |
| UI Page Coverage | 0/0 (100.0%) |
| Tracked Agent Spend (3 specs) | $13.4100 (avg $4.4700/spec) |
| Ad-hoc (Free-Form) Spend | $0.0000 |
| Rework Overhead / Avg Cache Hit | $0.7200 / 82.4% |

## Spec Status & Efficiency

| Spec | Group | Phase | Approved | Drift | Scenarios | Negative Tags | Verification | Spend / Budget | Rework |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `BILL-ADM-001` (billing-ops-and-alerts) | `ADM` (admin) | `BUILD` (active) | Yes | Clean | 9 def | @not-found, @security, @validation | `unverified` | $3.1500 / $15.00 | $0.0000 |
| `BILL-CUS-001` (subscription-checkout) | `CUS` (customer) | `DONE` | Yes | Clean | 15/15 | @auth, @conflict, @not-found, @security, @validation | `verified` | $6.8400 / $18.00 | $0.7200 |
| `BILL-CUS-002` (team-seat-management) | `CUS` (customer) | `SPEC` | No | Clean | 3 def | @conflict, @validation | `unverified` | — | — |
| `BILL-FND-001` (environments) | `FND` (foundation) | `DONE` | Yes | Clean | 3/3 | @security, @validation | `verified` | — | — |
| `BILL-FND-002` (devops) | `FND` (foundation) | `DONE` | Yes | Clean | 5/5 | @security, @validation | `verified` | — | — |
| `BILL-FND-003` (database) | `FND` (foundation) | `DONE` | Yes | Clean | 3/3 | @security, @validation | `verified` | — | — |
| `BILL-FND-004` (backend) | `FND` (foundation) | `DONE` | Yes | Clean | 6/6 | @auth, @not-found, @security, @validation | `verified` | — | — |
| `BILL-FND-005` (frontend) | `FND` (foundation) | `DONE` | Yes | Clean | 13/13 | @auth, @not-found, @validation | `verified` | — | — |
| `BILL-WEB-001` (pricing-and-plans) | `WEB` (web) | `DONE` | Yes | Clean | 13/13 | @conflict, @not-found, @validation | `verified` | $3.4200 / $12.00 | $0.0000 |

## Surface Coverage

- **Discovered Routes**: 0 (0 API, 0 UI pages)
- **Covered by Specs**: 0 (100.0%)
- **Uncovered Routes**: None (100% route coverage)

## Cost & Efficiency Insights

- Rework overhead ($0.7200, 10.5% of total spend) followed a failed raw-body signature test during T4; run targeted webhook tests before full Playwright runs.
