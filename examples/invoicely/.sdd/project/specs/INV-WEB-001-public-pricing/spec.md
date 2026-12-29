# Spec `INV-WEB-001`: `Public Pricing Page`

## 1. Problem Statement & Goals
Show public plan tiers and a monthly/annual toggle.

## 2. Data Model & Persistence Impact
Reads `plans` from the existing database.

## 3. Error Contracts & Validation
No write endpoints.

## 4. Surface & API Contracts
- `GET /pricing` renders the plan catalog.

## 5. Auth & Security Invariants
Public page; no private data.

## 6. Acceptance Criteria
- Prices show in USD with the monthly/annual toggle.
- [NEEDS CLARIFICATION: Should annual prices show a percentage discount badge?]
