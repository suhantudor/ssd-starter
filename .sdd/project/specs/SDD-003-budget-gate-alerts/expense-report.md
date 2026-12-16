# Agent Execution Expense Report: SDD-003 (budget-gate-alerts)

- **Generated**: 2026-12-16T20:58:07.233Z
- **Status**: `SCENARIOS`
- **Budget**: $0.2940 / $3.00 (9.8% — `within_budget`)
- **Cache Hit Rate**: 72.2%
- **Rework / Retry Overhead**: $0.0000 (0.0% across 0 retry invocations)
- **Subagent Rollup**: $0.1412 across 1 subagent conversation(s)
- **Scenarios**: 4 defined (no test run telemetry yet) — Cost/Scenario: $0.0735, Cost/Passing: N/A

## Totals

| Metric | Value |
| :--- | ---: |
| Model Invocations | 3 |
| Tool Calls | 3 |
| Failed Tool Calls | 0 |
| Uncached Input Tokens | 75,000 |
| Cache Read Tokens | 195,000 |
| Output Tokens | 11,000 |
| Wall-Clock Duration (s) | 40 |
| Rework Cost (USD) | $0.0000 |
| Subagent Cost (USD) | $0.1412 |
| Total Cost (USD) | $0.2940 |

## Breakdown by SDD Phase

| Phase | Invocations | Tool Calls | Failed Tools | Uncached Input | Cache Read | Output | Duration (s) | Cost (USD) | Share |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `SPEC` | 1 | 1 | 0 | 30,000 | 60,000 | 3,000 | 0 | $0.1350 | 45.9% |
| `SCENARIOS` | 2 | 2 | 0 | 45,000 | 135,000 | 8,000 | 40 | $0.1590 | 54.1% |

## Breakdown by Model

| Model | Pricing Source | Invocations | Uncached Input | Cache Read | Output | Cost (USD) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `gemini-4-neon` | `pricing.json` | 2 | 55,000 | 135,000 | 7,000 | $0.2762 |
| `gemini-2.5-flash` | `pricing.json` | 1 | 20,000 | 60,000 | 4,000 | $0.0178 |

## Subagent Rollup

| Conversation ID | Invocations | Tool Calls | Failed Tools | Cost (USD) |
| :--- | ---: | ---: | ---: | ---: |
| `30000003-0003-4003-8003-000000000002` | 1 | 1 | 0 | $0.1412 |
