---
name: gherkin-bdd
description: Guides authoring executable Gherkin .feature files under .sdd/project/specs/**/scenarios/, wiring multi-stack BDD/test adapters (Playwright, Cucumber, CTRF, JUnit XML, TAP, go test -json), and auditing coverage.
---

# Gherkin & Multi-Stack BDD Guide (`sdd-kit` v3)

All project BDD source files, step bindings, and generated cache live inside `.sdd/` (`.sdd/project/bdd/` and `.sdd/.cache/`).

## Supported Adapters & Universal Result Formats

- **Adapters**: `playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`, `cucumber-jvm`, `cucumber-rs`, `reqnroll`, `behat`, `junit`, `ctrf`, `multi`, `none`.
- **Result Parsers** (`bdd.resultsFile`, `bdd.resultsFiles[]`, or `bdd.adapters[].resultsFile`): **Playwright JSON**, **Cucumber JSON**, **CTRF**, **JUnit XML**, **TAP v13/v14**, and **`go test -json`**.

## Scenario Surfaces

Generate only the scenario files needed for a spec (`sdd new [<ID>] <slug> --surfaces ...`):

- **Built-in (12)**: `api`, `ui`, `flows`, `webhooks`, `security`, `integrations`, `cli`, `a11y`, `seo`, `mobile`, `data`, `infra`.
- **Custom**: Override any template via `.sdd/project/templates/<file>` or register new surfaces under `config.surfaces`.

## Tagging & Audit Rules

Every `Feature` or `Scenario` should include:
- Project scope tag from `.sdd/project/config.json` `bdd.scopes` (e.g., `@web`, `@customer`, `@admin`, `@mobile`, `@data`, `@infra`)
- Surface tag (`@api`, `@ui`, `@db`, `@webhook`, `@flow`, `@integration`, `@cli`, `@a11y`, `@seo`, `@mobile`, `@data`, `@infra`)
- Behavior tag (`@happy-path`, `@validation`, `@auth`, `@conflict`, `@not-found`, `@security`)
- Spec tag (`@spec:<ID>`)

Run `node .sdd/core/scripts/sdd.mjs audit` before marking a spec `DONE`.
