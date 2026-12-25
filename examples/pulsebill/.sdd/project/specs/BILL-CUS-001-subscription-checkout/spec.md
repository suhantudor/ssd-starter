# Spec `BILL-CUS-001`: `Subscription Checkout, Billing Profile & Stripe Webhooks`

- **Status**: `DONE`
- **Owner**: `sdd-architect`
- **Target Budget**: `$18.00` (from `.sdd/project/budget.json`, `specs.BILL-CUS-001.budgetUsd`)

## 1. Problem Statement & Goals

### Problem
Authenticated workspace owners need to subscribe to a plan via Stripe Checkout, update their persisted billing email, and view their own invoices — while PulseBill must strictly isolate tenant data, block non-admins from refund endpoints, and reconcile Stripe webhooks idempotently.

### Goals
- Create Stripe Checkout sessions via `POST /api/subscriptions/checkout` with Zod validation and duplicate active subscription conflict checks.
- Provide the customer `/billing` dashboard and invoice detail views with stateful billing email updates persisted across reloads.
- Enforce strict auth, RBAC, and tenant isolation across `/api/customer/**` and `/api/admin/**` routes (never leaking `sk_live_` keys).
- Verify `stripe-signature` HMAC signatures on `POST /api/webhooks/stripe` using the raw request body and guarantee idempotent processing via `webhook_events.provider_event_id`.

### Non-Goals
- Outbound dunning email/Slack retry alerts (covered by `BILL-ADM-001`).
- Team seat invitations and overage proration (drafted in `BILL-CUS-002`).

## 2. Data Model & Persistence Impact

- **Schemas / Tables** (`drizzle/schema/billing.ts`):
  - `subscriptions`: `id` (uuid PK), `workspace_id` (uuid, unique active partial index, not null), `plan_id` (uuid FK -> `plans.id`), `stripe_subscription_id` (text, unique), `status` (enum `trialing` | `active` | `past_due` | `canceled`), `billing_email` (text, not null), `updated_at` (timestamptz).
  - `invoices`: `id` (uuid PK), `workspace_id` (uuid, indexed, not null), `subscription_id` (uuid FK -> `subscriptions.id`), `stripe_invoice_id` (text, unique), `amount_cents` (integer, not null), `currency` (enum `USD` | `EUR`), `status` (enum `open` | `paid` | `void`).
  - `webhook_events`: `id` (uuid PK), `provider` (text, default `stripe`), `provider_event_id` (text, unique, not null), `event_type` (text, not null), `processed_at` (timestamptz).
- **Indexes / Constraints**:
  - Unique partial index `subscriptions_active_workspace_uidx` on `subscriptions (workspace_id) WHERE status IN ('trialing', 'active')`.
  - Unique index `webhook_events_provider_event_uidx` on `webhook_events (provider_event_id)`.

## 3. Error Contracts & Validation

- **Validation**:
  - `POST /api/subscriptions/checkout` requires valid UUID `planId`, `currency` (`USD` | `EUR`), and `interval` (`month` | `year`).
  - Billing email updates require a valid non-empty email address.
  - `POST /api/webhooks/stripe` rejects missing or invalid `stripe-signature` headers before parsing JSON.
- **Error Codes**: Follows `conventions.errorCodePattern` (`^ERR_BILL_[A-Z0-9_]+$`).

| Code | HTTP Status | Trigger Condition |
| :--- | :--- | :--- |
| `ERR_BILL_INVALID_CHECKOUT_INPUT` | 400 | Missing or malformed checkout parameters |
| `ERR_BILL_WEBHOOK_SIGNATURE_INVALID` | 400 | Missing or invalid `stripe-signature` header on raw body |
| `ERR_BILL_UNAUTHORIZED` | 401 | Unauthenticated request to `/api/customer/**` or `/api/admin/**` |
| `ERR_BILL_FORBIDDEN` | 403 | Customer role attempting admin refund or cross-tenant invoice read |
| `ERR_BILL_INVOICE_NOT_FOUND` | 404 | Unknown invoice ID for the authenticated workspace |
| `ERR_BILL_SUBSCRIPTION_EXISTS` | 409 | Workspace already has an active or trialing subscription |

## 4. Auth & Access Control

