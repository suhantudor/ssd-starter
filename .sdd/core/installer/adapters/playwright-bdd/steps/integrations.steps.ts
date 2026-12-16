import { expect } from "@playwright/test";

import { captureApiResponse, Then, When } from "../fixtures";

When(
  "I send a {word} request to {string} with header {string} set to {string}",
  async ({ request, apiCtx }, method: string, path: string, headerName: string, headerValue: string) => {
    const response = await request.fetch(path, {
      method: method.toUpperCase(),
      headers: { [headerName]: headerValue },
    });
    await captureApiResponse(apiCtx, response);
  }
);

When(
  "I send a {word} request to {string} with header {string} set to {string} and JSON body:",
  async (
    { request, apiCtx },
    method: string,
    path: string,
    headerName: string,
    headerValue: string,
    docString: string
  ) => {
    const parsed = JSON.parse(docString);
    const response = await request.fetch(path, {
      method: method.toUpperCase(),
      headers: { [headerName]: headerValue },
      data: parsed,
    });
    await captureApiResponse(apiCtx, response);
  }
);

Then("the response header {string} should exist", async ({ apiCtx }, headerName: string) => {
  expect(apiCtx.lastResponse, "Expected an API response to be captured").not.toBeNull();
  const headers = apiCtx.lastResponse?.headers() ?? {};
  const actual = headers[headerName.toLowerCase()];
  expect(actual, `Expected response header "${headerName}" to exist`).toBeDefined();
  expect(actual?.trim().length ?? 0).toBeGreaterThan(0);
});
