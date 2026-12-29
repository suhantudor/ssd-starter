# Spec `INV-FND-002`: `Backend Shell & Auth`

## 1. Problem Statement & Goals
Provide the API error envelope, `/api/health`, and session/role guards used by all feature specs.

## 2. Data Model & Persistence Impact
No new tables.

## 3. Error Contracts & Validation
Errors use `{ "success": false, "error": { "code": "ERR_INV_...", "message": "..." } }`.
`ERR_INV_UNAUTHORIZED` (401), `ERR_INV_FORBIDDEN` (403).

## 4. Surface & API Contracts
- `GET /api/health` returns `200 { "ok": true }`.

## 5. Auth & Security Invariants
Role checks run at the route entry point.

## 6. Acceptance Criteria
- Health returns 200 without auth.
- Protected routes reject missing sessions with 401.
