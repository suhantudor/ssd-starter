# Agent Execution Expense Report: BILL-WEB-001 (pricing-and-plans)

- **Generated**: 2026-12-18T17:02:14.000Z
- **Status**: `DONE`
- **Budget**: $3.4200 / $12.00 (28.5% — `within_budget`)
- **Cache Hit Rate**: 83.3%
- **Rework / Retry Overhead**: $0.0000 (0.0% across 0 retry invocations)
- **Subagent Rollup**: $0.4200 across 1 subagent conversation(s)
- **Scenarios**: 13 defined (13 passed, 0 failed, 0 skipped) — Cost/Scenario: $0.2631, Cost/Passing: $0.2631

## Totals

| Metric | Value |
| :--- | ---: |
| Model Invocations | 18 |
| Tool Calls | 34 |
| Failed Tool Calls | 0 |
| Uncached Input Tokens | 480,000 |
| Cache Read Tokens | 2,400,000 |
| Output Tokens | 92,000 |
| Wall-Clock Duration (s) | 640 |
| Rework Cost (USD) | $0.0000 |
| Subagent Cost (USD) | $0.4200 |
| Total Cost (USD) | $3.4200 |

## Breakdown by SDD Phase

| Phase | Invocations | Tool Calls | Failed Tools | Uncached Input | Cache Read | Output | Duration (s) | Cost (USD) | Share |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `SPEC` | 3 | 5 | 0 | 80,000 | 280,000 | 14,000 | 95 | $0.6200 | 18.1% |
| `SCENARIOS` | 4 | 7 | 0 | 105,000 | 460,000 | 19,000 | 135 | $0.8400 | 24.6% |
| `TESTS` | 3 | 6 | 0 | 70,000 | 390,000 | 13,000 | 90 | $0.4100 | 12.0% |
| `BUILD` | 5 | 11 | 0 | 155,000 | 840,000 | 34,000 | 220 | $1.1300 | 33.0% |
| `VERIFY` | 3 | 5 | 0 | 70,000 | 430,000 | 12,000 | 100 | $0.4200 | 12.3% |

## Breakdown by Model

| Model | Pricing Source | Invocations | Uncached Input | Cache Read | Output | Cost (USD) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `gemini-4-neon` | `pricing.json` | 10 | 270,000 | 1,170,000 | 45,000 | $2.3800 |
| `gemini-2.5-flash` | `pricing.json` | 8 | 210,000 | 1,230,000 | 47,000 | $1.0400 |

## Breakdown by Task

| Task | Invocations | Tool Calls | Failed Tools | Cost (USD) | Share |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `T1` | 3 | 5 | 0 | $0.5200 | 15.2% |
| `T2` | 4 | 8 | 0 | $0.7800 | 22.8% |
| `T3` | 3 | 5 | 0 | $0.5100 | 14.9% |
| `T4` | 5 | 11 | 0 | $1.1900 | 34.8% |
| `T5` | 3 | 5 | 0 | $0.4200 | 12.3% |

## Subagent Rollup

| Conversation ID | Invocations | Tool Calls | Failed Tools | Cost (USD) |
| :--- | ---: | ---: | ---: | ---: |
| `20000001-0001-4001-8001-000000000002` | 3 | 5 | 0 | $0.4200 |
