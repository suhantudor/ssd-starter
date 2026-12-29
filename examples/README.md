# Example SDD Workspace — PulseBill (`BILL`)

[`examples/pulsebill/`](pulsebill/) is a complete, realistic **Spec-Driven Development (`sdd-kit`)** workspace for a fictional SaaS billing & pricing portal called **PulseBill** (Next.js 15, TypeScript, PostgreSQL + Drizzle ORM, Stripe, Resend, and Slack).

It demonstrates:
- **Spec-ID Grouping (flat folder layout, zero nested directories)**:
  - **Foundations (`FND`)**: `BILL-FND-001`–`BILL-FND-005` (`environments`, `devops`, `database`, `backend`, `frontend`).
  - **Admin (`ADM`)**: `BILL-ADM-001` (`billing-ops-and-alerts`).
  - **Customer (`CUS`)**: `BILL-CUS-001` (`subscription-checkout`), `BILL-CUS-002` (`team-seat-management`).
  - **Web (`WEB`)**: `BILL-WEB-001` (`pricing-and-plans`).
- **Every lifecycle stage** in one repo (`DONE` + post-`DONE` evolution, `DONE` high-security multi-surface, `BUILD` mid-task, and `SPEC` blocked by the Clarify Gate).
- **Executable `playwright-bdd` step phrasing**: Every `Given`/`When`/`Then` line matches the bundled step definitions in `.sdd/core/installer/adapters/playwright-bdd/steps/*.steps.ts`.
- **Realistic cost & verification artifacts**: `verification.json`, `expense-report.{json,md}`, `ledger.csv`, `context-map.md`, and `dashboard.md`.

> **Note**: Because PulseBill is a documentation workspace with no app source directory or gitignored `.sdd/.cache/` folder, `dashboard.md` reports `0/0` discovered routes and `$0.0000` live cache ad-hoc spend (while `ledger.csv` includes an example `ADHOC` row showing isolated Free-Form accounting).

---

## Specs at a Glance

