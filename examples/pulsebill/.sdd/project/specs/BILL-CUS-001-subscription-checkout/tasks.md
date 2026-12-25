# Tasks — `BILL-CUS-001`: `Subscription Checkout, Billing Profile & Stripe Webhooks`

Break the approved spec into small, dependency-ordered slices tied to files and executable scenarios.

- [x] **T1 [DB / Schema]**: Define `subscriptions`, `invoices`, and `webhook_events` Drizzle schemas and partial uniqueness indexes
- [x] **T2 [Auth / Security]**: Implement `requireSession`, `requireRole`, and `assertWorkspaceAccess` guards under `src/lib/auth/` (`scenarios/security.feature`)
- [x] **T3 [API / Validation]**: Implement checkout, customer subscription/invoice, and admin refund routes with Zod schemas and `ERR_BILL_*` codes (`scenarios/api.feature`)
- [x] **T4 [Webhooks]**: Implement raw-body `stripe-signature` verification and idempotent event handling in `src/app/api/webhooks/stripe/route.ts` (`scenarios/webhooks.feature`)
- [x] **T5 [UI / Flow]**: Implement `/billing` dashboard, invoice detail page, and persisted billing email flow (`scenarios/ui.feature`, `scenarios/flows.feature`)
- [x] **T6 [Review & Verify]**: Run `sdd-qa` BDD execution, `sdd-reviewer` security audit against `.sdd/project/constitution.md`, `conventions.verifyCommands`, and finish with `sdd phase DONE`
