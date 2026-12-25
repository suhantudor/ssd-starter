# Spec `<ID>`: `<Feature Title>`

- **Status**: `SPEC` | `SCENARIOS` | `TESTS` | `BUILD` | `VERIFY` | `DONE`
- **Type**: `foundation`
- **Domain**: `foundation`
- **Owner**: Platform / DevOps
- **Target Budget**: From `.sdd/project/budget.json` (`specs.<ID>.budgetUsd` or `defaults.budgetUsd`)

> **Scope Boundary**: This spec owns CI/CD pipelines, build/packaging, containers/IaC, observability, deployment, and rollback runbooks. Product-specific background jobs or alerts belong in their owning vertical domain specs.

## 1. CI/CD Pipelines & Quality Gates

- Required PR checks: lint, typecheck, unit/integration tests, BDD/SDD checks (`ci-check.mjs`), security scan.
- Branch protection and release tagging conventions.

## 2. Build, Packaging & Infrastructure (Containers / IaC)

- Container images, multi-stage builds, least-privilege runtime user, pinned base image versions.
- IaC modules, state backend, encryption at rest/in transit, and network exposure policies.

## 3. Observability & Health Probes

- Structured logging, correlation/request IDs, metrics, tracing, and alerting thresholds.
- Liveness/readiness probes and smoke-test checks executed post-deploy.

## 4. Deployment & Rollback Runbook

- Progressive rollout / blue-green / canary strategy and automated abort criteria.
- Explicit rollback procedure (previous artifact/image tag, config revert, schema compatibility note).

## 5. Owned Files

<Owned Files>

## 6. Gherkin Scenario Traceability

| Scenario File | Scenario Title | Tags |
| :--- | :--- | :--- |
| `scenarios/infra.feature` | Infrastructure module validates and plans cleanly | `@web @infra @happy-path @spec:<ID>` |
| `scenarios/infra.feature` | Least-privilege and encryption invariants hold | `@web @infra @security @spec:<ID>` |
| `scenarios/ci-cd.feature` | PR pipeline runs lint, tests, build, and SDD CI gate cleanly | `@web @cicd @happy-path @spec:<ID>` |
| `scenarios/ci-cd.feature` | Failing test, lint, or SDD gate blocks merge and deployment | `@web @cicd @validation @spec:<ID>` |
| `scenarios/ci-cd.feature` | Secret values are redacted from CI logs and failed healthchecks trigger rollback | `@web @cicd @security @spec:<ID>` |

## 7. Open Questions & Clarifications

None. *(While drafting, mark open questions with `` `[NEEDS CLARIFICATION: <question>]` `` — `sdd approve` blocks until every marker is resolved.)*
