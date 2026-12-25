@web @admin @api @integration @spec:BILL-ADM-001
Feature: Dunning outbound email and Slack integrations
  As a platform backend service
  I want outbound Resend and Slack notifications validated and resilient to upstream failures
  So that failed-payment alerts remain reliable and never leak provider credentials

  Rule: Outbound integration calls are validated and handle upstream errors safely

    @happy-path
    Scenario: Outbound dunning notification succeeds with dispatch header
      Given I am authenticated with the "admin" storage state
      When I send a POST request to "/api/integrations/dunning-notify" with header "x-idempotency-key" set to "idem_dunning_001" and JSON body:
        """
        {
          "invoiceId": "00000000-0000-4000-8000-000000000501",
          "channel": "email",
          "recipient": "finance@acme.example"
        }
        """
      Then the response status should be 200
      And the JSON body should have boolean "success" equal to true
      And the response header "x-dispatch-id" should exist

    @validation
    Scenario: Invalid notification parameters are rejected before calling upstream
      Given I am authenticated with the "admin" storage state
      When I send a POST request to "/api/integrations/dunning-notify" with header "x-idempotency-key" set to "idem_dunning_bad" and JSON body:
        """
        {
          "channel": "pigeon",
          "recipient": "not-an-email"
        }
        """
      Then the response status should be 400
      And the JSON error code should match "ERR_BILL_INVALID_ALERT_INPUT"

    @security
    Scenario: Upstream provider timeout degrades safely without exposing keys
      Given I am authenticated with the "admin" storage state
      When I send a GET request to "/api/integrations/dunning-notify/health?simulate=timeout"
      Then the response should not be ok
      And the response body should contain "error"
      And the response body should not contain "re_live_"
