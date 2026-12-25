# Example SDD Workspace — PulseBill (`BILL`)

[`examples/pulsebill/`](pulsebill/) is a complete, realistic **Spec-Driven Development (`sdd-kit`)** workspace for a fictional SaaS billing & pricing portal called **PulseBill** (Next.js 15, TypeScript, PostgreSQL + Drizzle ORM, Stripe, Resend, and Slack).

It demonstrates:
- **All 13 templates** in `.sdd/core/templates/` populated with real contracts and executable Gherkin scenarios.
- **Every lifecycle stage** in one repo (`DONE` + post-`DONE` evolution, `DONE` high-security multi-surface, `BUILD` mid-task, and `SPEC` blocked by the Clarify Gate).
- **Executable `playwright-bdd` step phrasing**: Every `Given`/`When`/`Then` line matches the bundled step definitions in `.sdd/core/installer/adapters/playwright-bdd/steps/*.steps.ts`.
- **Realistic cost & verification artifacts**: `verification.json`, `expense-report.{json,md}`, `ledger.csv`, `context-map.md`, and `dashboard.md`.

> **Note**: Because PulseBill is a documentation workspace with no app source directory or gitignored `.sdd/.cache/` folder, `dashboard.md` reports `0/0` discovered routes and `$0.0000` live cache ad-hoc spend (while `ledger.csv` includes an example `ADHOC` row showing isolated Free-Form accounting).

---

## Specs at a Glance

