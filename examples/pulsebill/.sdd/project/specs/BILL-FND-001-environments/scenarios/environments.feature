@web @env @spec:BILL-FND-001
Feature: Environments & Runtime Config (Environments)
  As a platform operator
  I want environment variables, configuration parity, and secret handling enforced
  So that every deployment boots safely without leaking sensitive values

  Rule: Environment configuration is validated and secrets remain redacted

    @happy-path
    Scenario: Valid environment configuration loads across target environments
      Given all required environment variables are set with valid values
      When the application configuration loader executes
      Then typed configuration initializes without errors

    @validation
    Scenario: Missing or malformed required environment variable fails fast at startup
      Given a required environment variable is missing or fails schema validation
      When the application attempts to boot
      Then startup fails immediately with a clear diagnostic naming the invalid key

    @security
    Scenario: Secret values are redacted from logs and error responses
      Given secret environment variables are configured
      When configuration errors or diagnostic summaries are emitted
      Then secret values are masked and never printed in plaintext
