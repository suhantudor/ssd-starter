@web @ui @WEB-001 @happy-path @spec:INV-WEB-001
Feature: Public pricing
  Scenario: Visitor opens the pricing page
    Given a visitor on /pricing
    Then the page shows all active plans
