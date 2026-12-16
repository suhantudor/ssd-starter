import type { APIResponse } from "@playwright/test";
import { test as base, createBdd } from "playwright-bdd";

export interface ApiScenarioContext {
  lastResponse: APIResponse | null;
  lastJson: unknown;
  lastText: string;
}

export const test = base.extend<{ apiCtx: ApiScenarioContext }>({
  apiCtx: async ({}, use) => {
    await use({ lastResponse: null, lastJson: null, lastText: "" });
  },
});

export const { Given, When, Then } = createBdd(test);
