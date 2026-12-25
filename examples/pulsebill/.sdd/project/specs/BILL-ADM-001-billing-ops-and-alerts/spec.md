# Spec `BILL-ADM-001`: `Billing Ops Alerts, Outbound Integrations & CLI Reconcile`

- **Status**: `BUILD`
- **Owner**: `sdd-architect`
- **Target Budget**: `$15.00` (from `.sdd/project/budget.json`, `specs.BILL-ADM-001.budgetUsd`)

## 1. Problem Statement & Goals

### Problem
When Stripe invoice charges fail, finance operators need automated dunning notifications sent via Resend (email) and Slack, plus an idempotent CLI reconciliation script to detect drift between local `invoices` and Stripe's ledger without double-sending alerts.

### Goals
- Expose admin dunning alert listing, lookup, and manual retry endpoints under `/api/admin/dunning/alerts`.
- Dispatch outbound Resend/Slack alerts via `/api/integrations/dunning-notify` with idempotency keys (`x-idempotency-key`), input validation, and secret-safe degradation on upstream outages.
- Provide an idempotent CLI reconciliation tool (`node scripts/reconcile-invoices.mjs`) supporting `--dry-run`, `--since`, and strict flag validation.

### Non-Goals
- Customer-facing in-app notification banners.
- Automated subscription cancellation policies after failed retries.

## 2. Data Model & Persistence Impact

- **Schemas / Tables** (`drizzle/schema/dunning.ts`):
  - `dunning_notifications`: `id` (uuid PK), `invoice_id` (uuid FK -> `invoices.id`), `channel` (enum `email` | `slack`), `recipient` (text, not null), `idempotency_key` (text, unique, not null), `dispatch_id` (text), `status` (enum `pending` | `sent` | `failed`), `last_error` (text), `sent_at` (timestamptz).
- **Indexes / Constraints**:
  - Unique index `dunning_notifications_idem_uidx` on `dunning_notifications (idempotency_key)`.
  - Index `dunning_notifications_status_idx` on `dunning_notifications (status, sent_at)`.

## 3. Error Contracts & Validation

- **Validation**:
  - Alert retry and outbound integration routes validate `channel` (`email` | `slack`), `recipient` format, and `invoiceId` UUID before making any outbound HTTP call.
  - `scripts/reconcile-invoices.mjs` rejects unknown CLI flags with exit code `1` and an explanatory error message on stderr.
- **Error Codes**: Follows `conventions.errorCodePattern` (`^ERR_BILL_[A-Z0-9_]+$`).

| Code | HTTP Status | Trigger Condition |
| :--- | :--- | :--- |
| `ERR_BILL_INVALID_ALERT_INPUT` | 400 | Invalid retry or integration payload (checked before upstream call) |
| `ERR_BILL_UNAUTHORIZED` | 401 | Missing session on admin or integration endpoints |
| `ERR_BILL_FORBIDDEN` | 403 | Non-admin user calling `/api/admin/dunning/**` |
| `ERR_BILL_ALERT_NOT_FOUND` | 404 | Unknown alert ID on `GET /api/admin/dunning/alerts/[id]` |
| `ERR_BILL_UPSTREAM_UNAVAILABLE` | 502 | Resend or Slack timeout/5xx; response omits API keys |

## 4. Auth & Access Control

| Operation | Surface / Route | Auth Requirement | Allowed Roles |
| :--- | :--- | :--- | :--- |
| List dunning alerts | `GET /api/admin/dunning/alerts` | Session + RBAC | Admin |
| Get alert detail | `GET /api/admin/dunning/alerts/[id]` | Session + RBAC | Admin |
| Retry failed alert | `POST /api/admin/dunning/alerts/retry` | Session + RBAC | Admin |
| Outbound dispatch | `POST /api/integrations/dunning-notify` | Session + RBAC + `x-idempotency-key` | Admin / internal service |
| Provider health check | `GET /api/integrations/dunning-notify/health` | Session + RBAC | Admin |
| CLI reconciliation | `node scripts/reconcile-invoices.mjs` | Local env (`STRIPE_SECRET_KEY`) | Platform operator |

## 5. Architecture & Implementation Plan

- `drizzle/schema/dunning.ts` & `drizzle/migrations/0003_dunning.sql`: `dunning_notifications` table and uniqueness index.
- `src/lib/validation/dunning.ts`: Zod schemas for alert retries and outbound integration payloads.
- `src/integrations/notifications.ts`: Resend email and Slack webhook clients with timeout handling and secret redaction.
- `src/services/dunningService.ts`: Active task `T3` — orchestrates idempotent dispatch and retry backoff.
- `src/app/api/admin/dunning/alerts/route.ts`, `[id]/route.ts`, and `retry/route.ts`: Admin alert APIs.
- `src/app/api/integrations/dunning-notify/route.ts` and `health/route.ts`: Outbound integration wrapper endpoints.
- `scripts/reconcile-invoices.mjs`: Dry-run-capable, idempotent CLI reconciliation script.

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/api.feature` | Admin listing dunning alerts returns alert array | `@web @admin @api @happy-path @spec:BILL-ADM-001` |
| `scenarios/api.feature` | Invalid alert retry payload is rejected with validation error | `@web @admin @api @validation @spec:BILL-ADM-001` |
| `scenarios/api.feature` | Requesting a missing dunning alert returns 404 | `@web @admin @api @not-found @spec:BILL-ADM-001` |
| `scenarios/integrations.feature` | Outbound dunning notification succeeds with dispatch header | `@web @admin @api @integration @happy-path @spec:BILL-ADM-001` |
| `scenarios/integrations.feature` | Invalid notification parameters are rejected before calling upstream | `@web @admin @api @integration @validation @spec:BILL-ADM-001` |
| `scenarios/integrations.feature` | Upstream provider timeout degrades safely without exposing keys | `@web @admin @api @integration @security @spec:BILL-ADM-001` |
| `scenarios/cli.feature` | Reconciliation script completes in dry-run mode | `@web @cli @happy-path @spec:BILL-ADM-001` |
| `scenarios/cli.feature` | Reconciliation script supports idempotent re-run with date filter | `@web @cli @happy-path @spec:BILL-ADM-001` |
| `scenarios/cli.feature` | Unknown CLI flag fails with non-zero exit code and error message | `@web @cli @validation @spec:BILL-ADM-001` |

## 7. Open Questions & Clarifications

None.
