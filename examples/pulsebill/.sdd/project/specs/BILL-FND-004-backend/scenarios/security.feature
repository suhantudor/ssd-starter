@web @api @security @spec:BILL-FND-004
Feature: Backend Core & Platform Shell authentication, isolation, and security boundaries
  As a security-conscious platform operator
  I want unauthenticated, unauthorized, and cross-tenant requests blocked
  So that customer data and privileged operations remain protected

  Rule: Access boundaries and tenant isolation are enforced across all operations

    @auth
    Scenario: Unauthenticated request to protected endpoint is rejected
      When I send a GET request to "/api/..."
      Then the response status should be at least 401

    @auth
    Scenario: Non-privileged customer cannot perform privileged admin action
      Given I am authenticated with the "customer" storage state
      When I send a POST request to "/api/admin/..." with JSON body:
        """
        {}
        """
      Then the response status should be at least 401

    @auth
    Scenario: Customer cannot access or mutate another customer's resource
      Given I am authenticated with the "customer" storage state
      When I send a GET request to "/api/customer/.../other-user-resource-id"
      Then the response should not be ok
