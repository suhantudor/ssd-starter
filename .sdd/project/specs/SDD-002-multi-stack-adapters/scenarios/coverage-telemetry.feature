@adapter @cli @spec:SDD-002
Feature: Cucumber Telemetry & Surface Route Coverage
  As an engineering lead reviewing SDD verification snapshots
  I want Cucumber JSON test telemetry and Gherkin route coverage metrics
  So that every API route has verified happy-path and negative contract scenarios

  Rule: Test results and route coverage correlate with Gherkin scenarios

    @happy-path
    Scenario: Go adapter Cucumber JSON telemetry correlates passing healthcheck scenarios
      Given a Go service exposing "/health"
      And Cucumber JSON results in ".sdd/.cache/last-results.json"
      When I send a GET request to "/health"
      Then the response status should be 200
      And "sdd.mjs status" should report passing scenarios from Cucumber JSON

    @not-found
    Scenario: Surface coverage tracks negative contract routes alongside happy paths
      Given an endpoint handler registered at "/missing"
      When I send a GET request to "/missing"
      Then the response status should be 404
      And "sdd.mjs coverage" should report "/missing" as covered
