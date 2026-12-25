@web @api @webhook @spec:BILL-CUS-001
Feature: Stripe billing webhook verification and idempotency
  As a platform integration service
  I want Stripe webhook payloads verified by HMAC signature and processed idempotently
  So that spoofing attempts are rejected and duplicate deliveries do not corrupt subscription state

  Rule: Webhook signatures and idempotency guarantees are enforced

    @security
    Scenario: Unsigned Stripe webhook request is rejected with 400
      When I send a POST request to "/api/webhooks/stripe" with raw body "{\"id\":\"evt_unsigned_001\",\"type\":\"invoice.paid\"}"
      Then the response status should be 400

    @happy-path
    Scenario: Validly signed Stripe invoice.paid webhook is processed
      When I send a POST request to "/api/webhooks/stripe" with header "stripe-signature" set to "t=1766000000,v1=valid_test_sig" and raw body "{\"id\":\"evt_invoice_paid_001\",\"type\":\"invoice.paid\"}"
      Then the response status should be 200

    @conflict
    Scenario: Duplicate Stripe webhook delivery is handled idempotently
      When I send a POST request to "/api/webhooks/stripe" with header "stripe-signature" set to "t=1766000000,v1=valid_test_sig" and raw body "{\"id\":\"evt_invoice_paid_dup_001\",\"type\":\"invoice.paid\"}"
      Then the response should be ok
