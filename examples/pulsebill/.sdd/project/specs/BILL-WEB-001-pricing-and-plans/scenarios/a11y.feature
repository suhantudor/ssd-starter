@web @ui @a11y @spec:BILL-WEB-001
Feature: Pricing pages accessibility compliance
  As a keyboard or assistive-technology user
  I want semantic landmarks, heading hierarchy, image alt text, and accessible form feedback
  So that comparing plans and contacting sales works without barriers

  Rule: Semantic structure, keyboard focus, and accessible error states are preserved

    @happy-path
    Scenario: Pricing page exposes main landmark, single H1, and image alt attributes
      When I navigate to "/pricing"
      Then the page should load successfully
      And the page should have a main landmark
      And the page should have a single level-1 heading
      And all images on the page should have alt attributes

    @happy-path
    Scenario: Keyboard Tab navigation moves focus to an interactive element on pricing
      When I navigate to "/pricing"
      And I press the "Tab" key
      Then an interactive element should be focused

    @validation
    Scenario: Empty Enterprise inquiry submission shows visible validation feedback
      When I navigate to "/pricing/enterprise"
      And I click the button "Submit"
      Then I should see text "required"