| Spec | Group | Phase | Approved | Tasks | Scenarios | Verification | What It Demonstrates |
| :--- | :--- | :--- | :--- | :--- | ---: | :--- | :--- |
| [`BILL-FND-001`](pulsebill/.sdd/project/specs/BILL-FND-001-environments/) (`environments`) | `FND` | `DONE` | Yes | 4/4 | 3/3 | `verified` | Environment matrix, required variable validation, secret redaction (`environments.feature`). |
| [`BILL-FND-002`](pulsebill/.sdd/project/specs/BILL-FND-002-devops/) (`devops`) | `FND` | `DONE` | Yes | 5/5 | 5/5 | `verified` | CI/CD pipelines, container/IaC least-privilege, rollback runbook (`infra.feature`, `ci-cd.feature`). |
| [`BILL-FND-003`](pulsebill/.sdd/project/specs/BILL-FND-003-database/) (`database`) | `FND` | `DONE` | Yes | 5/5 | 3/3 | `verified` | Drizzle client, migration policy, backups/seeding, tenancy baseline (`database.feature`). |
| [`BILL-FND-004`](pulsebill/.sdd/project/specs/BILL-FND-004-backend/) (`backend`) | `FND` | `DONE` | Yes | 5/5 | 6/6 | `verified` | Middleware, auth shell, error envelope, `/health` probes (`api.feature`, `security.feature`). |
| [`BILL-FND-005`](pulsebill/.sdd/project/specs/BILL-FND-005-frontend/) (`frontend`) | `FND` | `DONE` | Yes | 5/5 | 13/13 | `verified` | Root layout, routing/error boundaries, a11y, responsive & CWV (`ui`, `a11y`, `responsive`, `resilience`, `performance`). |
| [`BILL-ADM-001`](pulsebill/.sdd/project/specs/BILL-ADM-001-billing-ops-and-alerts/) (`billing-ops-and-alerts`) | `ADM` | `BUILD` (`active: true`) | Yes | 2/5 (`T3` active) | 9 def | `unverified` | Active mid-implementation admin ops spec with outbound Resend/Slack integrations (`integrations.feature`), dry-run-capable CLI reconciliation (`cli.feature`), and **in-progress task-level spend attribution** (`byTask[]`). |
| [`BILL-CUS-001`](pulsebill/.sdd/project/specs/BILL-CUS-001-subscription-checkout/) (`subscription-checkout`) | `CUS` | `DONE` | Yes | 6/6 | 15/15 | `verified` | High-security customer billing spec covering `flows.feature`, RBAC & tenant isolation (`security.feature`), HMAC-signed idempotent Stripe webhooks (`webhooks.feature`), plus **rework & efficiency hints** in `expense-report.json`. |
| [`BILL-CUS-002`](pulsebill/.sdd/project/specs/BILL-CUS-002-team-seat-management/) (`team-seat-management`) | `CUS` | `SPEC` | No | 0/4 | 3 def | `unverified` | Unapproved draft customer spec with two unresolved **`[NEEDS CLARIFICATION: ...]`** markers in Section 7 that block `sdd approve` via the Clarify Gate. |
| [`BILL-WEB-001`](pulsebill/.sdd/project/specs/BILL-WEB-001-pricing-and-plans/) (`pricing-and-plans`) | `WEB` | `DONE` | Yes | 5/5 | 13/13 | `verified` | Full marketing + catalog web spec with `Scenario Outline`, `a11y.feature`, `seo.feature`, and **post-`DONE` `spec-changes.md` / `changeHistory`** (Change #1: Annual billing & EUR pricing). |

---

## Core Template Coverage Matrix

| Core Template | Example File(s) in `examples/pulsebill/` | Key Feature Shown |
| :--- | :--- | :--- |
| `constitution.md` | [`.sdd/project/constitution.md`](pulsebill/.sdd/project/constitution.md) | Stack constraints, auth/webhook invariants, `ERR_BILL_*` contract, `strictPaths`, and verification gates |
| `environments/*` | [`BILL-FND-001`](pulsebill/.sdd/project/specs/BILL-FND-001-environments/) | Environment matrix, startup validation, secret redaction |
| `devops/*` | [`BILL-FND-002`](pulsebill/.sdd/project/specs/BILL-FND-002-devops/) | CI/CD gates, IaC/container hardening, rollback |
| `database/*` | [`BILL-FND-003`](pulsebill/.sdd/project/specs/BILL-FND-003-database/) | Connection pooling, migrations, tenant isolation baseline |
| `backend/*` | [`BILL-FND-004`](pulsebill/.sdd/project/specs/BILL-FND-004-backend/), [`BILL-ADM-001`](pulsebill/.sdd/project/specs/BILL-ADM-001-billing-ops-and-alerts/), [`BILL-CUS-001`](pulsebill/.sdd/project/specs/BILL-CUS-001-subscription-checkout/) | Platform shell, REST APIs, webhooks, security, outbound integrations, CLI |
| `frontend/*` | [`BILL-FND-005`](pulsebill/.sdd/project/specs/BILL-FND-005-frontend/), [`BILL-WEB-001`](pulsebill/.sdd/project/specs/BILL-WEB-001-pricing-and-plans/), [`BILL-CUS-001`](pulsebill/.sdd/project/specs/BILL-CUS-001-subscription-checkout/) | App shell, UI, flows, a11y, SEO, responsive, resilience, performance |
| `spec-changes.md` | [`BILL-WEB-001/spec-changes.md`](pulsebill/.sdd/project/specs/BILL-WEB-001-pricing-and-plans/spec-changes.md) | Post-`DONE` scope delta (`Change #1`) with previous `approvedHash` |

---

## Try It Yourself

Run real `sdd-kit` CLI commands directly against `examples/pulsebill` from the repository root:

```bash
# 1. Inspect the grouped spec, budget, and task tree (Foundations + Admin / Customer / Web)
node .sdd/core/scripts/sdd.mjs tree --budget --tasks --dir examples/pulsebill

# 2. Filter tree by group name or code
node .sdd/core/scripts/sdd.mjs tree --group customer --dir examples/pulsebill

# 3. View centralized Global, Ad-hoc, and per-Spec budgets
node .sdd/core/scripts/sdd.mjs budget --dir examples/pulsebill

# 4. Audit approved specs for tag hygiene, drift, and scenario counts
node .sdd/core/scripts/sdd.mjs audit --spec BILL-FND-001 --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs audit --spec BILL-WEB-001 --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs audit --spec BILL-CUS-001 --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs audit --spec BILL-ADM-001 --dir examples/pulsebill

# 5. See the Clarify Gate block approval on BILL-CUS-002 (2 open questions)
node .sdd/core/scripts/sdd.mjs approve --spec BILL-CUS-002 --dir examples/pulsebill

# 6. Query spec details (by ID or group/slug) or find which spec owns a route
node .sdd/core/scripts/sdd.mjs explain BILL-WEB-001 --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs explain customer/subscription-checkout --dir examples/pulsebill
node .sdd/core/scripts/sdd.mjs explain /api/webhooks/stripe --dir examples/pulsebill

# 7. Render a PR summary markdown block for a verified spec
node .sdd/core/scripts/sdd.mjs pr-summary --spec BILL-CUS-001 --dir examples/pulsebill
```

> **Tip**: Avoid running `sdd approve` on approved specs or modifying their `.feature` files unless you intend to update their recorded `approvedHash` / `verification.json` snapshot.

---

## More Examples

### Normal app (monolith): [`invoicely/`](invoicely/)

A single Next.js app, one deployment unit, one `.sdd/` workspace. Shows the default path for a standard app.

- **Groups**: `Foundations (FND)`, `Admin (ADM)`, `Customer (CUS)`, `Web (WEB)`.
- **Specs**: `INV-FND-001` environments, `INV-FND-002` backend shell, `INV-ADM-001` admin users (BUILD), `INV-CUS-001` customer invoices (DONE with `spec-changes.md` and per-change cost), `INV-WEB-001` public pricing (SPEC draft with a Clarify Gate marker).
- **Try it**: `node .sdd/core/scripts/sdd.mjs tree --budget --tasks --dir examples/invoicely`

### Microservices

Use `sdd-kit` **per service**. Run `sdd init` in each service and keep one `.sdd/` workspace inside that service.

- Each service owns its specs, tasks, scenarios, budget, and dashboard.
- Cross-service calls stay in the specs of the services that make and own them. No shared service map is needed.
- Keep the constitution and spec style consistent by copying `.sdd/project/constitution.md` between services.
- For a monorepo that holds many services, `workspaces` in `config.json` is still available (see [docs/configuration.md](../docs/configuration.md)).
