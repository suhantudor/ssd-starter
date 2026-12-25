@web @customer @ui @spec:BILL-CUS-001
Feature: Billing dashboard and invoice UI views
  As an authenticated customer
  I want my billing dashboard and invoice pages to render accurately and handle missing invoices
  So that I can inspect my current plan and invoice history

  Rule: UI routes render billing state and handle missing records gracefully

    @happy-path
    Scenario: Billing dashboard renders current plan heading and email action
      Given I am authenticated with the "customer" storage state
      When I navigate to "/billing"
      Then the page should load successfully
      And the page should display a main heading
      And I should see button "Update billing email"

    @not-found
    Scenario: Missing invoice detail page displays not-found UI state
      Given I am authenticated with the "customer" storage state
      When I navigate to "/billing/invoices/inv_missing"
      Then I should see text "Invoice not found"
