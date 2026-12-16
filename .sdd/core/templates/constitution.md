# Project Constitution — `<Project Name>`

> **Phase 0 Immutable Guardrails**: Read this file before authoring any `spec.md`, opening a `sdd change`, or reviewing an implementation diff.

## 1. Stack & Runtime Constraints
- **Languages**: <Languages>
- Document runtime environment, database dialect constraints, and deployment targets here.
- Never introduce unapproved build tools, test frameworks, or incompatible SQL/API idioms.

## 2. Security & Auth Invariants
- Every protected API route and server action MUST enforce authentication and role checks at entry.
- Never return secrets, internal source code, or cross-tenant records to unauthenticated or unauthorized callers.
- Validate all external webhooks by signature before processing side effects and enforce idempotency.

## 3. Error & Validation Contracts
- Validate all untrusted inputs with explicit schemas before business logic runs.
- Error codes MUST match `conventions.errorCodePattern` configured in `.sdd/project/config.json`.

## 4. Testing Boundaries
- Keep specification, BDD, and SDD unit tests strictly organized per project conventions (`.sdd/project/`).
- Every happy path MUST pair with negative/edge contracts (`@validation`, `@auth`, `@not-found`, `@conflict`, `@security`).

## 5. Code Quality & Verification Gates
- Resolve every `[NEEDS CLARIFICATION: ...]` marker before running `sdd approve`.
- Run all configured `conventions.verifyCommands`, BDD suites, `sdd audit`, and `sdd coverage` before `phase DONE`.
