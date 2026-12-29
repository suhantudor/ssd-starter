# Project Constitution — `invoicely`

## 1. Stack & Runtime Constraints
- Single deployable Next.js 15 app (App Router) with TypeScript strict mode.
- PostgreSQL with Drizzle ORM. One database, one deployment unit.

## 2. Security & Auth Invariants
- Every route under `/api/admin/**` and `/api/customer/**` checks the session and the role at the entry point.
- Every invoice query is scoped by the authenticated workspace id.
- Never return another workspace's invoice data.

## 3. Error & Validation Contracts
- Validate all request input with Zod.
- Error codes match `^ERR_INV_[A-Z0-9_]+$`.

## 4. Testing Boundaries
- Every `.feature` file uses a scope tag, a surface tag, `@spec:<ID>`, and a behavior tag.
- Every happy path pairs with a negative contract.

## 5. Verification Gates
- Run `npm run typecheck` and `npm test` before `sdd phase DONE`.
