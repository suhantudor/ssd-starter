@web @ui @seo @spec:BILL-WEB-001
Feature: Pricing pages SEO metadata and canonical routing
  As a visitor arriving from search engines or shared links
  I want accurate document titles, meta descriptions, canonical links, structured data, and clean redirects
  So that public pricing pages index properly without duplicate URLs

  Rule: Public marketing and content pages emit complete metadata and handle unknown slugs cleanly

    @happy-path
    Scenario: Pricing page emits title, meta description, canonical link, and JSON-LD
      When I navigate to "/pricing"
      Then the page should load successfully
      And the page title should contain "Pricing"
      And the page should have a meta description
      And the page should have a canonical link
      And the page should include JSON-LD structured data

    @happy-path
    Scenario: Legacy plans URL redirects cleanly to canonical pricing route
      When I navigate to "/plans"
      Then the page pathname should be "/pricing"
      And the page should load successfully

    @not-found
    Scenario: Unknown pricing slug renders not-found state cleanly
      When I navigate to "/pricing/non-existent-plan"
      Then I should see text "Page not found"
