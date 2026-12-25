@web @ui @a11y @spec:BILL-FND-005
Feature: Frontend Core & App Shell accessibility compliance
  As a keyboard or assistive-technology user
  I want semantic landmarks, heading hierarchy, image alt text, and accessible form feedback
  So that every core workflow is usable without barriers

  Rule: Semantic structure, keyboard focus, and accessible error states are preserved

    @happy-path
    Scenario: Page exposes main landmark, single H1, and alt attributes on images
      When I navigate to "/..."
      Then the page should load successfully
      And the page should have a main landmark
      And the page should have a single level-1 heading
      And all images on the page should have alt attributes

    @happy-path
    Scenario: Keyboard Tab navigation moves focus to an interactive element
      When I navigate to "/..."
      And I press the "Tab" key
      Then an interactive element should be focused

    @validation
    Scenario: Invalid form submission displays visible feedback
      When I navigate to "/..."
      And I click the button "Submit"
      Then I should see text "required"
