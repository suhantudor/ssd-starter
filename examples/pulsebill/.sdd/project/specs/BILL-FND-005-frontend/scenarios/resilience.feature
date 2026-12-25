@web @ui @resilience @spec:BILL-FND-005
Feature: Frontend Core & App Shell route guards and error resilience
  As an application user
  I want protected routes guarded and unexpected failures handled with recoverable UI
  So that unauthorized visits redirect safely and runtime or network errors never cause blank screens

  Rule: Auth guards protect private routes and error boundaries degrade gracefully

    @auth
    Scenario: Unauthenticated visit to protected route redirects preserving return URL
      Given I am not authenticated
      When I navigate to "/protected-route"
      Then I should be redirected to the sign-in page with the return URL preserved

    @happy-path
    Scenario: Global error boundary renders fallback UI with working retry action
      Given a route or API request responds with a 500 server error
      When I navigate to "/..." and click the retry action after recovery
      Then a recoverable error fallback renders instead of a blank screen
      And retrying restores the expected page content

    @edge-case
    Scenario: Offline or timed-out network request surfaces clear recovery feedback
      Given the client network connection is unavailable or times out
      When a data fetch is initiated on "/..."
      Then the UI displays an offline or retry state without throwing an uncaught crash
