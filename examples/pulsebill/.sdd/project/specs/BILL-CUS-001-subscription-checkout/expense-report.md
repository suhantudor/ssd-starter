# Agent Execution Expense Report: BILL-CUS-001 (subscription-checkout)

- **Generated**: 2026-12-19T18:45:22.000Z
- **Status**: `DONE`
- **Budget**: $6.8400 / $18.00 (38.0% — `within_budget`)
- **Cache Hit Rate**: 83.0%
- **Rework / Retry Overhead**: $0.7200 (10.5% across 2 retry invocations)
- **Subagent Rollup**: $1.3800 across 2 subagent conversation(s)
- **Scenarios**: 15 defined (15 passed, 0 failed, 0 skipped) — Cost/Scenario: $0.4560, Cost/Passing: $0.4560

## Totals

| Metric | Value |
| :--- | ---: |
| Model Invocations | 29 |
| Tool Calls | 58 |
| Failed Tool Calls | 1 |
| Uncached Input Tokens | 920,000 |
| Cache Read Tokens | 4,480,000 |
| Output Tokens | 186,000 |
| Wall-Clock Duration (s) | 1120 |
| Rework Cost (USD) | $0.7200 |
| Subagent Cost (USD) | $1.3800 |
| Total Cost (USD) | $6.8400 |

## Breakdown by SDD Phase

| Phase | Invocations | Tool Calls | Failed Tools | Uncached Input | Cache Read | Output | Duration (s) | Cost (USD) | Share |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `SPEC` | 4 | 7 | 0 | 140,000 | 480,000 | 24,000 | 150 | $1.1200 | 16.4% |
| `SCENARIOS` | 6 | 11 | 0 | 185,000 | 830,000 | 35,000 | 225 | $1.5400 | 22.5% |
| `TESTS` | 5 | 10 | 0 | 135,000 | 710,000 | 28,000 | 175 | $0.8400 | 12.3% |
| `BUILD` | 9 | 21 | 1 | 310,000 | 1,620,000 | 69,000 | 390 | $2.3800 | 34.8% |
| `VERIFY` | 5 | 9 | 0 | 150,000 | 840,000 | 30,000 | 180 | $0.9600 | 14.0% |

## Breakdown by Model

| Model | Pricing Source | Invocations | Uncached Input | Cache Read | Output | Cost (USD) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `gemini-4-neon` | `pricing.json` | 15 | 520,000 | 2,280,000 | 98,000 | $4.9200 |
| `gemini-2.5-flash` | `pricing.json` | 14 | 400,000 | 2,200,000 | 88,000 | $1.9200 |

## Breakdown by Task

| Task | Invocations | Tool Calls | Failed Tools | Cost (USD) | Share |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `T1` | 3 | 6 | 0 | $0.7200 | 10.5% |
| `T2` | 4 | 8 | 0 | $0.9400 | 13.7% |
| `T3` | 6 | 13 | 0 | $1.3800 | 20.2% |
| `T4` | 6 | 12 | 1 | $1.6200 | 23.7% |
| `T5` | 5 | 10 | 0 | $1.2200 | 17.8% |
| `T6` | 5 | 9 | 0 | $0.9600 | 14.0% |

## Subagent Rollup

| Conversation ID | Invocations | Tool Calls | Failed Tools | Cost (USD) |
| :--- | ---: | ---: | ---: | ---: |
| `20000002-0001-4001-8001-000000000002` | 4 | 7 | 0 | $0.6400 |
| `20000002-0001-4001-8001-000000000003` | 3 | 6 | 0 | $0.7400 |

## Efficiency Insights

- Rework overhead ($0.7200, 10.5% of total spend) followed a failed raw-body signature test during T4; run targeted webhook tests before full Playwright runs.
