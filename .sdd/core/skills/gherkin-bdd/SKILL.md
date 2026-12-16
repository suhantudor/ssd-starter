---
name: gherkin-bdd
description: Guides authoring executable Gherkin .feature files under .sdd/project/specs/**/scenarios/, wiring multi-stack BDD adapters (playwright-bdd, vitest-cucumber, pytest-bdd, godog), and auditing coverage.
---

# Gherkin & Multi-Stack BDD Guide (`sdd-kit`)

All project BDD source files, step bindings, and generated cache live inside `.sdd/` (`.sdd/project/bdd/` and `.sdd/.cache/`).

## Supported Adapters (`.sdd/core/installer/adapters/` in `sdd-starter`)

- `playwright-bdd` — Playwright + Gherkin (`playwright.config.ts` imports `./.sdd/project/bdd/playwright`; cache in `.sdd/.cache/bdd/`, JSON results in `.sdd/.cache/last-results.json`)
- `vitest-cucumber` — Headless TypeScript BDD (`vitest.bdd.config.ts` + `steps/example.steps.ts`)
- `pytest-bdd` — Python `pytest-bdd` (`conftest.py` + `test_bdd.py` pointing at `../specs`)
- `godog` — Go `godog` (`sdd_test.go` + `api_steps.go` running `../specs`, writing Cucumber JSON to `../../.cache/last-results.json`; run via `go test -v ./.sdd/project/bdd` because `go test ./...` skips dot-prefixed directories)

## Scenario Surfaces & Multi-Layer Testing

Generate only the scenario files needed for a spec (`node .sdd/core/scripts/sdd.mjs new <ID> <slug> --surfaces api,ui,...`):

- `api.feature` (default): REST contracts, auth guards, validation codes, and error responses (`@api`)
- `ui.feature`: Page rendering, navigation, and missing-record UI states (`@ui`)
- **Opt-in surfaces (generate only where needed via `--surfaces`)**:
  - `flows.feature`: Stateful end-to-end user journeys — form submission, UI feedback, and persistence across reload (`@ui @flow`)
  - `webhooks.feature`: Signed inbound webhook verification, invalid-signature rejection, and duplicate delivery idempotency (`@api @webhook`)
  - `security.feature`: Unauthenticated access rejection, role boundaries, and cross-tenant / IDOR isolation (`@api @security`)
  - `integrations.feature`: Outbound third-party calls (storage, email, payments, market data), parameter validation, and safe failure degradation (`@api @integration`)
  - `cli.feature`: CLI binaries and operational scripts (`--dry-run`, exit codes, invalid flags, idempotent re-runs) (`@cli`)
  - `a11y.feature`: Landmarks, heading hierarchy, image alt attributes, keyboard navigation, and accessible errors (`@ui @a11y`)
  - `seo.feature`: Meta description, canonical link, JSON-LD structured data, legacy redirects, and 404 metadata (`@ui @seo`)

Pair Gherkin scenarios with fast unit tests under `.sdd/project/unit/` (keeping `src/` free of test files; e.g. `node:test`, Vitest, pytest, or `go test` in `conventions.verifyCommands`) for pure domain logic, pricing/entitlement rules, validation schemas, and error mappers.

## Tagging & Audit Rules

Every `Feature` or `Scenario` should include:
- One project scope tag from `.sdd/project/config.json` `bdd.scopes` (e.g., `@web`, `@customer`, `@admin`)
- Surface tag (`@api`, `@ui`, `@db`, `@webhook`, `@flow`, `@integration`, `@cli`, `@a11y`, `@seo`)
- Behavior tag (`@happy-path`, `@validation`, `@auth`, `@conflict`, `@not-found`, `@security`)
- Spec tag (`@spec:<ID>`)

Run `node .sdd/core/scripts/sdd.mjs audit` before marking a spec `DONE` to verify zero missing tags, negative contract coverage, and test execution traceability.
