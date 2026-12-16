import { expect } from "@playwright/test";

import { Then, When } from "../fixtures";

When("I navigate to {string}", async ({ page }, url: string) => {
  await page.goto(url);
});

Then("the page URL should contain {string}", async ({ page }, fragment: string) => {
  await expect(page).toHaveURL(new RegExp(fragment));
});

Then("the page pathname should be {string}", async ({ page }, expectedPath: string) => {
  await expect.poll(() => new URL(page.url()).pathname).toBe(expectedPath);
});

Then("the page should load successfully", async ({ page }) => {
  await expect(page.locator("body")).toBeVisible();
});

Then("the page should display a main heading", async ({ page }) => {
  await expect(page.getByRole("heading").first()).toBeVisible();
});

Then("the page should display a footer", async ({ page }) => {
  await expect(page.locator("footer").first()).toBeVisible();
});

Then("I should see heading {string}", async ({ page }, heading: string) => {
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
});

Then("I should see text {string}", async ({ page }, text: string) => {
  await expect(page.getByText(text).first()).toBeVisible();
});

Then("I should not see text {string}", async ({ page }, text: string) => {
  await expect(page.getByText(text)).toHaveCount(0);
});

Then("I should see button {string}", async ({ page }, label: string) => {
  await expect(page.getByRole("button", { name: label }).first()).toBeVisible();
});

Then("I should see link {string} pointing to {string}", async ({ page }, label: string, href: string) => {
  await expect(page.locator(`a[href="${href}"]`).filter({ hasText: label }).first()).toBeVisible();
});

Then("the page should not contain input of type {string}", async ({ page }, inputType: string) => {
  await expect(page.locator(`input[type="${inputType}"]`)).toHaveCount(0);
});
