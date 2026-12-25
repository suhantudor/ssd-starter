@mobile @spec:<ID>
Feature: <Feature Title> (Mobile)

  @happy-path
  Scenario: Primary mobile user flow succeeds on target OS
    Given the app is launched on a supported mobile device
    When the user completes the primary interaction
    Then the expected state is persisted and rendered cleanly

  @validation
  Scenario: Offline or intermittent network degrades gracefully
    Given the device loses network connectivity
    When the user submits an action
    Then the app queues or surfaces a clear retryable error
