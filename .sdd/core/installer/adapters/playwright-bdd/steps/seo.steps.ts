import { expect } from "@playwright/test";

import { Then } from "../fixtures";

Then("the page title should contain {string}", async ({ page }, expected: string) => {
  await expect(page).toHaveTitle(new RegExp(expected, "i"));
});

Then("the page should have a meta description", async ({ page }) => {
  const content = await page.locator('meta[name="description"]').first().getAttribute("content");
  expect(content?.trim().length ?? 0).toBeGreaterThan(0);
});

Then("the page should have a canonical link", async ({ page }) => {
  const href = await page.locator('link[rel="canonical"]').first().getAttribute("href");
  expect(href?.trim().length ?? 0).toBeGreaterThan(0);
});

Then("the page should include JSON-LD structured data", async ({ page }) => {
  await expect(page.locator('script[type="application/ld+json"]').first()).toBeAttached();
});
