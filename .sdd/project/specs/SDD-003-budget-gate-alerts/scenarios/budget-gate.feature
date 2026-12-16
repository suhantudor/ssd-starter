@hooks @cli @spec:SDD-003
Feature: PreInvocation Budget Gate & Soft-Warn Alerts
  As a team lead controlling agent execution spend
  I want debounced soft warnings and enforceable hard budget caps
  So that runaway loops stop before exceeding a feature budget

  Rule: Budget thresholds are enforced per active spec without affecting non-SDD sessions

    @happy-path
    Scenario: Reaching the soft budget threshold injects a one-time warning
      Given active spec "SDD-003" has a $3.00 budget with 75% softWarnPct
      And current spend in "expense-report.json" is $2.30
      When PreInvocation triggers "budget-gate.mjs" twice
      Then the first invocation should inject a "Budget Warning" system message
      And the second invocation should not duplicate the warning

    @auth
    Scenario: Reaching the hard budget cap terminates execution unless bypassed
      Given active spec "SDD-003" has a $3.00 budget with 100% hardStopPct
      And current spend in "expense-report.json" is $3.05
      And "budgetHardCapBypass" is false
      When PreInvocation triggers "budget-gate.mjs"
      Then "terminationBehavior" should equal "terminate"
      And the error message should explain how to raise budgetUsd or set budgetHardCapBypass

    @happy-path
    Scenario: Setting budgetHardCapBypass allows execution past the hard cap
      Given active spec "SDD-003" has spend above 100% of its budget
      And "budgetHardCapBypass" is set to true in "state.json"
      When PreInvocation triggers "budget-gate.mjs"
      Then "terminationBehavior" should be empty

    @validation
    Scenario: Non-SDD sessions without an active spec never trigger budget termination
      Given all specs in ".sdd/project/specs/" have "active" equal to false
      When PreInvocation triggers "budget-gate.mjs"
      Then "injectSteps" should be empty
      And "terminationBehavior" should be empty
