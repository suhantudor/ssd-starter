@web @customer @api @spec:BILL-CUS-001
Feature: Subscription checkout and invoice API
  As an authenticated PulseBill customer
  I want to start a subscription checkout session and view my invoices
  So that I can manage my workspace billing reliably

  Rule: Checkout validation, conflict handling, and invoice lookups are enforced

    @happy-path
    Scenario: Creating a checkout session returns a Stripe checkout URL
      Given I am authenticated with the "customer" storage state
      When I send a POST request to "/api/subscriptions/checkout" with JSON body:
        """
        {
          "planId": "00000000-0000-4000-8000-000000000101",
          "currency": "USD",
          "interval": "month"
        }
        """
      Then the response status should be 200
      And the JSON body should have boolean "success" equal to true
      And the JSON path "data.checkoutUrl" should exist

    @validation
    Scenario: Empty checkout request payload is rejected with validation error
      Given I am authenticated with the "customer" storage state
      When I send a POST request to "/api/subscriptions/checkout" with JSON body:
        """
        {}
        """
      Then the response status should be 400
      And the JSON error code should match "ERR_BILL_INVALID_CHECKOUT_INPUT"

    @conflict
    Scenario: Starting checkout with an active subscription returns 409 conflict
      Given I am authenticated with the "customer" storage state
      When I send a POST request to "/api/subscriptions/checkout" with JSON body:
        """
        {
          "planId": "00000000-0000-4000-8000-000000000102",
          "currency": "USD",
          "interval": "year"
        }
        """
      Then the response status should be 409
      And the JSON error code should match "ERR_BILL_SUBSCRIPTION_EXISTS"

    @not-found
    Scenario: Requesting a missing customer invoice returns 404
      Given I am authenticated with the "customer" storage state
      When I send a GET request to "/api/customer/invoices/inv_missing"
      Then the response status should be 404
      And the JSON error code should match "ERR_BILL_INVOICE_NOT_FOUND"
