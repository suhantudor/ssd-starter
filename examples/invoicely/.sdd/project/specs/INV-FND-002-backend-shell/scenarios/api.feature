@foundation @backend @API-001 @happy-path @spec:INV-FND-002
Feature: Backend shell
  Scenario: Health endpoint responds
    Given the app is running
    When I request GET /api/health
    Then the response status is 200

  @auth
  Scenario: Protected route requires a session
    Given no session cookie
    When I request GET /api/admin/users
    Then the response status is 401
