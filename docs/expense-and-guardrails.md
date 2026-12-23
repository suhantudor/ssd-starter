# Guardrails, Hooks & Expense Engine

Five hooks run automatically via `.sdd/core/hooks.json` (scripts organized under `.sdd/core/hooks/`, with legacy shims in `.sdd/core/scripts/`):

1. **`hooks/session-start.mjs`** (`SessionStart`) — injects project summary, open/drifted specs, plugin count, and Free-Form reminder
2. **`hooks/phase-guard.mjs`** (`PreToolUse` on file write/edit tools and optionally `run_command`) — enforces advisory/strict checks, glob + `!` negation patterns, workspace-scoped guards, shell-write protection (`guard.guardShellCommands: true`), and drift detection
3. **`hooks/post-tool-audit.mjs`** (`PostToolUse` on file write/edit tools) — detects post-edit drift on approved `spec.md`/`scenarios/*.feature` and logs protected/workspace edits to `.sdd/.cache/edit-audit.jsonl`
4. **`hooks/budget-gate.mjs`** (`PreInvocation`) — emits advisories and enforces Task (`taskSoftWarnUsd`/`taskHardCapUsd`), Phase (`phaseCaps`/`enforcePhaseCaps`), Spec, Ad-hoc, Global, rolling Period (`dailyUsd`/`weeklyUsd`/`monthlyUsd`), and non-monetary Circuit Breaker (`maxTokensPerSpec`, `maxInvocationsPerSpec`, `maxFailedToolCalls`, `maxWallClockMinutes`) caps, plus `routing.downgradeOnSoftWarn` hints
5. **`hooks/expense-tracker.mjs`** (`PostInvocation` & `Stop`) — tracks transcript spend recursively across multiple agent formats (**Antigravity**, **Claude Code**, **Codex/OpenAI**, **OpenTelemetry `gen_ai.*`**) including `cacheWritePer1M`, `reasoningPer1M`, optional `longContextThreshold`/`longContextMultiplier`, and `$0` local models (`ollama`, `vllm`, `local`)

## Manual / CI Spend Recording

```bash
node .sdd/core/scripts/sdd.mjs budget record --spec APP-001 --model claude-sonnet --input 100000 --cache-write 50000 --output 10000
```

## Currency Formatting

Set `"currency": "EUR"` (or `GBP`, `JPY`, `USD`, etc.) in `.sdd/project/budget.json`. CLI reports, `expense-report.md`, `dashboard.md`, and hook notices format amounts using the configured currency symbol.

## Agent-Managed Session Binding vs. Free-Form Mode

Per-conversation binding (`.sdd/.cache/focus.json`) is managed automatically by the agent and hooks after confirming spec relevance in chat (or via MCP `sdd_focus`).

| Mode | Trigger | Budget Gate | Phase Guard | Spend Target |
| :--- | :--- | :--- | :--- | :--- |
| **Unbound** | Default for new chats | Sends one-time `SDD Focus Check` notice (no spec cap enforced) | Advisory notice (or deny in `strict` mode) | `.sdd/.cache/adhoc-expense.json` (`ADHOC`) |
| **Ad-hoc** | Agent silently marks unrelated chat ad-hoc | Optional soft notice at `adhoc.warnAtUsd` | Allows protected paths | `.sdd/.cache/adhoc-expense.json` (`ADHOC`) |
| **Spec** | Agent binds internally after user confirms (or via `sdd new` / `sdd change` / `sdd task start`) | Enforces spec/task/phase/limit/period/global caps | Checks approval & drift for **that spec only** | `expense-report.json/.md` (`byTask[]`) |

## Ledger Format (`.sdd/project/ledger.csv`)

`ledger.csv` includes `scope_type` (`spec` or `adhoc`) so Free-Form sessions stay cleanly separated from spec spend.
