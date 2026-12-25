# Tasks — `BILL-CUS-002`: `Workspace Seat Allocation & Mid-Cycle Proration`

Resolve the `[NEEDS CLARIFICATION]` markers in `spec.md` and run `sdd approve` before starting `T1`.

- [ ] **T1 [DB / Schema]**: Define `workspace_seats` Drizzle schema and partial unique email index
- [ ] **T2 [API / Validation]**: Implement `POST /api/team/seats` and `DELETE /api/team/seats/[id]` with Zod validation and `ERR_BILL_*` codes (`scenarios/api.feature`)
- [ ] **T3 [Service / Logic]**: Implement Stripe subscription item quantity sync and finalized proration/overage policy
- [ ] **T4 [Review & Verify]**: Run `sdd-reviewer` audit against `.sdd/project/constitution.md`, verify scenarios, run `conventions.verifyCommands`, and finish with `sdd phase DONE`
