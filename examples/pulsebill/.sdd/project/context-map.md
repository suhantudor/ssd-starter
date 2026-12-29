# Brownfield Context Map — pulsebill

- **Generated**: 2026-12-25T17:35:33.795Z
- **Languages**: TypeScript (ts)
- **Constitution**: `.sdd/project/constitution.md` (present)
- **Route Coverage**: 0/0 (100.0%) — 0 API routes, 0 UI pages
- **Specs**: 9 (5 foundation, 4 feature) | **Schemas**: 0 | **Services**: 0 | **Repositories**: 0 | **Integrations**: 0

## Foundation Specs

| Spec | Slug | Phase | Scenarios | Owned Paths | Changes Log |
| :--- | :--- | :--- | ---: | :--- | :--- |
| `BILL-FND-001` | environments | `DONE` | 3 | `.env.example`, `src/env.ts` | — |
| `BILL-FND-002` | devops | `DONE` | 5 | `.github/workflows/ci.yml`, `Dockerfile`, `vercel.json` | — |
| `BILL-FND-003` | database | `DONE` | 3 | `drizzle.config.ts`, `src/db/index.ts`, `src/db/seed.ts` | — |
| `BILL-FND-004` | backend | `DONE` | 6 | `src/middleware.ts`, `src/lib/auth/session.ts` | — |
| `BILL-FND-005` | frontend | `DONE` | 13 | `next.config.ts`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/error.tsx` | — |

## Spec Ownership Directory

| Spec | Group | Slug | Phase | Scenarios | Routes Owned | Changes Log |
| :--- | :--- | :--- | :--- | ---: | ---: | :--- |
| `BILL-ADM-001` | `ADM` (admin) | billing-ops-and-alerts | `BUILD` | 9 | 0 | — |
| `BILL-CUS-001` | `CUS` (customer) | subscription-checkout | `DONE` | 15 | 0 | — |
| `BILL-CUS-002` | `CUS` (customer) | team-seat-management | `SPEC` | 3 | 0 | — |
| `BILL-WEB-001` | `WEB` (web) | pricing-and-plans | `DONE` | 13 | 0 | `spec-changes.md` |

## Database Schemas (`src/db/schemas`)

- None

## Domain Services (`src/services`)

- None

## Repositories (`src/repositories`)

- None

## Integrations (`src/integrations`)

- None
