# Spec `BILL-FND-001`: `Environments & Runtime Config`

- **Status**: `DONE`
- **Type**: `foundation`
- **Domain**: `foundation`
- **Owner**: Platform / Engineering
- **Target Budget**: `$10.00` (from `.sdd/project/budget.json`, `specs.BILL-FND-001.budgetUsd`)

> **Scope Boundary**: This spec owns the environment matrix, validation schema, secret-handling policy, and runtime config plumbing. Feature-specific env vars or flags are declared and referenced inside their owning vertical domain specs.

## 1. Environment Matrix

| Environment | Purpose | Config Source | Deployment Target |
| :--- | :--- | :--- | :--- |
| `local` | Local development | `.env.local` (gitignored) | Developer machine |
| `staging` | Pre-production verification | Secret manager / CI env | Staging environment |
| `production` | Live traffic | Secret manager / runtime env | Production environment |

## 2. Required & Optional Variables Schema

| Variable | Required | Secret | Format / Validation | Default |
| :--- | :--- | :--- | :--- | :--- |
| `NODE_ENV` | Yes | No | `development` \| `test` \| `production` | `development` |
| `DATABASE_URL` | Conditional | Yes | Valid connection URI | — |

## 3. Secrets & Redaction Policy

- Never commit plaintext secrets (`.env`, API keys, private keys, service-account JSON) to version control.
- Validate required variables at startup and fail fast with diagnostics naming the key only — never the value.
- Redact secret values from structured logs, error envelopes, and CI artifacts.

## 4. Feature Flags & Runtime Config

- Document runtime configuration flags, kill switches, and environment-parity rules.

## 5. Owned Files

- `.env.example`
- `src/env.ts`

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/environments.feature` | Valid environment configuration loads across target environments | `@web @env @happy-path @spec:BILL-FND-001` |
| `scenarios/environments.feature` | Missing or malformed required environment variable fails fast at startup | `@web @env @validation @spec:BILL-FND-001` |
| `scenarios/environments.feature` | Secret values are redacted from logs and error responses | `@web @env @security @spec:BILL-FND-001` |

## 7. Open Questions & Clarifications

None. *(While drafting, mark open questions with `` `[NEEDS CLARIFICATION: <question>]` `` — `sdd approve` blocks until every marker is resolved.)*
