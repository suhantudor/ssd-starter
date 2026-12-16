import { expect } from "@playwright/test";

import { Given, Then, When } from "../fixtures";

function getByPath(obj: unknown, path: string): unknown {
  if (obj === null || obj === undefined) {
    return undefined;
  }
  const segments = path.split(".").filter(Boolean);
  let current: unknown = obj;
  for (const segment of segments) {
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

async function sendRequest(
  request: {
    get: (url: string) => Promise<import("@playwright/test").APIResponse>;
    post: (url: string, options?: { data?: unknown }) => Promise<import("@playwright/test").APIResponse>;
    put: (url: string, options?: { data?: unknown }) => Promise<import("@playwright/test").APIResponse>;
    patch: (url: string, options?: { data?: unknown }) => Promise<import("@playwright/test").APIResponse>;
    delete: (url: string, options?: { data?: unknown }) => Promise<import("@playwright/test").APIResponse>;
  },
  method: string,
  path: string,
  body?: unknown
) {
  const normalized = method.toUpperCase();
  const options = body !== undefined ? { data: body } : undefined;
  switch (normalized) {
    case "GET":
      return await request.get(path);
    case "POST":
      return await request.post(path, options);
    case "PUT":
      return await request.put(path, options);
    case "PATCH":
      return await request.patch(path, options);
    case "DELETE":
      return await request.delete(path, options);
    default:
      throw new Error(`Unsupported HTTP method: ${method}`);
  }
}

async function captureResponse(
  apiCtx: import("../fixtures").ApiScenarioContext,
  response: import("@playwright/test").APIResponse
) {
  apiCtx.lastResponse = response;
  apiCtx.lastText = await response.text();
  try {
    apiCtx.lastJson = JSON.parse(apiCtx.lastText);
  } catch {
    apiCtx.lastJson = null;
  }
}

Given("I am authenticated with the {string} storage state", async ({}, _role: string) => {
  // Authentication storage state is configured at the Playwright project level.
});

When("I send a {word} request to {string}", async ({ request, apiCtx }, method: string, path: string) => {
  const response = await sendRequest(request, method, path);
  await captureResponse(apiCtx, response);
});

When(
  "I send a {word} request to {string} with JSON body:",
  async ({ request, apiCtx }, method: string, path: string, docString: string) => {
    const parsed = JSON.parse(docString);
    const response = await sendRequest(request, method, path, parsed);
    await captureResponse(apiCtx, response);
  }
);

Then("the response status should be {int}", async ({ apiCtx }, expectedStatus: number) => {
  expect(apiCtx.lastResponse, "Expected an API response to be captured").not.toBeNull();
  expect(apiCtx.lastResponse?.status()).toBe(expectedStatus);
});

Then("the response should be ok", async ({ apiCtx }) => {
  expect(apiCtx.lastResponse, "Expected an API response to be captured").not.toBeNull();
  expect(apiCtx.lastResponse?.ok()).toBe(true);
});

Then("the response should not be ok", async ({ apiCtx }) => {
  expect(apiCtx.lastResponse, "Expected an API response to be captured").not.toBeNull();
  expect(apiCtx.lastResponse?.ok()).toBe(false);
});

Then(
  "the JSON body should have boolean {string} equal to {word}",
  async ({ apiCtx }, jsonPath: string, expectedWord: string) => {
    expect(apiCtx.lastJson, `Expected JSON response, got: ${apiCtx.lastText}`).not.toBeNull();
    const expected = expectedWord === "true";
    expect(getByPath(apiCtx.lastJson, jsonPath)).toBe(expected);
  }
);

Then(
  "the JSON body should have {string} equal to {string}",
  async ({ apiCtx }, jsonPath: string, expectedValue: string) => {
    expect(apiCtx.lastJson, `Expected JSON response, got: ${apiCtx.lastText}`).not.toBeNull();
    expect(String(getByPath(apiCtx.lastJson, jsonPath))).toBe(expectedValue);
  }
);

Then("the JSON path {string} should be an array", async ({ apiCtx }, jsonPath: string) => {
  expect(apiCtx.lastJson, `Expected JSON response, got: ${apiCtx.lastText}`).not.toBeNull();
  expect(Array.isArray(getByPath(apiCtx.lastJson, jsonPath))).toBe(true);
});

Then("the JSON path {string} should exist", async ({ apiCtx }, jsonPath: string) => {
  expect(apiCtx.lastJson, `Expected JSON response, got: ${apiCtx.lastText}`).not.toBeNull();
  expect(getByPath(apiCtx.lastJson, jsonPath)).toBeDefined();
});

Then("the JSON error code should match {string}", async ({ apiCtx }, pattern: string) => {
  expect(apiCtx.lastJson, `Expected JSON response, got: ${apiCtx.lastText}`).not.toBeNull();
  const body = apiCtx.lastJson as { error?: { code?: string }; code?: string };
  const code = body.error?.code ?? body.code ?? "";
  expect(code).toMatch(new RegExp(pattern));
});
