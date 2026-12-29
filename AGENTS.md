<!-- BEGIN:sdd-rules -->
# SDD Workflow (MANDATORY)

This project uses Spec-Driven Development in `.sdd/`. Before ANY code, UI, config, or schema change, including small fixes:

1. Read `.sdd/project/constitution.md`, `.sdd/project/config.json`, and `.sdd/project/context-map.md`.
2. Find the owning spec: run `yarn sdd explain <path-or-route>` or search `.sdd/project/specs/`. Read that spec's `spec.md` and `tasks.md`.
3. If the request belongs to an existing spec, ask the user to confirm tracking it under that spec before editing code. If it matches no spec, ask whether to create a new spec or stay ad-hoc.
4. When behavior changes, update the spec files and scenarios in `.sdd/project/specs/<spec>/` too. Classify tasks and changes with `--type task|bugfix|feature|hotfix|refactor|spike|chore|docs` (written as `- **Type**: ...` in `spec-changes.md` and `[Type]` in task lines).
5. Run the checks in `.sdd/project/constitution.md` section 5 before calling the work done.

Order is strict: update the SDD spec, tasks, and scenarios FIRST, get the user's confirmation, and only then change application code. Never edit `src/` or `drizzle/` before the SDD files describe the change.

Never skip SDD because a change looks small or urgent. A change that skips SDD is incomplete.
<!-- END:sdd-rules -->
