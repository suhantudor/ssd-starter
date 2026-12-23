# Spec-Driven Development (`sdd-kit`) Rules

When `.sdd/project/config.json` (or legacy `.sdd/config.json`) exists with `"enabled": true`, follow the SDD lifecycle using `.sdd/core/scripts/sdd.mjs`:

0. **SPEC RELEVANCE CHECK (AGENT-MANAGED)**: New conversations start in **Free-Form** mode so unrelated questions never hit a spec budget cap or pollute spec spend. Evaluate whether the user's request belongs to an existing spec or warrants a new spec:
   - **Unrelated / ad-hoc request**: Stay in Free-Form mode without asking (or silently run `node .sdd/core/scripts/sdd.mjs focus --adhoc --conversation <conversationId>` before editing protected paths).
   - **Spec-related request**: Ask the user to confirm whether to track it under the matching spec or create a new one, then bind this session internally (`sdd new`, `sdd change`, `sdd task start --conversation <id>`, or `node .sdd/core/scripts/sdd.mjs focus <ID> --conversation <conversationId>`). Never ask the user to run `sdd focus` manually.
1. **CONSTITUTION & CONTEXT**: Read `.sdd/project/constitution.md` (if present) and `.sdd/project/context-map.md` (refresh via `sdd context` or `sdd explain`) before authoring specs or changes.
2. **SPECS & TASKS (`.sdd/project/specs/<ID>-<slug>/`)**:
   - Each spec folder represents a domain feature/epic/flow with `state.json`, `spec.md`, `tasks.md`, and `scenarios/*.feature`.
   - Use **Tasks** (`T1`, `T2`, ...) inside `tasks.md` (`sdd task start <T#>` / `sdd task done <T#>`) so spend rolls up per task and spec.
3. **SPEC & SCENARIOS (`SPEC` -> `SCENARIOS` -> `APPROVE`)**: Complete `spec.md`, `tasks.md`, and `scenarios/*.feature` with `@<scope>`, `@<surface>`, behavior tags, and `@spec:<ID>`. Resolve every `[NEEDS CLARIFICATION: ...]` marker, then run `node .sdd/core/scripts/sdd.mjs approve`.
4. **TESTS & BUILD (`TESTS` -> `BUILD` -> `VERIFY` -> `DONE`)**: Bind steps in `.sdd/project/bdd/`, implement changes per `constitution.md` and `conventions`, run `conventions.verifyCommands` + BDD suite, audit the diff with `sdd-reviewer`, run `sdd audit`, and finish with `sdd phase DONE --run-checks`.

## Project Configuration & Budget Guardrails

Read `.sdd/project/constitution.md`, `.sdd/project/config.json`, and `.sdd/project/budget.json` first. Use `sdd budget`, `sdd explain`, `sdd tree --budget`, `sdd discover`, `sdd plugin`, `sdd workflow`, and `sdd help` (`.sdd/core/COMMANDS.md`). Never edit `spec.md` or `scenarios/*.feature` after approval without re-running `sdd approve`.

Core integrations provided by `.sdd/core/`:
- **MCP Server (`.sdd/core/mcp/server.mjs`)**: Built-in `sdd_*` tools and `sdd://` resources (configured via `.sdd/core/mcp_config.json`).
- **Lifecycle Hooks (`.sdd/core/hooks/`)**: `SessionStart`, `PreToolUse`, `PostToolUse`, `PreInvocation`, `PostInvocation`, and `Stop` (registered via `.sdd/core/hooks.json`).
- **Workflows (`.sdd/core/workflows/`)**: Portable declarative workflows (`discover-enrich`, `multi-angle-review`, `spec-verify-pipeline`) with `workflow.json` + `WORKFLOW.md` — inspect or run with `sdd workflow list|show|run`.
- **Plugins (`.sdd/core/plugins/` & `.sdd/project/plugins/`)**: Opt-in core packs (`sdd-security`, `sdd-docs`) and project-owned plugins — manage with `sdd plugin`.
