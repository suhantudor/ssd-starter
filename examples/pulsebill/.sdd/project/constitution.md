# Project Constitution — `pulsebill`

> **Phase 0 Immutable Guardrails**: Read this file before authoring any `spec.md`, opening a `sdd change`, or reviewing an implementation diff.

## 1. Stack & Runtime Constraints
- **Languages**: TypeScript (`ts`, strict mode enabled)
- **Runtime & Framework**: Next.js 15 App Router on Node.js 20+ with PostgreSQL and Drizzle ORM.
- **External SDKs**: Stripe SDK for billing/checkout/webhooks, Resend for transactional email, Slack Incoming Webhooks for operator alerts.
- Never introduce unapproved build tools, test frameworks, or incompatible SQL/API idioms.

## 2. Security & Auth Invariants
- Every protected API route under `/api/customer/**` and `/api/admin/**` MUST enforce authentication and role checks at entry (`requireSession`, `requireRole("admin")`).
- Every customer query MUST scope rows by `workspace_id` derived from the verified session — never trust a client-supplied tenant ID.
- Never return secrets (`sk_live_*`, `re_live_*`, webhook signing secrets), internal stack traces, or cross-tenant records to unauthenticated or unauthorized callers.
- All inbound Stripe webhooks MUST verify the `stripe-signature` HMAC header against the raw request body before processing side effects and persist `provider_event_id` for idempotency.
- Paths listed in `guard.strictPaths` (`src/lib/auth/`, `src/app/api/webhooks/`) block unapproved or drifted edits even while the repository runs in `advisory` mode.

## 3. Error & Validation Contracts
- Validate all untrusted HTTP inputs (query params, path params, JSON bodies) and CLI flags with explicit Zod schemas before business logic runs.
- Error responses use a consistent JSON envelope (`{ "success": false, "error": { "code": "ERR_BILL_...", "message": "..." } }`).
- Error codes MUST match `conventions.errorCodePattern` (`^ERR_BILL_[A-Z0-9_]+$`) configured in `.sdd/project/config.json`.

## 4. Testing Boundaries
- Keep specification, BDD step bindings, and generated reports strictly organized under `.sdd/project/` and runtime artifacts under `.sdd/.cache/`.
- Every `.feature` file must use configured project scopes (`@web`, `@customer`, `@admin`), a surface tag (`@api`, `@ui`, `@flow`, `@a11y`, `@seo`, `@security`, `@webhook`, `@integration`, `@cli`), a behavior tag, and `@spec:<ID>`.
- Every `@happy-path` MUST pair with negative/edge contracts (`@validation`, `@auth`, `@not-found`, `@conflict`, `@security`).

## 5. Code Quality & Verification Gates
- Resolve every `[NEEDS CLARIFICATION: ...]` marker before running `sdd approve`.
- Never edit `spec.md` or `scenarios/*.feature` after approval without re-running `sdd approve`.
- Run all configured `conventions.verifyCommands` (`npx tsc --noEmit`, `npm run lint`, `npm test`), the `playwright-bdd` suite, `sdd audit`, and `sdd coverage` before `phase DONE`.
