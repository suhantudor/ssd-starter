@cli @spec:SDD-001
Feature: SDD Lifecycle CLI & Approval Hashing
  As a maintainer using sdd-kit
  I want deterministic spec scaffolding, phase transitions, and approval hashing
  So that every feature follows the five-phase SDD workflow

  Rule: Spec lifecycle state and approval hashes stay consistent

    @happy-path
    Scenario: Scaffolding and approving a new spec records its SHA-256 hash
      Given an initialized repository with ".sdd/project/config.json"
      When I run "sdd.mjs new SDD-001 lifecycle-drift-guard"
      And I run "sdd.mjs approve"
      Then the spec state should have "approved" equal to true
      And "approvedHash" should be a 64-character SHA-256 hex digest

    @conflict
    Scenario: Creating a new spec deactivates any previously active spec
      Given an active spec "OLD-000" exists on disk
      When I run "sdd.mjs new SDD-001 lifecycle-drift-guard"
      Then "OLD-000" state should have "active" equal to false
      And "SDD-001" state should have "active" equal to true

    @validation
    Scenario: Transitioning to an unknown lifecycle phase is rejected
      Given an active spec "SDD-001" in phase "SPEC"
      When I run "sdd.mjs phase INVALID_PHASE"
      Then the command should exit with a non-zero status
      And the output should mention "Invalid phase"

    @not-found
    Scenario: Auditing a non-existent spec directory returns an error
      When I run "sdd.mjs audit --spec .sdd/project/specs/DOES-NOT-EXIST"
      Then the command should exit with a non-zero status
      And the output should mention "No state.json found"
