---
name: gherkin-bdd
description: Guides authoring executable Gherkin .feature files under .sdd/project/specs/**/scenarios/, wiring multi-stack BDD adapters (playwright-bdd, vitest-cucumber, pytest-bdd, godog), and auditing coverage.
---

# Gherkin & Multi-Stack BDD Guide (`sdd-kit`)

All project BDD source files, step bindings, and generated cache live inside `.sdd/` (`.sdd/project/bdd/` and `.sdd/.cache/`).

## Supported Adapters (`.sdd/core/installer/adapters/` in `ssd-starter`)

- `playwright-bdd` — Playwright + Gherkin (`featuresRoot: ".sdd/project/specs"`, scans `.sdd/project/specs/**/scenarios/*.feature`; cache in `.sdd/.cache/bdd/`, JSON results in `.sdd/.cache/last-results.json`)
- `vitest-cucumber` — Headless TypeScript BDD (`vitest.bdd.config.ts` + `steps/example.steps.ts`)
- `pytest-bdd` — Python `pytest-bdd` (`conftest.py` + `test_bdd.py` pointing at `../specs`)
- `godog` — Go `godog` (`sdd_test.go` + `api_steps.go` running `../specs`, writing Cucumber JSON to `../../.cache/last-results.json`; run via `go test -v ./.sdd/project/bdd`)

## Scenario Surfaces

Generate only the scenario files needed for a spec (`sdd new [<ID>] <slug> --surfaces api,ui,...`):

- `api.feature` (default): REST contracts, auth guards, validation codes, and error responses (`@api`)
- `ui.feature`: Page rendering, navigation, and missing-record UI states (`@ui`)
- **Opt-in surfaces**: `flows.feature`, `webhooks.feature`, `security.feature`, `integrations.feature`, `cli.feature`, `a11y.feature`, `seo.feature`

## Tagging & Audit Rules

Every `Feature` or `Scenario` should include:
- One project scope tag from `.sdd/project/config.json` `bdd.scopes` (e.g., `@web`, `@customer`, `@admin`)
- Surface tag (`@api`, `@ui`, `@db`, `@webhook`, `@flow`, `@integration`, `@cli`, `@a11y`, `@seo`)
- Behavior tag (`@happy-path`, `@validation`, `@auth`, `@conflict`, `@not-found`, `@security`)
- Spec tag (`@spec:<ID>`)

Run `node .sdd/core/scripts/sdd.mjs audit` before marking a spec `DONE`.
