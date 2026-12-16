import { expect } from "@playwright/test";

import { Given, Then } from "../fixtures";

Given("I am authenticated with the {string} storage state", async ({}, _role: string) => {
  // Authentication storage state is configured at the Playwright project level.
});

Then("the response status should be at least {int}", async ({ apiCtx }, minStatus: number) => {
  expect(apiCtx.lastResponse, "Expected an API response to be captured").not.toBeNull();
  expect(apiCtx.lastResponse?.status()).toBeGreaterThanOrEqual(minStatus);
});

Then("the response body should not contain {string}", async ({ apiCtx }, snippet: string) => {
  expect(apiCtx.lastResponse, "Expected an API response to be captured").not.toBeNull();
  expect(apiCtx.lastText.toLowerCase()).not.toContain(snippet.toLowerCase());
});
