# Spec `BILL-WEB-001`: `Pricing Catalog & Public Plan Pages`

- **Status**: `DONE`
- **Owner**: `sdd-architect`
- **Target Budget**: `$12.00` (from `.sdd/project/budget.json`, `specs.BILL-WEB-001.budgetUsd`)

## 1. Problem Statement & Goals

### Problem
Prospective PulseBill customers need a fast, SEO-indexed pricing catalog and individual plan detail pages that accurately reflect monthly and annual pricing in USD and EUR, while product admins need a safe API to publish new plan tiers without duplicate slugs.

### Goals
- Serve public plan listings via `GET /api/plans` with optional `currency` (`USD` | `EUR`) and `interval` (`month` | `year`) filtering.
- Render accessible, SEO-complete marketing pages at `/pricing` and `/pricing/[slug]`, redirecting legacy `/plans` URLs cleanly to `/pricing`.
- Allow admins to create new plan tiers via `POST /api/admin/plans` with strict Zod validation and slug uniqueness enforcement.

### Non-Goals
- Processing checkout sessions or storing payment methods (handled by `BILL-CUS-001`).
- Seat-level proration calculations (tracked in `BILL-CUS-002`).

## 2. Data Model & Persistence Impact

- **Schemas / Tables** (`drizzle/schema/plans.ts`):
  - `plans`: `id` (uuid PK), `slug` (text, unique, not null), `name` (text, not null), `description` (text), `featured` (boolean, default `false`), `active` (boolean, default `true`), `created_at` (timestamptz).
  - `plan_prices`: `id` (uuid PK), `plan_id` (uuid FK -> `plans.id` ON DELETE CASCADE), `currency` (enum `USD` | `EUR`), `interval` (enum `month` | `year`), `unit_amount_cents` (integer, not null), `stripe_price_id` (text, unique).
- **Indexes / Constraints**:
  - Unique index `plans_slug_uidx` on `plans (slug)`.
  - Unique composite index `plan_prices_unique_idx` on `plan_prices (plan_id, currency, interval)`.

## 3. Error Contracts & Validation

- **Validation**:
  - `GET /api/plans` validates `currency` against `z.enum(["USD", "EUR"]).default("USD")` and `interval` against `z.enum(["month", "year"]).default("month")`.
  - `POST /api/admin/plans` validates `slug` (`^[a-z0-9-]+$`), `name`, and non-empty `prices[]` array with positive integer `unitAmountCents`.
- **Error Codes**: Follows `conventions.errorCodePattern` (`^ERR_BILL_[A-Z0-9_]+$`).

| Code | HTTP Status | Trigger Condition |
| :--- | :--- | :--- |
| `ERR_BILL_INVALID_CURRENCY` | 400 | Unsupported `currency` or `interval` query parameter on `GET /api/plans` |
| `ERR_BILL_INVALID_PLAN_INPUT` | 400 | Invalid payload on `POST /api/admin/plans` |
| `ERR_BILL_UNAUTHORIZED` | 401 | Missing session on `POST /api/admin/plans` |
| `ERR_BILL_FORBIDDEN` | 403 | Non-admin user calling `POST /api/admin/plans` |
| `ERR_BILL_PLAN_NOT_FOUND` | 404 | Unknown plan slug on `GET /api/plans/[slug]` |
| `ERR_BILL_PLAN_SLUG_EXISTS` | 409 | Duplicate `slug` supplied to `POST /api/admin/plans` |

## 4. Auth & Access Control

| Operation | Surface / Route | Auth Requirement | Allowed Roles |
| :--- | :--- | :--- | :--- |
| List public plans | `GET /api/plans` | None (public) | Anonymous, Customer, Admin |
| Get plan details | `GET /api/plans/[slug]` | None (public) | Anonymous, Customer, Admin |
| View pricing pages | `GET /pricing`, `GET /pricing/[slug]` | None (public) | Anonymous, Customer, Admin |
| Create plan tier | `POST /api/admin/plans` | Session + RBAC | Admin |

## 5. Architecture & Implementation Plan

- `drizzle/schema/plans.ts` & `drizzle/migrations/0001_plans.sql`: Plan catalog tables and uniqueness indexes.
- `src/lib/validation/plans.ts`: Zod schemas for public query params and admin plan creation.
- `src/repositories/planRepository.ts`: Drizzle queries for active plans and price lookup.
- `src/services/planService.ts`: Domain filtering, annual discount calculation, and `ERR_BILL_*` mapping.
- `src/app/api/plans/route.ts` & `src/app/api/plans/[slug]/route.ts`: Public REST endpoints.
- `src/app/api/admin/plans/route.ts`: Admin-protected plan creation endpoint.
- `src/app/(marketing)/pricing/page.tsx` & `src/app/(marketing)/pricing/[slug]/page.tsx`: Accessible SEO pages with canonical metadata, JSON-LD `Product`/`Offer` markup, and legacy `/plans` redirect in `next.config.ts`.

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/api.feature` | Listing active plans in EUR for annual billing succeeds | `@web @api @happy-path @spec:BILL-WEB-001` |
| `scenarios/api.feature` | Unsupported currency query parameter returns validation error | `@web @api @validation @spec:BILL-WEB-001` |
| `scenarios/api.feature` | Requesting an unknown plan slug returns 404 | `@web @api @not-found @spec:BILL-WEB-001` |
| `scenarios/api.feature` | Admin creating a plan with a duplicate slug receives 409 conflict | `@web @admin @api @conflict @spec:BILL-WEB-001` |
| `scenarios/ui.feature` | Pricing overview page renders heading, CTAs, and footer | `@web @ui @happy-path @spec:BILL-WEB-001` |
| `scenarios/ui.feature` | Individual plan detail pages render for every public tier | `@web @ui @happy-path @spec:BILL-WEB-001` |
| `scenarios/ui.feature` | Unknown plan slug displays not-found UI state | `@web @ui @not-found @spec:BILL-WEB-001` |
| `scenarios/a11y.feature` | Pricing page exposes main landmark, single H1, and image alt attributes | `@web @ui @a11y @happy-path @spec:BILL-WEB-001` |
| `scenarios/a11y.feature` | Keyboard Tab navigation moves focus to an interactive element on pricing | `@web @ui @a11y @happy-path @spec:BILL-WEB-001` |
| `scenarios/a11y.feature` | Empty Enterprise inquiry submission shows visible validation feedback | `@web @ui @a11y @validation @spec:BILL-WEB-001` |
| `scenarios/seo.feature` | Pricing page emits title, meta description, canonical link, and JSON-LD | `@web @ui @seo @happy-path @spec:BILL-WEB-001` |
| `scenarios/seo.feature` | Legacy plans URL redirects cleanly to canonical pricing route | `@web @ui @seo @happy-path @spec:BILL-WEB-001` |
| `scenarios/seo.feature` | Unknown pricing slug renders not-found state cleanly | `@web @ui @seo @not-found @spec:BILL-WEB-001` |

## 7. Open Questions & Clarifications

None. *(Change #1 annual/EUR pricing clarifications were resolved prior to re-approval.)*