| Operation | Surface / Route | Auth Requirement | Allowed Roles |
| :--- | :--- | :--- | :--- |
| Start checkout session | `POST /api/subscriptions/checkout` | Session required | Customer (owner), Admin |
| List own subscriptions | `GET /api/customer/subscriptions` | Session + tenant scope | Customer (owner), Admin |
| Read own invoice | `GET /api/customer/invoices/[id]` | Session + tenant scope | Customer (own workspace only), Admin |
| Issue refund | `POST /api/admin/subscriptions/[id]/refund` | Session + RBAC | Admin only |
| Manage billing email | `GET /billing` | Session required | Customer (owner), Admin |
| Receive Stripe event | `POST /api/webhooks/stripe` | HMAC `stripe-signature` | Stripe webhook sender |

## 5. Architecture & Implementation Plan

- `drizzle/schema/billing.ts` & `drizzle/migrations/0002_billing.sql`: `subscriptions`, `invoices`, `webhook_events` tables and partial uniqueness index.
- `src/lib/auth/guards.ts`: `requireSession`, `requireRole`, and `assertWorkspaceAccess` (listed in `guard.strictPaths`).
- `src/lib/validation/billing.ts`: Zod schemas for checkout and billing email mutations.
- `src/repositories/billingRepository.ts`: Tenant-scoped queries and transactional webhook event insert.
- `src/services/subscriptionService.ts`: Checkout orchestration, duplicate checks, and secret-redacted error mapping.
- `src/app/api/subscriptions/checkout/route.ts`: Checkout session endpoint.
- `src/app/api/customer/subscriptions/route.ts` & `src/app/api/customer/invoices/[id]/route.ts`: Tenant-scoped customer endpoints.
- `src/app/api/admin/subscriptions/[id]/refund/route.ts`: Admin-only refund endpoint.
- `src/app/api/webhooks/stripe/route.ts`: Raw-body HMAC verification and idempotent event dispatch (listed in `guard.strictPaths`).
- `src/app/(app)/billing/page.tsx` & `src/app/(app)/billing/invoices/[id]/page.tsx`: Billing dashboard and invoice view.

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/api.feature` | Creating a checkout session returns a Stripe checkout URL | `@web @customer @api @happy-path @spec:BILL-CUS-001` |
| `scenarios/api.feature` | Empty checkout request payload is rejected with validation error | `@web @customer @api @validation @spec:BILL-CUS-001` |
| `scenarios/api.feature` | Starting checkout with an active subscription returns 409 conflict | `@web @customer @api @conflict @spec:BILL-CUS-001` |
| `scenarios/api.feature` | Requesting a missing customer invoice returns 404 | `@web @customer @api @not-found @spec:BILL-CUS-001` |
| `scenarios/ui.feature` | Billing dashboard renders current plan heading and email action | `@web @customer @ui @happy-path @spec:BILL-CUS-001` |
| `scenarios/ui.feature` | Missing invoice detail page displays not-found UI state | `@web @customer @ui @not-found @spec:BILL-CUS-001` |
| `scenarios/flows.feature` | Customer updates billing email and change persists after reload | `@web @customer @ui @flow @happy-path @spec:BILL-CUS-001` |
| `scenarios/flows.feature` | Blank billing email submission shows validation feedback without saving | `@web @customer @ui @flow @validation @spec:BILL-CUS-001` |
| `scenarios/security.feature` | Unauthenticated request to customer subscriptions is rejected | `@web @customer @api @security @auth @spec:BILL-CUS-001` |
| `scenarios/security.feature` | Customer role cannot issue privileged admin refund | `@web @admin @api @security @auth @spec:BILL-CUS-001` |
| `scenarios/security.feature` | Customer cannot read another tenant's invoice record | `@web @customer @api @security @auth @spec:BILL-CUS-001` |
| `scenarios/security.feature` | Checkout error response never exposes Stripe live secret keys | `@web @customer @api @security @spec:BILL-CUS-001` |
| `scenarios/webhooks.feature` | Unsigned Stripe webhook request is rejected with 400 | `@web @api @webhook @security @spec:BILL-CUS-001` |
| `scenarios/webhooks.feature` | Validly signed Stripe invoice.paid webhook is processed | `@web @api @webhook @happy-path @spec:BILL-CUS-001` |
| `scenarios/webhooks.feature` | Duplicate Stripe webhook delivery is handled idempotently | `@web @api @webhook @conflict @spec:BILL-CUS-001` |

## 7. Open Questions & Clarifications

None.
