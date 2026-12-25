@web @ui @spec:BILL-FND-005
Feature: Frontend Core & App Shell UI views
  As a <user persona>
  I want the Frontend Core & App Shell pages to render expected content and handle missing records gracefully
  So that users get a reliable interface

  Rule: UI routes render primary content and handle missing states

    @happy-path
    Scenario: Primary page renders expected heading and content
      When I navigate to "/..."
      Then the page should load successfully
      And the page should display a main heading

    @not-found
    Scenario: Missing resource displays not-found UI state
      When I navigate to "/.../non-existent-id"
      Then I should see text "Page not found"
