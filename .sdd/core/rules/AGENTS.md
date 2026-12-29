# Spec-Driven Development (`sdd-kit`) Rules

When `.sdd/project/config.json` (or legacy `.sdd/config.json`) exists with `"enabled": true`, follow the SDD lifecycle using `.sdd/core/scripts/sdd.mjs` (or the `sdd-kit` MCP server):

**STRICT ORDER**: Update `spec.md`, `tasks.md`, `spec-changes.md`, and scenarios BEFORE changing application code. Never edit `src/` or `drizzle/` before the SDD files describe the change. Never skip SDD because a change looks small or urgent.

0. **SPEC RELEVANCE CHECK (AGENT-MANAGED)**: New conversations start in **Free-Form** mode so unrelated questions never hit a spec budget cap or pollute spec spend. Evaluate whether the user's request belongs to an existing spec or warrants a new spec:
   - **Unrelated / ad-hoc request**: Stay in Free-Form mode without asking (or silently bind ad-hoc via MCP `sdd_focus(mode="adhoc")` / `node .sdd/core/scripts/sdd.mjs focus --adhoc --conversation <conversationId>`).
   - **Spec-related request**: Ask the user to confirm whether to track it under the matching spec or create a new one, then bind this session internally (`sdd new`, `sdd change`, `sdd task start --conversation <id>`, MCP `sdd_focus`, or `sdd focus <ID> --conversation <conversationId>`). Never ask the user to run `sdd focus` manually.
1. **CONSTITUTION & CONTEXT**: Read `.sdd/project/constitution.md`, `.sdd/project/config.json` (noting `profile`: `lite|standard|strict`, `workspaces`, and `lifecycle`), `.sdd/project/budget.json`, and `.sdd/project/context-map.md` before authoring specs or changes.
2. **SPECS & TASKS (`.sdd/project/specs/<ID>-<slug>/`)**:
   - Each spec folder represents a domain feature/epic/flow/bugfix/hotfix/refactor/spike/chore with `state.json`, `spec.md`, `tasks.md`, and optional `scenarios/*.feature`.
   - Use **Tasks** (`T1`, `T2`, ...) inside `tasks.md` (`sdd task start <T#>` / `sdd task done <T#>`) so spend rolls up per task and spec. Classify every task with a type (`Feature`, `Task`, `Bug fix`, `Hotfix`, `Refactor`, `Spike`, `Chore`, `Docs`) using `sdd task add --type <type>`; the line format is `**T1 [Bug fix] [Area]**: title`. Archive completed specs with `sdd archive <ID>`.
   - Every follow-up entry in `spec-changes.md` carries a `Type` line (`Task`, `Bug fix`, `Feature`, ...). Create it with `sdd change <ID> --type <type> --title "..."`.
3. **SPEC & SCENARIOS (`SPEC` -> `SCENARIOS` -> `APPROVE`)**: Complete `spec.md`, `tasks.md`, and required `scenarios/*.feature` with `@<scope>`, `@<surface>`, behavior tags, and `@spec:<ID>`. Resolve every `[NEEDS CLARIFICATION: ...]` marker, then run `node .sdd/core/scripts/sdd.mjs approve`.
4. **TESTS & BUILD (`TESTS` -> `BUILD` -> `VERIFY` -> `DONE`)**: Bind steps in `.sdd/project/bdd/`, implement changes per `constitution.md` and `conventions`, run `conventions.verifyCommands` (or workspace `verifyCommands`), audit the diff with `sdd-reviewer`, run `sdd audit`, and finish with `sdd phase DONE --run-checks`.

## Core Integrations (`.sdd/core/`)

- **MCP Server (`.sdd/core/mcp/server.mjs`)**: 16 `sdd_*` tools (incl. `sdd_focus`, `sdd_archive`, `sdd_sync`), `sdd://` resources (incl. `.feature`, `spec-changes.md`, `verification.json`, `expense-report.md`), and 3 `prompts`.
- **Lifecycle Hooks (`.sdd/core/hooks/`)**: `SessionStart`, `PreToolUse` (globs + `!` negation, workspace guards, optional shell-write guard), `PostToolUse`, `PreInvocation` (budgets, rolling periods, circuit breakers), `PostInvocation`, and `Stop`.
- **Workflows (`.sdd/core/workflows/` & `.sdd/project/workflows/`)**: Stateful declarative workflows with `--input`, `when`, step chaining, parallel command groups, `create`/`status`/`resume`, and project overrides.
- **Plugins, Schemas, IDE & CI**: Core/project plugins with `lifecycleHooks` (`onApprove`, `onPhaseChange`, `onVerify`, `onCiCheck`), JSON Schemas under `.sdd/core/schemas/`, `sdd sync --ide ...`, and `sdd ci-init --provider ... [--git-hooks]`.
