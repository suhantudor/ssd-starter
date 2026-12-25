@web @ui @spec:BILL-WEB-001
Feature: Pricing and plan detail UI views
  As a prospective customer
  I want the pricing pages to render expected plan tiers and handle unknown slugs gracefully
  So that I can compare PulseBill plans without broken pages

  Rule: UI routes render primary content and handle missing states

    @happy-path
    Scenario: Pricing overview page renders heading, CTAs, and footer
      When I navigate to "/pricing"
      Then the page should load successfully
      And the page should display a main heading
      And I should see link "Start Free Trial" pointing to "/billing"
      And the page should display a footer

    @happy-path
    Scenario Outline: Individual plan detail pages render for every public tier
      When I navigate to "/pricing/<slug>"
      Then the page should load successfully
      And the page should display a main heading

      Examples:
        | slug       |
        | starter    |
        | growth     |
        | enterprise |

    @not-found
    Scenario: Unknown plan slug displays not-found UI state
      When I navigate to "/pricing/non-existent-plan"
      Then I should see text "Page not found"
