@web @ui @responsive @spec:BILL-FND-005
Feature: Frontend Core & App Shell responsive layout and viewport behavior
  As a user on mobile, tablet, or desktop screens
  I want layouts to adapt cleanly without horizontal overflow or unusable controls
  So that every workflow remains accessible across viewport sizes

  Rule: Viewport breakpoints preserve layout integrity, navigation access, and touch usability

    @happy-path
    Scenario: Primary page renders cleanly across mobile, tablet, and desktop viewports
      When I navigate to "/..." across mobile, tablet, and desktop viewports
      Then the page should have zero horizontal overflow at each breakpoint
      And primary content and navigation controls remain visible and aligned

    @happy-path
    Scenario: Mobile navigation drawer opens, traps focus, and closes cleanly
      Given the viewport is set to a mobile width
      When I open the navigation drawer and select a route or dismiss it
      Then the drawer transitions cleanly and restores keyboard focus

    @validation
    Scenario: Interactive touch targets meet minimum sizing on mobile viewports
      Given the viewport is set to a mobile width
      When primary buttons and links on "/..." are inspected
      Then interactive controls meet minimum tap target dimensions without overlap
