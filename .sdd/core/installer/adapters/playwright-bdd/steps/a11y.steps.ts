import { expect } from "@playwright/test";

import { Then, When } from "../fixtures";

Then("the page should have a main landmark", async ({ page }) => {
  await expect(page.getByRole("main").first()).toBeVisible();
});

Then("the page should have a single level-1 heading", async ({ page }) => {
  await expect(page.locator("h1")).toHaveCount(1);
});

Then("all images on the page should have alt attributes", async ({ page }) => {
  await expect(page.locator("img:not([alt])")).toHaveCount(0);
});

When("I press the {string} key", async ({ page }, key: string) => {
  await page.keyboard.press(key);
});

Then("an interactive element should be focused", async ({ page }) => {
  await expect
    .poll(() => page.evaluate(() => Boolean(document.activeElement && document.activeElement !== document.body)))
    .toBe(true);
});