| Spec | Phase | Approved | Tasks | Scenarios | Verification | What It Demonstrates |
| :--- | :--- | :--- | :--- | ---: | :--- | :--- |
| [`BILL-001`](pulsebill/.sdd/project/specs/BILL-001-pricing-and-plans/) (`pricing-and-plans`) | `DONE` | Yes | 5/5 | 13/13 | `verified` | Full marketing + catalog spec with `Scenario Outline`, `a11y.feature`, `seo.feature`, and **post-`DONE` `changes.md` / `changeHistory`** (Change #1: Annual billing & EUR pricing). |
| [`BILL-002`](pulsebill/.sdd/project/specs/BILL-002-subscription-checkout/) (`subscription-checkout`) | `DONE` | Yes | 6/6 | 15/15 | `verified` | High-security billing spec covering `flows.feature`, RBAC & tenant isolation (`security.feature`), HMAC-signed idempotent Stripe webhooks (`webhooks.feature`), plus **rework & efficiency hints** in `expense-report.json`. |
| [`BILL-003`](pulsebill/.sdd/project/specs/BILL-003-billing-ops-and-alerts/) (`billing-ops-and-alerts`) | `BUILD` (`active: true`) | Yes | 2/5 (`T3` active) | 9 def | `unverified` | Active mid-implementation spec with outbound Resend/Slack integrations (`integrations.feature`), dry-run-capable CLI reconciliation (`cli.feature`), and **in-progress task-level spend attribution** (`byTask[]`). |
| [`BILL-004`](pulsebill/.sdd/project/specs/BILL-004-team-seat-management/) (`team-seat-management`) | `SPEC` | No | 0/4 | 3 def | `unverified` | Unapproved draft spec with two unresolved **`[NEEDS CLARIFICATION: ...]`** markers in Section 7 that block `sdd approve` via the Clarify Gate. |

---

## Core Template Coverage Matrix

Every file in `.sdd/core/templates/` is demonstrated by at least one file in `examples/pulsebill/`:

| Core Template | Example File(s) in `examples/pulsebill/` | Key Feature Shown |
| :--- | :--- | :--- |
| `constitution.md` | [`.sdd/project/constitution.md`](pulsebill/.sdd/project/constitution.md) | Stack constraints, auth/webhook invariants, `ERR_BILL_*` contract, `strictPaths`, and verification gates |
| `spec.md` | `BILL-001`–`BILL-004` `spec.md` | Full 7-section contract (goals, Drizzle schema, error codes, RBAC matrix, architecture, traceability, clarifications) |
| `tasks.md` | `BILL-001`–`BILL-004` `tasks.md` | Completed (`[x]`), active mid-`BUILD` (`T3`), and planned (`[ ]`) task slices |
| `changes.md` | [`BILL-001/changes.md`](pulsebill/.sdd/project/specs/BILL-001-pricing-and-plans/changes.md) | Post-`DONE` scope delta (`Change #1`) with previous `approvedHash` |
| `backend/api.feature` (`api.feature`) | `BILL-001`–`BILL-004` `scenarios/api.feature` | REST happy paths, Zod `@validation`, `@not-found`, and `@conflict` error-code assertions |
| `ui.feature` | [`BILL-001/scenarios/ui.feature`](pulsebill/.sdd/project/specs/BILL-001-pricing-and-plans/scenarios/ui.feature), [`BILL-002/scenarios/ui.feature`](pulsebill/.sdd/project/specs/BILL-002-subscription-checkout/scenarios/ui.feature) | Page rendering, links/buttons, `Scenario Outline` + `Examples`, and not-found UI state |
| `flows.feature` | [`BILL-002/scenarios/flows.feature`](pulsebill/.sdd/project/specs/BILL-002-subscription-checkout/scenarios/flows.feature) | Stateful billing email mutation persisted across `When I reload the page` |
| `a11y.feature` | [`BILL-001/scenarios/a11y.feature`](pulsebill/.sdd/project/specs/BILL-001-pricing-and-plans/scenarios/a11y.feature) | Main landmark, single H1, image `alt` attributes, `Tab` focus, and accessible validation text |
| `seo.feature` | [`BILL-001/scenarios/seo.feature`](pulsebill/.sdd/project/specs/BILL-001-pricing-and-plans/scenarios/seo.feature) | Title, meta description, canonical link, JSON-LD structured data, `/plans` redirect, unknown slug |
| `security.feature` | [`BILL-002/scenarios/security.feature`](pulsebill/.sdd/project/specs/BILL-002-subscription-checkout/scenarios/security.feature) | Unauthenticated 401+, admin RBAC boundary, cross-tenant isolation, and secret redaction (`sk_live_`) |
| `webhooks.feature` | [`BILL-002/scenarios/webhooks.feature`](pulsebill/.sdd/project/specs/BILL-002-subscription-checkout/scenarios/webhooks.feature) | Unsigned raw-body rejection (400), signed `stripe-signature` acceptance, duplicate idempotency |
| `integrations.feature` | [`BILL-003/scenarios/integrations.feature`](pulsebill/.sdd/project/specs/BILL-003-billing-ops-and-alerts/scenarios/integrations.feature) | Outbound Resend/Slack dispatch header, pre-call validation, secret-safe timeout degradation (`re_live_`) |
| `cli.feature` | [`BILL-003/scenarios/cli.feature`](pulsebill/.sdd/project/specs/BILL-003-billing-ops-and-alerts/scenarios/cli.feature) | Dry-run mode, idempotent re-run with `--since`, and non-zero exit on unknown CLI flags |

---

## Try It Yourself

Run real `sdd-kit` CLI commands directly against `examples/pulsebill` from the repository root:

```bash
# 1. Inspect the full spec, budget, and task tree
node .sdd/core/scripts/sdd.mjs tree --budget --tasks --dir examples/pulsebill

# 2. View centralized Global, Ad-hoc, and per-Spec budgets
node .sdd/core/scripts/sdd.mjs budget --dir examples/pulsebill

# 3. Audit approved specs for tag hygiene, drift, and scenario counts
node .sdd/core/scripts/sdd.mjs audit --spec BILL-001 --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs audit --spec BILL-002 --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs audit --spec BILL-003 --dir examples/pulsebill

# 4. See the Clarify Gate block approval on BILL-004 (2 open questions)
node .sdd/core/scripts/sdd.mjs approve --spec BILL-004 --dir examples/pulsebill

# 5. Query spec details or find which spec owns a route
node .sdd/core/scripts/sdd.mjs explain BILL-001 --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs explain /api/webhooks/stripe --dir examples/pulsebill

# 6. Render a PR summary markdown block for a verified spec
node .sdd/core/scripts/sdd.mjs pr-summary --spec BILL-002 --dir examples/pulsebill
```

> **Tip**: Avoid running `sdd approve` on `BILL-001`–`BILL-003` or modifying their `.feature` files unless you intend to update their recorded `approvedHash` / `verification.json` snapshot.
