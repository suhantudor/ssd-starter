@web @customer @api @spec:BILL-CUS-002
Feature: Workspace team seat management API
  As a workspace admin on a paid PulseBill plan
  I want to invite team members while respecting plan seat policies
  So that seat access and monthly billing stay synchronized

  Rule: Draft seat allocation and limit contracts are enforced

    @happy-path
    Scenario: Workspace admin invites a new team seat successfully
      Given I am authenticated with the "customer" storage state
      When I send a POST request to "/api/team/seats" with JSON body:
        """
        {
          "email": "teammate@acme.example",
          "role": "member"
        }
        """
      Then the response status should be 200
      And the JSON body should have boolean "success" equal to true

    @validation
    Scenario: Invalid seat invitation email is rejected with 400
      Given I am authenticated with the "customer" storage state
      When I send a POST request to "/api/team/seats" with JSON body:
        """
        {
          "email": "not-an-email",
          "role": "member"
        }
        """
      Then the response status should be 400
      And the JSON error code should match "ERR_BILL_INVALID_SEAT_INPUT"

    @conflict
    Scenario: Inviting a seat beyond the plan limit returns 409 conflict
      Given I am authenticated with the "customer" storage state
      When I send a POST request to "/api/team/seats" with JSON body:
        """
        {
          "email": "overflow@acme.example",
          "role": "member"
        }
        """
      Then the response status should be 409
      And the JSON error code should match "ERR_BILL_SEAT_LIMIT_REACHED"
