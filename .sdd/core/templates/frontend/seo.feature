@web @ui @seo @spec:<ID>
Feature: <Feature Title> SEO metadata and canonical routing
  As a visitor arriving from search engines or shared links
  I want accurate document titles, meta descriptions, canonical links, structured data, and clean redirects
  So that public pages index properly without broken metadata

  Rule: Public marketing and content pages emit complete metadata and handle unknown slugs cleanly

    @happy-path
    Scenario: Public page renders title, meta description, canonical link, and JSON-LD
      When I navigate to "/..."
      Then the page should load successfully
      And the page title should contain "<Feature Title>"
      And the page should have a meta description
      And the page should have a canonical link
      And the page should include JSON-LD structured data

    @happy-path
    Scenario: Legacy URL redirects cleanly to the canonical route
      When I navigate to "/legacy-path"
      Then the page pathname should be "/..."
      And the page should load successfully

    @not-found
    Scenario: Unknown slug renders not-found UI state cleanly
      When I navigate to "/.../non-existent-slug"
      Then I should see text "Page not found"
