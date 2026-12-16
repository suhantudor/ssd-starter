import { When } from "../fixtures";

When("I click the button {string}", async ({ page }, label: string) => {
  await page.getByRole("button", { name: label }).first().click();
});

When("I fill {string} with {string}", async ({ page }, label: string, value: string) => {
  await page.getByLabel(label).first().fill(value);
});

When("I reload the page", async ({ page }) => {
  await page.reload();
});
