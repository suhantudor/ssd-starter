@web @cli @spec:<ID>
Feature: <Feature Title> CLI and automation scripts
  As a platform operator or engineer
  I want CLI commands and sync/seed scripts to support dry-run mode, validation, and idempotent re-runs
  So that operational tasks are repeatable and safe

  Rule: CLI commands validate flags, exit accurately, and remain idempotent

    @happy-path
    Scenario: CLI command completes successfully in dry-run or repeatable mode
      When I run the command "<command> --dry-run"
      Then the command exit code should be 0

    @validation
    Scenario: Invalid CLI flags fail with a non-zero exit code and clear error message
      When I run the command "<command> --invalid-flag"
      Then the command exit code should not be 0
