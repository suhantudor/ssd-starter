# SDD Kit Lifecycle Hooks

Registered from `.sdd/core/hooks.json` at the plugin root.

All scripts accept/emit strict camelCase JSON on stdin/stdout and fail open on unexpected errors.

| Hook | Event | Script | Behavior |
| :--- | :--- | :--- | :--- |
| `sdd-kit-session-start` | `SessionStart` | `hooks/session-start.mjs` | Injects project prefix, profile, guard mode, open/drifted specs, plugin count, and Free-Form reminder once per session. |
| `sdd-kit-phase-guard` | `PreToolUse` | `hooks/phase-guard.mjs` | Enforces advisory/strict checks using glob + `!` negation patterns, workspace-scoped overrides, custom pre-build phase checks, optional shell-write protection (`guard.guardShellCommands`), and drift detection. |
| `sdd-kit-post-tool-audit` | `PostToolUse` | `hooks/post-tool-audit.mjs` | Detects post-edit drift on approved `spec.md` / `scenarios/*.feature` and appends protected/workspace edit audit entries to `.sdd/.cache/edit-audit.jsonl`. |
| `sdd-kit-budget-gate` | `PreInvocation` | `hooks/budget-gate.mjs` | Emits advisories, `routing.downgradeOnSoftWarn` hints, and enforces Task (`taskHardCapUsd`), Phase (`phaseCaps`/`enforcePhaseCaps`), Spec, Ad-hoc, Global, rolling Period (`daily`/`weekly`/`monthly`), and non-monetary Circuit Breaker (`limits`) caps using configured `currency`. |
| `sdd-kit-expense-tracker` | `PostInvocation`, `Stop` | `hooks/expense-tracker.mjs` | Parses transcripts across Antigravity, Claude Code, Codex/OpenAI, and OpenTelemetry `gen_ai.*` formats (incl. `cacheWritePer1M`, `reasoningPer1M`, long-context multipliers, and `$0` local models), updates `expense-report.*`, `ledger.csv`, and `.sdd/.cache/period-spend.json`. |

Legacy entrypoints in `.sdd/core/scripts/{phase-guard,budget-gate,expense-tracker}.mjs` are kept as 1-line ESM shims forwarding to `../hooks/*.mjs`.
