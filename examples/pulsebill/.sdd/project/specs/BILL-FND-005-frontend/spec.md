# Spec `BILL-FND-005`: `Frontend Core & App Shell`

- **Status**: `DONE`
- **Type**: `foundation`
- **Domain**: `foundation`
- **Owner**: Frontend / Platform
- **Target Budget**: `$12.00` (from `.sdd/project/budget.json`, `specs.BILL-FND-005.budgetUsd`)

> **Scope Boundary**: This spec owns the shared frontend app shell and design system only (root layout, navigation chrome, routing guards, theme tokens, API client wrapper, error/loading boundaries, i18n, and baseline a11y/SEO/CWV). Feature-specific pages and user flows belong in their owning vertical domain specs.

## 1. App Shell & Layout Structure

- Root layout, landmarks, navigation chrome, responsive breakpoints, and shared provider hierarchy.

## 2. Routing & Auth Guards

- Client/server route guards, redirect rules for unauthenticated users, and 404/error fallback routing.

## 3. Design Tokens & Theming

- Brand/semantic tokens, typography, spacing, dark/light theme support, and reusable UI primitives.

## 4. Data Fetching & Error/Loading Boundaries

- Shared API client wrapper, retry/timeout defaults, loading skeletons, and error boundary fallback UI.

## 5. Accessibility, SEO & Performance Baselines

- Landmarks, single H1, keyboard focus, contrast targets, metadata defaults, and Core Web Vitals budgets.

## 6. Owned Files

- `next.config.ts`
- `src/app/layout.tsx`
- `src/app/globals.css`
- `src/app/error.tsx`

## 7. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/ui.feature` | Primary shell routes render and handle missing states | `@web @ui @happy-path @spec:BILL-FND-005` |
| `scenarios/a11y.feature` | Landmarks, heading hierarchy, alt text, and keyboard focus | `@web @a11y @spec:BILL-FND-005` |
| `scenarios/responsive.feature` | Mobile, tablet, and desktop viewports, drawer, and touch targets | `@web @ui @responsive @spec:BILL-FND-005` |
| `scenarios/resilience.feature` | Auth guards, error boundary retry, and offline fallback | `@web @ui @resilience @spec:BILL-FND-005` |
| `scenarios/performance.feature` | Core Web Vitals budgets, zero console errors, and asset budgets | `@web @ui @perf @spec:BILL-FND-005` |

*Optional on-demand frontend surfaces (`--surfaces ...`): `theming.feature`, `i18n.feature`, `seo.feature`, `flows.feature`, `mobile.feature`.*

## 8. Open Questions & Clarifications

None. *(While drafting, mark open questions with `` `[NEEDS CLARIFICATION: <question>]` `` — `sdd approve` blocks until every marker is resolved.)*
