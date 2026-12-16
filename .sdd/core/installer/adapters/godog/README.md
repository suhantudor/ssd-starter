# Go (`godog`) BDD Adapter

This directory runs Gherkin scenarios under `../specs/**/scenarios/*.feature` using `github.com/cucumber/godog`.

## Setup

Install `godog` in your Go module:

```bash
go get github.com/cucumber/godog@latest
```

## Running Scenarios

> **Note:** `go test ./...` intentionally skips directories starting with `.` (such as `.sdd/`). Always target `./.sdd/project/bdd` explicitly:

```bash
# Against a running server (defaults to http://localhost:8080)
SDD_BASE_URL=http://localhost:8080 go test -v ./.sdd/project/bdd

# Filter by Gherkin tags
SDD_TAGS="@api && not @wip" go test -v ./.sdd/project/bdd
```

### In-Process Testing (`httptest.NewServer`)

To test your Go router/handler directly without starting an external server, uncomment the `httptest.NewServer(...)` snippet inside `sdd_test.go` and pass your `http.Handler`.

## Telemetry Integration

`sdd_test.go` writes standard Cucumber JSON to `../../.cache/last-results.json` (`Format: "pretty,cucumber:../../.cache/last-results.json"`). `sdd-kit` reads that file automatically to populate `passedScenarios`, `failedScenarios`, and `costPerPassingScenarioUsd` in `expense-report.md`, `sdd status`, and `sdd pr-summary`.
