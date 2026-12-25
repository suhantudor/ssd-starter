# Spec `BILL-CUS-002`: `Workspace Seat Allocation & Mid-Cycle Proration`

- **Status**: `SPEC`
- **Owner**: `sdd-architect`
- **Target Budget**: `$10.00` (from `.sdd/project/budget.json`, `specs.BILL-CUS-002.budgetUsd`)

## 1. Problem Statement & Goals

### Problem
Workspace admins on PulseBill Growth and Enterprise plans need to invite and revoke team seats mid-cycle while keeping billed seat counts synchronized with Stripe subscription item quantities.

### Goals
- Allow workspace admins to invite a new seat via `POST /api/team/seats` and revoke a seat via `DELETE /api/team/seats/[id]`.
- Keep local `workspace_seats` count consistent with Stripe subscription quantity updates.

### Non-Goals
- SSO / SAML group provisioning (future spec).
- Custom Enterprise contract billing schedules outside Stripe.

## 2. Data Model & Persistence Impact

- **Schemas / Tables** (`drizzle/schema/seats.ts`):
  - `workspace_seats`: `id` (uuid PK), `workspace_id` (uuid, indexed, not null), `email` (text, not null), `role` (enum `member` | `admin`), `status` (enum `invited` | `active` | `revoked`), `created_at` (timestamptz).
- **Indexes / Constraints**:
  - Unique partial index `workspace_seats_active_email_uidx` on `workspace_seats (workspace_id, email) WHERE status != 'revoked'`.

## 3. Error Contracts & Validation

- **Validation**:
  - `POST /api/team/seats` validates `email` (Zod `.email()`) and `role` (`member` | `admin`).
- **Error Codes**: Follows `conventions.errorCodePattern` (`^ERR_BILL_[A-Z0-9_]+$`).

| Code | HTTP Status | Trigger Condition |
| :--- | :--- | :--- |
| `ERR_BILL_INVALID_SEAT_INPUT` | 400 | Missing or malformed seat invitation email/role |
| `ERR_BILL_UNAUTHORIZED` | 401 | Unauthenticated caller |
| `ERR_BILL_FORBIDDEN` | 403 | Non-admin workspace member attempting to invite/revoke seats |
| `ERR_BILL_SEAT_LIMIT_REACHED` | 409 | Pending policy decision (see Section 7) |

## 4. Auth & Access Control

| Operation | Surface / Route | Auth Requirement | Allowed Roles |
| :--- | :--- | :--- | :--- |
| Invite team seat | `POST /api/team/seats` | Session + workspace scope | Workspace Admin |
| Revoke team seat | `DELETE /api/team/seats/[id]` | Session + workspace scope | Workspace Admin |

## 5. Architecture & Implementation Plan

- `drizzle/schema/seats.ts`: Seat allocation table and partial unique index.
- `src/lib/validation/seats.ts`: Zod invitation payload schema.
- `src/services/seatService.ts`: Seat limit checks and Stripe subscription quantity sync.
- `src/app/api/team/seats/route.ts` & `src/app/api/team/seats/[id]/route.ts`: Admin seat endpoints.

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/api.feature` | Workspace admin invites a new team seat successfully | `@web @customer @api @happy-path @spec:BILL-CUS-002` |
| `scenarios/api.feature` | Invalid seat invitation email is rejected with 400 | `@web @customer @api @validation @spec:BILL-CUS-002` |
| `scenarios/api.feature` | Inviting a seat beyond the plan limit returns 409 conflict | `@web @customer @api @conflict @spec:BILL-CUS-002` |

## 7. Open Questions & Clarifications

- [NEEDS CLARIFICATION: Should removing a seat mid-cycle issue an immediate Stripe credit note or apply proration on the next invoice?]
- [NEEDS CLARIFICATION: Can workspace admins invite seats above the plan soft limit with overage billing, or should POST /api/team/seats return 409 ERR_BILL_SEAT_LIMIT_REACHED?]
