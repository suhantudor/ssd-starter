@web @api @spec:BILL-FND-004
Feature: Backend Core & Platform Shell
  As a <user persona>
  I want to <perform action>
  So that <expected outcome>

  Rule: Happy path and error contracts are enforced

    @happy-path
    Scenario: <Primary success behavior>
      When I send a GET request to "/api/..."
      Then the response status should be 200
      And the JSON body should have boolean "success" equal to true

    @validation
    Scenario: <Invalid input is rejected>
      When I send a POST request to "/api/..." with JSON body:
        """
        {}
        """
      Then the response status should be 400

    @not-found
    Scenario: <Missing resource returns 404>
      When I send a GET request to "/api/.../non-existent-id"
      Then the response status should be 404
