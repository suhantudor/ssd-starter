import type { APIResponse } from "@playwright/test";
import { test as base, createBdd } from "playwright-bdd";

export interface ApiScenarioContext {
  lastResponse: APIResponse | null;
  lastJson: unknown;
  lastText: string;
}

export interface CliScenarioContext {
  lastExitCode: number | null;
  lastStdout: string;
  lastStderr: string;
}

export async function captureApiResponse(apiCtx: ApiScenarioContext, response: APIResponse) {
  apiCtx.lastResponse = response;
  apiCtx.lastText = await response.text();
  try {
    apiCtx.lastJson = JSON.parse(apiCtx.lastText);
  } catch {
    apiCtx.lastJson = null;
  }
}

export const test = base.extend<{ apiCtx: ApiScenarioContext; cliCtx: CliScenarioContext }>({
  apiCtx: async ({}, use) => {
    await use({ lastResponse: null, lastJson: null, lastText: "" });
  },
  cliCtx: async ({}, use) => {
    await use({ lastExitCode: null, lastStdout: "", lastStderr: "" });
  },
});

export const { Given, When, Then } = createBdd(test);
