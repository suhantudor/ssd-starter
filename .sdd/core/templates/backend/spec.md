# Spec `<ID>`: `<Feature Title>`

- **Status**: `SPEC` | `SCENARIOS` | `TESTS` | `BUILD` | `VERIFY` | `DONE`
- **Type**: `foundation`
- **Domain**: `foundation`
- **Owner**: Backend / Platform
- **Target Budget**: From `.sdd/project/budget.json` (`specs.<ID>.budgetUsd` or `defaults.budgetUsd`)

> **Scope Boundary**: This spec owns the shared backend platform shell only (server bootstrap, global middleware, auth/session plumbing, error envelope, rate limiting, and `/health` probes). Feature-specific endpoints, domain services, and webhooks belong in their owning vertical domain specs.

## 1. Runtime & Server Bootstrap

- Entrypoint, server lifecycle, graceful shutdown, CORS policy, body size limits, and API versioning prefix.

## 2. Global Middleware & Auth Shell

- Authentication/session resolution, authorization helper conventions, request-ID propagation, and CSRF protection.

## 3. Error Envelope & Structured Logging

- Consistent error response envelope following `conventions.errorCodePattern` in `.sdd/project/config.json`.
- Structured request/error logging with secret and PII redaction.

## 4. Rate Limiting & Health Probes

- Baseline rate-limiting/throttling strategy and `/health` / `/ready` probe contracts.

## 5. Owned Files

<Owned Files>

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/api.feature` | Backend health and error envelope contracts | `@web @api @happy-path @spec:<ID>` |
| `scenarios/security.feature` | Auth, RBAC, and tenant isolation boundaries | `@web @api @security @spec:<ID>` |

## 7. Open Questions & Clarifications

None. *(While drafting, mark open questions with `` `[NEEDS CLARIFICATION: <question>]` `` — `sdd approve` blocks until every marker is resolved.)*
