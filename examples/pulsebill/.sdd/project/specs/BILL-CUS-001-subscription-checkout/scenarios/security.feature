@web @api @security @spec:BILL-CUS-001
Feature: Subscription checkout authentication, isolation, and security boundaries
  As a security-conscious platform operator
  I want unauthenticated, unauthorized, and cross-tenant requests blocked without leaking secrets
  So that customer billing data and privileged refund operations remain protected

  Rule: Access boundaries, tenant isolation, and secret redaction are enforced

    @customer @auth
    Scenario: Unauthenticated request to customer subscriptions is rejected
      When I send a GET request to "/api/customer/subscriptions"
      Then the response status should be at least 401

    @admin @auth
    Scenario: Customer role cannot issue privileged admin refund
      Given I am authenticated with the "customer" storage state
      When I send a POST request to "/api/admin/subscriptions/sub_123/refund" with JSON body:
        """
        { "reason": "duplicate_charge" }
        """
      Then the response status should be at least 401

    @customer @auth
    Scenario: Customer cannot read another tenant's invoice record
      Given I am authenticated with the "customer" storage state
      When I send a GET request to "/api/customer/invoices/inv_other_tenant_001"
      Then the response should not be ok

    @customer @security
    Scenario: Checkout error response never exposes Stripe live secret keys
      Given I am authenticated with the "customer" storage state
      When I send a POST request to "/api/subscriptions/checkout" with JSON body:
        """
        {}
        """
      Then the response should not be ok
      And the response body should not contain "sk_live_"
