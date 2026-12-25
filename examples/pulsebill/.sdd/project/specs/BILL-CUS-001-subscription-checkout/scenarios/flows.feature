@web @customer @ui @flow @spec:BILL-CUS-001
Feature: Billing profile end-to-end user flows
  As an authenticated workspace owner
  I want billing profile updates to persist across page reloads
  So that invoice receipts always reach the right finance inbox

  Rule: Stateful user mutations persist across reloads and invalid inputs show feedback

    @happy-path
    Scenario: Customer updates billing email and change persists after reload
      Given I am authenticated with the "customer" storage state
      When I navigate to "/billing"
      And I fill "Billing email" with "finance@acme.example"
      And I click the button "Update billing email"
      Then I should see text "Saved"
      When I reload the page
      Then I should see text "finance@acme.example"

    @validation
    Scenario: Blank billing email submission shows validation feedback without saving
      Given I am authenticated with the "customer" storage state
      When I navigate to "/billing"
      And I fill "Billing email" with ""
      And I click the button "Update billing email"
      Then I should see text "required"
