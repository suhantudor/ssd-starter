# Context Map — `invoicely`

## 1. Deployment Topology
| Unit | Type | Path | Specs |
| :--- | :--- | :--- | :--- |
| `invoicely-web` | Next.js monolith (UI + API routes + jobs) | `src/` | All `INV-*` specs |

## 2. Spec Ownership
| Spec | Group | Title | Phase |
| :--- | :--- | :--- | :--- |
| `INV-FND-001` | FND | Environments & Runtime Config | DONE |
| `INV-FND-002` | FND | Backend Shell & Auth | DONE |
| `INV-ADM-001` | ADM | Admin Users | BUILD |
| `INV-CUS-001` | CUS | Customer Invoices | DONE |
| `INV-WEB-001` | WEB | Public Pricing Page | SPEC |

## 3. Routes
| Route | Owner Spec |
| :--- | :--- |
| `/api/customer/invoices` | `INV-CUS-001` |
| `/api/admin/users` | `INV-ADM-001` |
| `/pricing` | `INV-WEB-001` |

## 4. Shared Modules
- `src/lib/auth/` — session and role guards (strict path, used by ADM and CUS specs).
- `src/db/` — Drizzle client and shared schema.
