---
name: expense-reporting
description: Explains how sdd-kit Expense Engine v2 tracks token costs, subagent rollups, rework/retry overhead, efficiency insights, and Playwright pass/fail scenario telemetry into expense-report.md and .sdd/project/ledger.csv.
---

# Agent Execution Expense Reporting v2 (`sdd-kit`)

`expense-tracker.mjs` runs on `PostInvocation` and `Stop` hooks (or manually via CLI) to produce deterministic cost reports per active spec.

## What Is Tracked

- **Token Spend**: Separate uncached input (`input_tokens`), cached input (`cache_read_tokens`), and output (`output_tokens`) priced against `.sdd/core/scripts/pricing.json` + `.sdd/project/config.json` `"pricing"` overrides.
- **Subagent Rollup**: Automatically discovers child subagent transcripts referenced by the parent conversation and rolls their invocations, tokens, failures, and spend into `totals.subagentCostUsd` and `subagents[]`.
- **Rework / Retry Overhead**: Attributes model invocation spend immediately following any failed tool command (`exit_code !== 0`) to `totals.reworkCostUsd` and `totals.reworkInvocations`.
- **Scenario Cost Efficiency**: Correlates `.feature` scenarios with `.sdd/.cache/last-results.json` to report `passedScenarios`, `failedScenarios`, `costPerScenarioUsd`, and `costPerPassingScenarioUsd`.
- **Efficiency Insights**: Flags low cache hit rates (`<50%`), high rework ratios (`>=20%`), or expensive model usage during `IMPLEMENT`/`VERIFY` loops.
