@web @ui @perf @spec:BILL-FND-005
Feature: Frontend Core & App Shell performance and Core Web Vitals budgets
  As a visitor using the application across devices and networks
  I want fast initial rendering, stable layout, responsive input, and clean runtime execution
  So that the interface feels instant and stays within defined asset budgets

  Rule: Core Web Vitals, bundle budgets, and runtime stability are enforced

    @happy-path
    Scenario: Primary route meets Core Web Vitals budgets with zero console errors
      When I navigate to "/..."
      Then the page should load within the LCP, CLS, and INP performance budgets
      And zero console errors or uncaught exceptions are emitted

    @validation
    Scenario: Oversized bundles or unoptimized critical assets fail budget checks
      Given the production build output for the application
      When bundle size and asset budget checks execute
      Then JavaScript, CSS, and critical image payloads remain within configured limits
