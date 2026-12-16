# Agent Execution Expense Report: SDD-001 (lifecycle-drift-guard)

- **Generated**: 2026-12-16T20:58:02.079Z
- **Status**: `DONE`
- **Budget**: $0.8832 / $5.00 (17.7% — `within_budget`)
- **Cache Hit Rate**: 84.8%
- **Rework / Retry Overhead**: $0.0314 (3.6% across 1 retry invocations)
- **Subagent Rollup**: $0.1575 across 1 subagent conversation(s)
- **Scenarios**: 7 defined (7 passed, 0 failed, 0 skipped) — Cost/Scenario: $0.1262, Cost/Passing: $0.1262

## Totals

| Metric | Value |
| :--- | ---: |
| Model Invocations | 11 |
| Tool Calls | 17 |
| Failed Tool Calls | 1 |
| Uncached Input Tokens | 240,000 |
| Cache Read Tokens | 1,340,000 |
| Output Tokens | 50,000 |
| Wall-Clock Duration (s) | 350 |
| Rework Cost (USD) | $0.0314 |
| Subagent Cost (USD) | $0.1575 |
| Total Cost (USD) | $0.8832 |

## Breakdown by SDD Phase

| Phase | Invocations | Tool Calls | Failed Tools | Uncached Input | Cache Read | Output | Duration (s) | Cost (USD) | Share |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `SPEC` | 2 | 3 | 0 | 40,000 | 135,000 | 5,500 | 35 | $0.2162 | 24.5% |
| `SCENARIOS` | 3 | 4 | 0 | 55,000 | 265,000 | 8,500 | 80 | $0.3312 | 37.5% |
| `TESTS` | 1 | 2 | 0 | 20,000 | 80,000 | 3,000 | 35 | $0.0159 | 1.8% |
| `BUILD` | 3 | 6 | 1 | 90,000 | 530,000 | 26,000 | 135 | $0.2819 | 31.9% |
| `VERIFY` | 2 | 2 | 0 | 35,000 | 330,000 | 7,000 | 65 | $0.0379 | 4.3% |

## Breakdown by Model

| Model | Pricing Source | Invocations | Uncached Input | Cache Read | Output | Cost (USD) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `gemini-4-neon` | `pricing.json` | 6 | 125,000 | 550,000 | 20,000 | $0.7500 |
| `gemini-2.5-flash` | `pricing.json` | 5 | 115,000 | 790,000 | 30,000 | $0.1332 |

## Subagent Rollup

| Conversation ID | Invocations | Tool Calls | Failed Tools | Cost (USD) |
| :--- | ---: | ---: | ---: | ---: |
| `10000001-0001-4001-8001-000000000002` | 1 | 2 | 0 | $0.1575 |
