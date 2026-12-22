---
name: expense-reporting
description: Explains how sdd-kit tracks token costs across Global, Spec, Task, and Ad-hoc Free-Form buckets using .sdd/project/budget.json, expense-report.json/.md, ledger.csv, and sdd budget.
---

# SDD Expense & Budget Reporting

All budgets live in `.sdd/project/budget.json` (`defaults`, `global`, `adhoc`, `specs`).

## Spend Attribution

- **Ad-hoc / Unbound (Free-Form)**: Conversations not focused on a spec track into `.sdd/.cache/adhoc-expense.json` and an `ADHOC` row in `ledger.csv`. They never consume or hit a spec budget cap.
- **Task level**: When `sdd task start <T#>` is active on a spec, spend is recorded into `report.byTask[]`.
- **Spec level**: Focused spec conversations (plus spawned subagents) write to `expense-report.json`/`.md` and enforce `specs.<ID>.budgetUsd ?? defaults.budgetUsd`.
- **Global level**: Sums all specs + Ad-hoc spend.

## CLI Commands

- `sdd budget` — spend overview with progress bars and ad-hoc totals
- `sdd budget set <global|default|adhoc|SPEC-ID> <usd>`
- `sdd budget report [SPEC-ID|adhoc]` — breakdown by phase, task, model, rework, subagents, and efficiency hints
- `sdd budget bypass <SPEC-ID> <on|off>`
- `sdd budget reset-adhoc`
