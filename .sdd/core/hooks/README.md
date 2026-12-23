# SDD Kit Lifecycle Hooks

Registered from `.sdd/core/hooks.json` at the plugin root.

All scripts accept/emit strict camelCase JSON on stdin/stdout and fail open on unexpected errors.

| Hook | Event | Script | Behavior |
| :--- | :--- | :--- | :--- |
| `sdd-kit-session-start` | `SessionStart` | `hooks/session-start.mjs` | Injects project prefix, guard mode, open/drifted specs, plugin count, and Free-Form reminder once per session. |
| `sdd-kit-phase-guard` | `PreToolUse` | `hooks/phase-guard.mjs` | Enforces advisory/strict checks on `guard.protectedPaths` and `guard.strictPaths` for focused specs and detects spec drift before edits. |
| `sdd-kit-post-tool-audit` | `PostToolUse` | `hooks/post-tool-audit.mjs` | Detects post-edit drift on approved `spec.md` / `scenarios/*.feature` and appends edit audit entries to `.sdd/.cache/edit-audit.jsonl`. |
| `sdd-kit-budget-gate` | `PreInvocation` | `hooks/budget-gate.mjs` | Emits advisories (including `Post-Edit Spec Drift Notice`), focus checks, and enforces Task/Spec/Ad-hoc/Global budget thresholds. |
| `sdd-kit-expense-tracker` | `PostInvocation`, `Stop` | `hooks/expense-tracker.mjs` | Parses transcripts recursively, tracks spend per spec/task or ad-hoc bucket, and updates `expense-report.*` and `ledger.csv`. |

Legacy entrypoints in `.sdd/core/scripts/{phase-guard,budget-gate,expense-tracker}.mjs` are kept as 1-line ESM shims forwarding to `../hooks/*.mjs`.
