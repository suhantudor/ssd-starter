import { expect } from "@playwright/test";

import { Then, When } from "../fixtures";

When("I navigate to {string}", async ({ page }, url: string) => {
  await page.goto(url);
});

Then("the page URL should contain {string}", async ({ page }, fragment: string) => {
  await expect(page).toHaveURL(new RegExp(fragment));
});

Then("I should see heading {string}", async ({ page }, heading: string) => {
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
});

Then("I should see text {string}", async ({ page }, text: string) => {
  await expect(page.getByText(text).first()).toBeVisible();
});
