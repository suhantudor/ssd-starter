@hooks @spec:SDD-001
Feature: Phase Guard & Spec Drift Detection
  As a repository owner
  I want PreToolUse hooks to guard protected paths and detect post-approval spec drift
  So that code changes never diverge silently from approved specifications

  Rule: Protected paths require an approved, non-drifted specification

    @happy-path
    Scenario: Approved non-drifted spec allows edits to protected paths
      Given guard mode is "strict" for protected path "src/"
      And spec "SDD-001" is approved in phase "IMPLEMENT" with no drift
      When a PreToolUse write targets "src/app/page.tsx"
      Then phase-guard should return decision "allow"

    @auth
    Scenario: Unapproved spec blocks edits to protected paths in strict mode
      Given guard mode is "strict" for protected path "src/"
      And spec "SDD-001" is unapproved in phase "SPEC"
      When a PreToolUse write targets "src/app/page.tsx"
      Then phase-guard should return decision "deny"
      And the deny reason should instruct the agent to approve spec.md and scenarios first

    @conflict
    Scenario: Editing a feature file after approval triggers drift protection
      Given guard mode is "strict" for protected path "src/"
      And spec "SDD-001" is approved in phase "IMPLEMENT"
      When "scenarios/cli.feature" is modified without re-running "sdd.mjs approve"
      And a PreToolUse write targets "src/app/page.tsx"
      Then phase-guard should return decision "deny"
      And the deny reason should mention "drift"
