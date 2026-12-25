@web @api @spec:BILL-WEB-001
Feature: Pricing catalog API
  As a prospective customer or PulseBill admin
  I want to fetch public plans in my preferred currency and manage plan tiers safely
  So that pricing stays accurate and free of duplicate slugs

  Rule: Happy path and error contracts are enforced

    @happy-path
    Scenario: Listing active plans in EUR for annual billing succeeds
      When I send a GET request to "/api/plans?currency=EUR&interval=year"
      Then the response status should be 200
      And the JSON body should have boolean "success" equal to true
      And the JSON path "data.plans" should be an array

    @validation
    Scenario: Unsupported currency query parameter returns validation error
      When I send a GET request to "/api/plans?currency=JPY"
      Then the response status should be 400
      And the JSON error code should match "ERR_BILL_INVALID_CURRENCY"

    @not-found
    Scenario: Requesting an unknown plan slug returns 404
      When I send a GET request to "/api/plans/non-existent-plan"
      Then the response status should be 404
      And the JSON error code should match "ERR_BILL_PLAN_NOT_FOUND"

    @admin @conflict
    Scenario: Admin creating a plan with a duplicate slug receives 409 conflict
      Given I am authenticated with the "admin" storage state
      When I send a POST request to "/api/admin/plans" with JSON body:
        """
        {
          "slug": "starter",
          "name": "Starter Duplicate",
          "prices": [{ "currency": "USD", "interval": "month", "unitAmountCents": 2900 }]
        }
        """
      Then the response status should be 409
      And the JSON error code should match "ERR_BILL_PLAN_SLUG_EXISTS"
