# Agent Execution Expense Report: SDD-002 (multi-stack-adapters)

- **Generated**: 2026-12-16T20:58:04.745Z
- **Status**: `DONE`
- **Budget**: $1.0959 / $4.00 (27.4% — `within_budget`)
- **Cache Hit Rate**: 76.5%
- **Rework / Retry Overhead**: $0.5000 (45.6% across 2 retry invocations)
- **Subagent Rollup**: $0.1525 across 1 subagent conversation(s)
- **Scenarios**: 6 defined (6 passed, 0 failed, 0 skipped) — Cost/Scenario: $0.1827, Cost/Passing: $0.1827

## Totals

| Metric | Value |
| :--- | ---: |
| Model Invocations | 8 |
| Tool Calls | 12 |
| Failed Tool Calls | 2 |
| Uncached Input Tokens | 265,000 |
| Cache Read Tokens | 865,000 |
| Output Tokens | 45,000 |
| Wall-Clock Duration (s) | 270 |
| Rework Cost (USD) | $0.5000 |
| Subagent Cost (USD) | $0.1525 |
| Total Cost (USD) | $1.0959 |

## Breakdown by SDD Phase

| Phase | Invocations | Tool Calls | Failed Tools | Uncached Input | Cache Read | Output | Duration (s) | Cost (USD) | Share |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `SPEC` | 1 | 2 | 0 | 40,000 | 80,000 | 5,000 | 0 | $0.1950 | 17.8% |
| `SCENARIOS` | 2 | 3 | 0 | 60,000 | 160,000 | 9,000 | 40 | $0.3250 | 29.7% |
| `TESTS` | 1 | 1 | 0 | 25,000 | 75,000 | 3,000 | 50 | $0.0173 | 1.6% |
| `BUILD` | 3 | 5 | 2 | 120,000 | 410,000 | 24,000 | 145 | $0.5385 | 49.1% |
| `VERIFY` | 1 | 1 | 0 | 20,000 | 140,000 | 4,000 | 35 | $0.0202 | 1.8% |

## Breakdown by Model

| Model | Pricing Source | Invocations | Uncached Input | Cache Read | Output | Cost (USD) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `gemini-4-neon` | `pricing.json` | 5 | 190,000 | 500,000 | 28,000 | $1.0200 |
| `gemini-2.5-flash` | `pricing.json` | 3 | 75,000 | 365,000 | 17,000 | $0.0760 |

## Subagent Rollup

| Conversation ID | Invocations | Tool Calls | Failed Tools | Cost (USD) |
| :--- | ---: | ---: | ---: | ---: |
| `20000002-0002-4002-8002-000000000002` | 1 | 2 | 0 | $0.1525 |

## Efficiency Insights

- High retry/rework overhead ($0.5000, 45.6% of total spend) following failed tool commands. Run targeted checks earlier.
