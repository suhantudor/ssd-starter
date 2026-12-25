@web @api @integration @spec:<ID>
Feature: <Feature Title> external integrations
  As a platform backend service
  I want outbound third-party integrations to validate payloads and degrade safely on upstream failures
  So that media, email, billing, and market-data dependencies remain reliable

  Rule: Outbound integration calls are validated and handle upstream errors safely

    @happy-path
    Scenario: Outbound integration succeeds with expected response shape
      When I send a POST request to "/api/..." with JSON body:
        """
        {}
        """
      Then the response status should be 200
      And the JSON body should have boolean "success" equal to true

    @validation
    Scenario: Invalid integration parameters are rejected before calling upstream
      When I send a POST request to "/api/..." with JSON body:
        """
        {}
        """
      Then the response status should be 400

    @security
    Scenario: Upstream failure degrades safely without exposing internal credentials
      When I send a GET request to "/api/..."
      Then the response should not be ok
      And the response body should contain "error"
