@web @cli @spec:BILL-ADM-001
Feature: Invoice reconciliation CLI script
  As a platform operator or engineer
  I want the invoice reconciliation CLI to support dry-run mode, flag validation, and idempotent re-runs
  So that operational billing sweeps are repeatable and safe

  Rule: CLI commands validate flags, exit accurately, and remain idempotent

    @happy-path
    Scenario: Reconciliation script completes in dry-run mode
      When I run the command "node scripts/reconcile-invoices.mjs --dry-run"
      Then the command exit code should be 0
      And the command output should contain "dry-run"

    @happy-path
    Scenario: Reconciliation script supports idempotent re-run with date filter
      When I run the command "node scripts/reconcile-invoices.mjs --dry-run --since 2026-12-01"
      Then the command exit code should be 0

    @validation
    Scenario: Unknown CLI flag fails with non-zero exit code and error message
      When I run the command "node scripts/reconcile-invoices.mjs --unknown-flag"
      Then the command exit code should not be 0
      And the command output should contain "unknown"
