# Tasks — `BILL-ADM-001`: `Billing Ops Alerts, Outbound Integrations & CLI Reconcile`

Break the approved spec into small, dependency-ordered slices tied to files and executable scenarios.

- [x] **T1 [DB / Schema]**: Add `dunning_notifications` Drizzle schema, migration, and `idempotency_key` unique index
- [x] **T2 [API / Validation]**: Implement `/api/admin/dunning/alerts` routes, Zod schemas, and `ERR_BILL_*` error codes (`scenarios/api.feature`)
- [ ] **T3 [Service / Logic]**: Finish `src/services/dunningService.ts` and `src/integrations/notifications.ts` idempotent dispatch with secret-safe outage handling (`scenarios/integrations.feature`)
- [ ] **T4 [CLI / Ops]**: Implement `scripts/reconcile-invoices.mjs` with `--dry-run`, `--since`, and strict flag validation (`scenarios/cli.feature`)
- [ ] **T5 [Review & Verify]**: Run `sdd-reviewer` audit against `.sdd/project/constitution.md`, execute BDD suite, run `conventions.verifyCommands`, and finish with `sdd phase DONE`
