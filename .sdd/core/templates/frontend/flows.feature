@web @ui @flow @spec:<ID>
Feature: <Feature Title> end-to-end user flows
  As a <user persona>
  I want to complete stateful actions and see persisted updates after reloading
  So that <expected outcome>

  Rule: Stateful user mutations persist across reloads and invalid inputs show feedback

    @happy-path
    Scenario: User completes primary workflow and changes persist after reload
      When I navigate to "/..."
      And I fill "Field Label" with "Example value"
      And I click the button "Save"
      Then I should see text "Saved"
      When I reload the page
      Then I should see text "Example value"

    @validation
    Scenario: Invalid form submission displays validation feedback without saving
      When I navigate to "/..."
      And I click the button "Save"
      Then I should see text "required"
