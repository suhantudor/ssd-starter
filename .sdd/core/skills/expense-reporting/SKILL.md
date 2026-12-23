---
name: expense-reporting
description: Explains how sdd-kit tracks token costs across Global, Period, Limit, Spec, Task, Phase, and Ad-hoc Free-Form buckets using .sdd/project/budget.json, pricing.json, cross-agent telemetry, and sdd budget.
---

# SDD Expense & Budget Reporting

All budgets live in `.sdd/project/budget.json` (`defaults`, `global`, `periods`, `limits`, `adhoc`, `specs`) with configurable `currency` formatting (`USD`, `EUR`, `GBP`, `JPY`, etc.).

## Spend Attribution & Guardrails

- **Ad-hoc / Unbound (Free-Form)**: Tracked in `.sdd/.cache/adhoc-expense.json` and an `ADHOC` row in `ledger.csv`. Isolated from spec caps.
- **Task & Phase level**: Active tasks (`sdd task start <T#>`) record into `report.byTask[]` (`taskSoftWarnUsd`, `taskHardCapUsd`); phases track into `report.byPhase[]` (`phaseCaps`, `enforcePhaseCaps`).
- **Spec, Period & Global**: Enforces `specs.<ID>.budgetUsd`, rolling `periods.{dailyUsd,weeklyUsd,monthlyUsd}`, and `global.maxTotalUsd`, plus optional `routing.downgradeOnSoftWarn` hints.
- **Circuit Breakers (`limits`)**: Non-monetary limits (`maxTokensPerSpec`, `maxInvocationsPerSpec`, `maxFailedToolCalls`, `maxWallClockMinutes`) protect even `$0` local/flat-rate models (`ollama`, `vllm`, `local`).
- **Telemetry Adapters**: `hooks/expense-tracker.mjs` parses **Antigravity**, **Claude Code**, **Codex/OpenAI**, and **OpenTelemetry `gen_ai.*`** entries, including `cacheWritePer1M`, `reasoningPer1M`, and optional long-context multipliers.

## CLI Commands

- `sdd budget` — overview with progress bars, period spend, and limits
- `sdd budget set <global|default|adhoc|SPEC-ID> <usd>`
- `sdd budget record --spec <ID|adhoc> --model <name> --input <n> --output <n> [--cache-read <n>] [--cache-write <n>] [--reasoning <n>] [--cost <usd>]`
- `sdd budget report [SPEC-ID|adhoc]` — breakdown by phase, task, model, rework, subagents, and efficiency hints
- `sdd budget bypass <SPEC-ID> <on|off>`
- `sdd budget reset-adhoc`
