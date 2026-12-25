@web @db @spec:BILL-FND-003
Feature: Database Foundation (Database Foundation)
  As a backend and platform engineer
  I want migrations, connection pooling, and access boundaries enforced
  So that application data stays reliable, reversible, and isolated

  Rule: Database infrastructure applies cleanly and enforces integrity and isolation

    @happy-path
    Scenario: Forward migrations apply cleanly and connection pool passes health check
      Given a clean target database with valid connection settings
      When pending migrations execute and the pool runs a readiness check
      Then the schema reaches the expected version and the readiness check succeeds

    @validation
    Scenario: Schema constraints and tenant access policies reject invalid writes
      Given a database write violates a required constraint or policy
      When the mutation is executed
      Then the database rejects the write and leaves existing rows unchanged

    @security
    Scenario: Unauthenticated or cross-tenant database access is denied
      Given a query executes outside an authorized tenant scope
      When row-level or repository access rules are evaluated
      Then cross-tenant records are denied and not returned
