# BDD Adapters & Gherkin

`sdd-kit` supports `playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`, and `none`.

## Feature Discovery

All adapters discover executable `.feature` files under `.sdd/project/specs/**/scenarios/*.feature`:

- `playwright-bdd` — `featuresRoot: ".sdd/project/specs"`, `features: ".sdd/project/specs/**/scenarios/*.feature"`
- `godog` — `Paths: []string{"../specs"}`
- `pytest-bdd` — `scenarios("../specs")`

## Tagging Rules

Every `Feature` or `Scenario` should carry:
- Project scope tag from `bdd.scopes` (e.g., `@web`, `@customer`, `@admin`)
- Surface tag (`@api`, `@ui`, `@db`, `@webhook`, `@flow`, `@integration`, `@cli`, `@a11y`, `@seo`)
- Behavior tag (`@happy-path`, `@validation`, `@auth`, `@conflict`, `@not-found`, `@security`)
- Spec tag (`@spec:<ID>`)
