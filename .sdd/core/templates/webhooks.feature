@web @api @webhook @spec:<ID>
Feature: <Feature Title> webhooks and integrations
  As a platform integration service
  I want webhook payloads verified by signature and processed idempotently
  So that spoofing attempts are rejected and duplicate deliveries do not corrupt state

  Rule: Webhook signatures and idempotency guarantees are enforced

    @security
    Scenario: Unsigned or invalidly signed webhook request is rejected
      When I send a POST request to "/api/integrations/..." with raw body "{}"
      Then the response status should be 400

    @happy-path
    Scenario: Validly signed webhook event is accepted and processed
      When I send a POST request to "/api/integrations/..." with header "x-webhook-signature" set to "<valid-signature>" and raw body "{}"
      Then the response status should be 200

    @conflict
    Scenario: Duplicate webhook delivery is handled idempotently without reapplying side effects
      When I send a POST request to "/api/integrations/..." with header "x-webhook-signature" set to "<valid-signature>" and raw body "{\"id\":\"evt_duplicate\"}"
      Then the response should be ok
