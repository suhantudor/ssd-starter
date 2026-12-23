# Universal Non-BDD / Polyglot Results Adapter (`junit` / `ctrf` / `tap` / `go test -json`)

`sdd-kit` natively parses multiple test telemetry formats so any language or test runner can feed `verification.json`, `sdd status`, `sdd audit`, and `expense-report.json`.

## Supported Formats

| Format | Detection | How to Associate Tests with a Spec |
| :--- | :--- | :--- |
| **Playwright JSON** | `{ "suites": [...] }` | `@spec:<ID>` tag or spec folder name |
| **Cucumber JSON** | `[ { "elements": [...] } ]` | `@spec:<ID>` tag or feature URI |
| **CTRF JSON** | `{ "results": { "tests": [...] } }` | `tags`, `suite`, `filePath`, or test `name` containing `<ID>` |
| **JUnit XML** | `.xml` or `<testcase` | `classname`, `name`, `file`, or body containing `<ID>` |
| **TAP v13/v14** | `.tap` or `TAP version` | test description containing `<ID>` |
| **`go test -json`** | NDJSON `{"Action":...}` | `Package` or `Test` name containing `<ID>` |

## Multi-Adapter Configuration

In `.sdd/project/config.json`:

```json
{
  "bdd": {
    "adapter": "multi",
    "resultsFiles": [
      ".sdd/.cache/last-results.json",
      ".sdd/.cache/junit-backend.xml",
      ".sdd/.cache/ctrf-unit.json"
    ]
  }
}
```
