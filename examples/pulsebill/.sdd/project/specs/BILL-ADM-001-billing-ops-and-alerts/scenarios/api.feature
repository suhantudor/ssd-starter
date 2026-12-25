@web @admin @api @spec:BILL-ADM-001
Feature: Admin dunning alerts API
  As a PulseBill billing operator
  I want to inspect failed-payment dunning alerts and retry them safely
  So that overdue invoices are recovered without manual database edits

  Rule: Happy path and error contracts are enforced

    @happy-path
    Scenario: Admin listing dunning alerts returns alert array
      Given I am authenticated with the "admin" storage state
      When I send a GET request to "/api/admin/dunning/alerts"
      Then the response status should be 200
      And the JSON body should have boolean "success" equal to true
      And the JSON path "data.alerts" should be an array

    @validation
    Scenario: Invalid alert retry payload is rejected with validation error
      Given I am authenticated with the "admin" storage state
      When I send a POST request to "/api/admin/dunning/alerts/retry" with JSON body:
        """
        {}
        """
      Then the response status should be 400
      And the JSON error code should match "ERR_BILL_INVALID_ALERT_INPUT"

    @not-found
    Scenario: Requesting a missing dunning alert returns 404
      Given I am authenticated with the "admin" storage state
      When I send a GET request to "/api/admin/dunning/alerts/alt_missing"
      Then the response status should be 404
      And the JSON error code should match "ERR_BILL_ALERT_NOT_FOUND"
