@foundation @backend @ENV-001 @happy-path @spec:INV-FND-001
Feature: Environment validation
  Scenario: Valid environment starts
    Given all required environment variables are set
    Then startup validation passes
    And secret values are redacted in logs

  @validation
  Scenario: Missing database URL fails fast
    Given DATABASE_URL is missing
    Then startup fails with ERR_INV_INVALID_ENV
