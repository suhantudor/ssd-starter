# Guardrails, Hooks & Expense Engine

Five hooks run automatically via `.sdd/core/hooks.json` (scripts organized under `.sdd/core/hooks/`, with legacy shims in `.sdd/core/scripts/`):

1. **`hooks/session-start.mjs`** (`SessionStart`) — injects project summary, open/drifted specs, plugin count, and Free-Form reminder
2. **`hooks/phase-guard.mjs`** (`PreToolUse` on file write/edit tools) — enforces advisory/strict checks & drift detection before edits
3. **`hooks/post-tool-audit.mjs`** (`PostToolUse` on file write/edit tools) — detects post-edit drift on approved `spec.md`/`scenarios/*.feature` and logs edits to `.sdd/.cache/edit-audit.jsonl`
4. **`hooks/budget-gate.mjs`** (`PreInvocation`) — emits advisories and enforces Task/Spec/Ad-hoc/Global budget caps
5. **`hooks/expense-tracker.mjs`** (`PostInvocation` & `Stop`) — tracks transcript spend recursively into spec/task reports or `adhoc-expense.json`

## Agent-Managed Session Binding vs. Free-Form Mode

Per-conversation binding (`.sdd/.cache/focus.json`) is managed automatically by the agent and hooks after confirming spec relevance in chat — users never run a manual `focus` command.

| Mode | Trigger | Budget Gate | Phase Guard | Spend Target |
| :--- | :--- | :--- | :--- | :--- |
| **Unbound** | Default for new chats | Sends one-time `SDD Focus Check` notice (agent decides spec relevance; no spec cap enforced) | Advisory notice (or deny in `strict` mode) | `.sdd/.cache/adhoc-expense.json` (`ADHOC`) |
| **Ad-hoc** | Agent silently marks unrelated chat ad-hoc | Optional soft notice at `adhoc.warnAtUsd` | Allows protected paths | `.sdd/.cache/adhoc-expense.json` (`ADHOC`) |
| **Spec** | Agent binds internally after user confirms (or via `sdd new` / `sdd change` / `sdd task start`) | Enforces spec cap (+ optional Global cap) | Checks approval & drift for **that spec only** | `expense-report.json/.md` (`byTask[]`) |

## Ledger Format (`.sdd/project/ledger.csv`)

`ledger.csv` includes `scope_type` (`spec` or `adhoc`) so Free-Form sessions stay cleanly separated from spec spend.
