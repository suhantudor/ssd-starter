# Spec `<ID>`: `<Feature Title>`

- **Status**: `SPEC` | `SCENARIOS` | `TESTS` | `BUILD` | `VERIFY` | `DONE`
- **Owner**: `<Author / Agent>`
- **Target Budget**: `\$5.00` (from `.sdd/project/config.json`)

## 1. Problem Statement & Goals

### Problem
Describe the problem being solved.

### Goals
- Goal 1
- Goal 2

### Non-Goals
- Explicit out-of-scope item

## 2. Data Model & Persistence Impact

- **Schemas / Tables**: List schema changes or migrations
- **Indexes / Constraints**: Document uniqueness and cascade rules

## 3. Error Contracts & Validation

- **Validation**: Describe input validation rules
- **Error Codes**: Follow `conventions.errorCodePattern` from `.sdd/project/config.json`

| Code | HTTP Status | Trigger Condition |
| :--- | :--- | :--- |
| `...` | 400 | Validation error |
| `...` | 409 | Conflict / duplicate |
| `...` | 401/403 | Unauthorized / forbidden |
| `...` | 404 | Not found |

## 4. Auth & Access Control

| Operation | Surface / Route | Auth Requirement | Allowed Roles |
| :--- | :--- | :--- | :--- |
| ... | ... | ... | ... |

## 5. Architecture & Implementation Plan

List files/layers to create or modify according to `.sdd/project/config.json` `conventions`.
- **Unit / Integration Tests**: Cover pure service, validation, mapper, and error-mapping logic with fast unit tests alongside BDD scenarios.

## 6. Gherkin Scenario Traceability

Specs default to `api.feature` / `ui.feature` and add `flows.feature`, `webhooks.feature`, `security.feature`, `integrations.feature`, `cli.feature`, `a11y.feature`, or `seo.feature` only when that surface applies.

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/api.feature` | ... | `@web @api @happy-path @spec:<ID>` |

## 7. Open Questions & Clarifications

None. *(While drafting, mark open questions with `` `[NEEDS CLARIFICATION: <question>]` `` — `sdd approve` blocks until every marker is resolved.)*
