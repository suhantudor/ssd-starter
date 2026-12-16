/**
 * Starter headless TypeScript BDD test using @amiceli/vitest-cucumber.
 * Install: yarn add -D vitest @amiceli/vitest-cucumber
 */
import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";

const feature = await loadFeature(".sdd/project/specs/EXAMPLE-000/scenarios/api.feature");

describeFeature(feature, ({ Scenario }) => {
  Scenario("Example scenario", ({ When, Then }) => {
    When("I execute the operation", () => {
      // Arrange & invoke domain logic
    });

    Then("the expected outcome holds", () => {
      // Assert invariants
    });
  });
});
