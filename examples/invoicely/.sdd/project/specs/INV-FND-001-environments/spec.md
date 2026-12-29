# Spec `INV-FND-001`: `Environments & Runtime Config`

## 1. Problem Statement & Goals
Validate required environment variables at startup and fail fast with a clear error.

## 2. Data Model & Persistence Impact
No database changes. Reads `process.env`.

## 3. Error Contracts & Validation
Error code `ERR_INV_INVALID_ENV` when a required variable is missing.

## 4. Surface & API Contracts
No routes. Startup validation only.

## 5. Auth & Security Invariants
Secrets are never logged.

## 6. Acceptance Criteria
- Missing `DATABASE_URL` stops startup with `ERR_INV_INVALID_ENV`.
- Secrets are redacted in logs.
