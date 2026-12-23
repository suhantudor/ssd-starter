# BDD Adapters & Multi-Format Results

`sdd-kit` supports `playwright-bdd`, `vitest-cucumber`, `pytest-bdd`, `godog`, `cucumber-jvm`, `cucumber-rs`, `reqnroll`, `behat`, `junit`, `ctrf`, `multi`, and `none`.

## Universal Test Telemetry Parsers

Configure `bdd.resultsFile`, `bdd.resultsFiles[]`, or `bdd.adapters[].resultsFile` in `.sdd/project/config.json`. Formats are auto-detected and aggregated:

- **Playwright JSON** (`{ "suites": [...] }`)
- **Cucumber JSON** (`[ { "elements": [...] } ]`)
- **CTRF JSON** (`{ "results": { "tests": [...] } }`)
- **JUnit XML** (`.xml` / `<testcase>`)
- **TAP v13/v14** (`.tap` / `TAP version`)
- **`go test -json`** (NDJSON `{"Action":"pass"|"fail"|"skip","Test":"..."}`)

## Feature Discovery

All adapters discover executable `.feature` files under `.sdd/project/specs/**/scenarios/*.feature`:

- `playwright-bdd` — `featuresRoot: ".sdd/project/specs"`, `features: ".sdd/project/specs/**/scenarios/*.feature"`
- `godog` — `Paths: []string{"../specs"}`
- `pytest-bdd` — `scenarios("../specs")`

## Tagging Rules

Every `Feature` or `Scenario` should carry:
- Project scope tag from `bdd.scopes` (e.g., `@web`, `@customer`, `@admin`, `@mobile`, `@data`, `@infra`)
- Surface tag (`@api`, `@ui`, `@db`, `@webhook`, `@flow`, `@integration`, `@cli`, `@a11y`, `@seo`, `@mobile`, `@data`, `@infra`)
- Behavior tag (`@happy-path`, `@validation`, `@auth`, `@conflict`, `@not-found`, `@security`)
- Spec tag (`@spec:<ID>`)

## Custom Templates & Surfaces

Override any built-in template by placing a file with the same name in `.sdd/project/templates/`. Register custom surfaces in `config.json` under `surfaces`.
