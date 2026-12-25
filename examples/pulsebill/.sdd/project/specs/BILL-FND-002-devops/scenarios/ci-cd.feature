@web @cicd @spec:BILL-FND-002
Feature: DevOps, CI/CD & Infrastructure (CI/CD Pipelines & Rollback)
  As a platform and release engineer
  I want automated pull-request gates, safe secret handling, and verified rollback paths
  So that regressions are blocked before merge and deployments recover quickly from failures

  Rule: CI/CD gates enforce quality checks and protect secrets and production availability

    @happy-path
    Scenario: PR pipeline runs lint, tests, build, and SDD CI gate cleanly
      Given a pull request with valid code and drift-free specifications
      When the CI pipeline executes required verification jobs
      Then lint, test, build, and SDD CI gate checks all pass

    @validation
    Scenario: Failing test, lint, or SDD gate blocks merge and deployment
      Given a pull request with a failing test or drifted specification
      When the CI pipeline runs required branch checks
      Then the pipeline fails and blocks merge and downstream deployment

    @security
    Scenario: Secret values are redacted from CI logs and failed healthchecks trigger rollback
      Given deployment secrets and post-deploy smoke checks are configured
      When a deployment step logs diagnostics or fails its readiness healthcheck
      Then secret values remain masked in logs and the release rolls back to the previous healthy artifact
