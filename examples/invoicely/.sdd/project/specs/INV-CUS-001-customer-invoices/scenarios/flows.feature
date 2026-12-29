@customer @api @CUS-001 @happy-path @spec:INV-CUS-001
Feature: Customer invoices
  Scenario: Customer lists invoices
    Given an authenticated customer
    When I request GET /api/customer/invoices
    Then the response status is 200
    And every invoice belongs to my workspace

  @validation
  Scenario: Draft invoice needs at least one line
    Given a draft invoice with no lines
    When I submit the invoice
    Then the response status is 400
    And the error code is ERR_INV_INVALID_INVOICE

  @not-found
  Scenario: Unknown invoice id returns 404
    When I request an invoice that does not exist
    Then the response status is 404
