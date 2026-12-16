# Guardrails, Hooks & Expense Reporting

`.sdd/core/hooks.json` attaches four lightweight Antigravity lifecycle hooks that enforce spec discipline and track exact execution costs per active spec.

| Hook Event | Script | Purpose |
| :--- | :--- | :--- |
| `PreToolUse` (file writes/edits) | `phase-guard.mjs` | Guards `guard.protectedPaths` & `guard.strictPaths` against unapproved specs or spec drift. |
| `PreInvocation` | `budget-gate.mjs` | Injects debounced advisories/drift notices and enforces soft warn (`75%`) & hard cap (`100%`) budgets. |
| `PostInvocation` | `expense-tracker.mjs` | Incrementally bills tokens, child subagent transcripts, and rework overhead into `expense-report.{json,md}` and `ledger.csv`. |
| `Stop` | `expense-tracker.mjs` | Performs final telemetry rollup and scenario cost correlation at session stop. |

---

## Phase & Drift Guard (`phase-guard.mjs`)

1. **Unapproved Spec Guard**: When a file matching `guard.protectedPaths` or `guard.strictPaths` is written/edited while there is no active spec or the active spec is in `SPEC` or `SCENARIOS` with `approved !== true`:
   - In `"strict"` mode (or if the target matches `guard.strictPaths`), returns `{"decision":"deny","reason":"..."}`.
   - In `"advisory"` mode, records `.sdd_advisory.json` in the conversation scratch directory and `budget-gate.mjs` injects a one-time `SDD Kit Advisory` system message.
2. **Spec Drift Guard**: Once `approved === true`, `checkSpecDrift()` compares the live SHA-256 hash of `spec.md` + `scenarios/*.feature` against `state.approvedHash`:
   - In `"strict"` mode (or `strictPaths`), blocks protected edits until `sdd approve` is re-run.
   - In `"advisory"` mode, injects a one-time `SDD Kit Spec Drift Advisory`.

> **Non-SDD Sessions**: When `.sdd/project/config.json` does not exist or `"enabled": false`, all hooks are silent no-ops. When no spec has `"active": true`, `expense-tracker.mjs` writes telemetry only to the conversation scratch folder—never dirtying `.sdd/project/` in Git.

---

## Budget Gate (`budget-gate.mjs`)

Evaluates active spec spend (`expense-report.json` `totals.costUsd`) against `state.budgetUsd` (default `$5.00`):
- **Soft Warning (`softWarnPct`, default `75%`)**: Injects a one-time debounced `SDD Kit Budget Warning` per conversation via `<artifactDir>/scratch/.hook_state.json`.
- **Hard Cap (`hardStopPct`, default `100%`)**: Returns `terminationBehavior: "terminate"` with instructions to raise `budgetUsd` or set `"budgetHardCapBypass": true` in `.sdd/project/specs/<ID>-<slug>/state.json`.

---

## Expense Engine v2 (`expense-tracker.mjs`)

Reads Antigravity `transcript.jsonl` incrementally using `<artifactDir>/scratch/.expense_cursor.json`:

1. **Exact Token Billing**:
   $$\text{cost} = \frac{\text{input\_tokens}}{10^6} \cdot r_{\text{in}} + \frac{\text{cache\_read\_tokens}}{10^6} \cdot r_{\text{cache}} + \frac{\text{output\_tokens}}{10^6} \cdot r_{\text{out}}$$
   Rates resolve from `.sdd/core/scripts/pricing.json` (`gemini-4-neon`, `gemini-3`, `gemini-2.5-pro`, `gemini-2.5-flash`, `claude-opus`, `claude-sonnet`, `claude-haiku`, `gpt-5`, `gpt-4o`) or project overrides under `config.json` `pricing.models` / `pricing.defaultRate`.
2. **Subagent Cost Rollup**: Discovers child conversation UUIDs/`conv-*` IDs referenced in parent transcript entries and recursively rolls their invocations, tokens, tool failures, and spend into `totals.subagentCostUsd` and `subagents[]`.
3. **Rework / Retry Attribution**: Any model invocation immediately following a failed tool command (`exit_code !== 0`) is attributed to `totals.reworkCostUsd` and `totals.reworkInvocations`.
4. **Scenario Cost Efficiency**: Correlates `.feature` scenarios with `.sdd/.cache/last-results.json` to compute `passedScenarios`, `failedScenarios`, `costPerScenarioUsd`, and `costPerPassingScenarioUsd`.
5. **Efficiency Insights** (`buildEfficiencyHints()`):
   - Flags prompt cache hit rate `< 50%` when total input >= `20,000` tokens.
   - Flags retry/rework overhead when `reworkCostUsd / costUsd >= 20%`.
   - Flags expensive models (`inputPer1M >= $2.00`) accounting for `> 75%` of spend when `> 50%` of `>= 6` invocations occur in `BUILD`/`VERIFY`.

### Manual Regeneration
Regenerate `expense-report.json`, `expense-report.md`, and `.sdd/project/ledger.csv` from any transcript file:

```bash
node .sdd/core/scripts/expense-tracker.mjs \
  --transcript <path-to-transcript.jsonl> \
  --spec .sdd/project/specs/<ID>-<slug> \
  [--workspace /path/to/repo]
```

### `ledger.csv` Columns
`spec_id`, `feature_slug`, `status`, `generated_at`, `budget_usd`, `spent_usd`, `utilization_pct`, `invocations`, `tool_calls`, `failed_tool_calls`, `input_tokens`, `cache_read_tokens`, `output_tokens`, `cache_hit_rate_pct`, `wall_clock_seconds`, `scenarios_total`, `passed_scenarios`, `failed_scenarios`, `cost_per_scenario_usd`, `cost_per_passing_scenario_usd`, `rework_cost_usd`, `subagent_cost_usd`.
