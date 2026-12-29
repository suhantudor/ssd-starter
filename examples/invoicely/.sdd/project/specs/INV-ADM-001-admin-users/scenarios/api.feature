@admin @api @ADM-001 @happy-path @spec:INV-ADM-001
Feature: Admin users
  Scenario: Admin lists users
    Given an authenticated admin
    When I request GET /api/admin/users
    Then the response status is 200
    And only users from my workspace are returned

  @conflict
  Scenario: Duplicate invite is rejected
    Given a user with email "ada@example.com" already exists
    When the admin invites "ada@example.com"
    Then the response status is 409
    And the error code is ERR_INV_USER_EXISTS
