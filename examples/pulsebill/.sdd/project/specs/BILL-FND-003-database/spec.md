# Spec `BILL-FND-003`: `Database Foundation`

- **Status**: `DONE`
- **Type**: `foundation`
- **Domain**: `foundation`
- **Owner**: Platform / Backend
- **Target Budget**: `$10.00` (from `.sdd/project/budget.json`, `specs.BILL-FND-003.budgetUsd`)

> **Scope Boundary**: This spec owns shared database infrastructure only (engine, ORM setup, connection pooling, migration runner, backups/PITR, seeding, tenancy/RLS baseline). Feature-specific tables, columns, indexes, and queries belong in their owning vertical domain specs.

## 1. Engine, ORM & Connection Pooling

- Database engine/dialect and version constraints.
- ORM/query builder client initialization, pool size, timeouts, TLS requirement, and graceful shutdown.

## 2. Migration & Zero-Downtime Policy

- Expand-and-contract migration pattern for backward-compatible deploys.
- Migration runner tooling, lock timeouts, drift detection, and rollback/remediation strategy.

## 3. Backup, Restore & Seeding

- Automated backups / point-in-time recovery (PITR), retention window, and restore drill cadence.
- Deterministic, idempotent seed scripts safe for local/staging environments (never destructive in production).

## 4. Tenancy & Security Baseline

- Least-privilege DB roles, row-level security (RLS) or tenant-scoping baseline, and audit fields.

## 5. Owned Files

- `drizzle.config.ts`
- `src/db/index.ts`
- `src/db/seed.ts`

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/database.feature` | Forward migrations apply cleanly and connection pool passes health check | `@web @db @happy-path @spec:BILL-FND-003` |
| `scenarios/database.feature` | Schema constraints and tenant access policies reject invalid writes | `@web @db @validation @spec:BILL-FND-003` |
| `scenarios/database.feature` | Unauthenticated or cross-tenant database access is denied | `@web @db @security @spec:BILL-FND-003` |

## 7. Open Questions & Clarifications

None. *(While drafting, mark open questions with `` `[NEEDS CLARIFICATION: <question>]` `` — `sdd approve` blocks until every marker is resolved.)*
