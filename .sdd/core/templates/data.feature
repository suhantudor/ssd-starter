@data @spec:<ID>
Feature: <Feature Title> (Data Pipeline)

  @happy-path
  Scenario: Pipeline transforms and loads valid records idempotently
    Given valid source records exist for the target batch
    When the pipeline job executes twice for the same partition
    Then the destination table contains deduplicated records matching the contract

  @validation
  Scenario: Malformed schema or null constraint violations are quarantined
    Given a source batch contains invalid records
    When the pipeline runs validation checks
    Then invalid rows are rejected with clear diagnostics
