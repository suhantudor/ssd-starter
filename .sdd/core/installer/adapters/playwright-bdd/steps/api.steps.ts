import { type APIResponse, expect } from "@playwright/test";

import { captureApiResponse, Then, When } from "../fixtures";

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
    get: (url: string) => Promise<APIResponse>;
    post: (url: string, options?: { data?: unknown }) => Promise<APIResponse>;
    put: (url: string, options?: { data?: unknown }) => Promise<APIResponse>;
    patch: (url: string, options?: { data?: unknown }) => Promise<APIResponse>;
    delete: (url: string, options?: { data?: unknown }) => Promise<APIResponse>;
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

When("I send a {word} request to {string}", async ({ request, apiCtx }, method: string, path: string) => {
  const response = await sendRequest(request, method, path);
  await captureApiResponse(apiCtx, response);
});

When(
  "I send a {word} request to {string} with JSON body:",
  async ({ request, apiCtx }, method: string, path: string, docString: string) => {
    const parsed = JSON.parse(docString);
    const response = await sendRequest(request, method, path, parsed);
    await captureApiResponse(apiCtx, response);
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

Then("the JSON path {string} should be a number", async ({ apiCtx }, jsonPath: string) => {
  expect(apiCtx.lastJson, `Expected JSON response, got: ${apiCtx.lastText}`).not.toBeNull();
  expect(typeof getByPath(apiCtx.lastJson, jsonPath)).toBe("number");
});

Then("the JSON path {string} should be a boolean", async ({ apiCtx }, jsonPath: string) => {
  expect(apiCtx.lastJson, `Expected JSON response, got: ${apiCtx.lastText}`).not.toBeNull();
  expect(typeof getByPath(apiCtx.lastJson, jsonPath)).toBe("boolean");
});

Then("the JSON path {string} should equal number {int}", async ({ apiCtx }, jsonPath: string, expected: number) => {
  expect(apiCtx.lastJson, `Expected JSON response, got: ${apiCtx.lastText}`).not.toBeNull();
  expect(getByPath(apiCtx.lastJson, jsonPath)).toBe(expected);
});

Then(
  "the response header {string} should contain {string}",
  async ({ apiCtx }, headerName: string, expected: string) => {
    expect(apiCtx.lastResponse, "Expected an API response to be captured").not.toBeNull();
    const headers = apiCtx.lastResponse?.headers() ?? {};
    const actual = headers[headerName.toLowerCase()] ?? "";
    expect(actual.toLowerCase()).toContain(expected.toLowerCase());
  }
);

Then("the response body should contain {string}", async ({ apiCtx }, snippet: string) => {
  expect(apiCtx.lastResponse, "Expected an API response to be captured").not.toBeNull();
  expect(apiCtx.lastText.toLowerCase()).toContain(snippet.toLowerCase());
});
