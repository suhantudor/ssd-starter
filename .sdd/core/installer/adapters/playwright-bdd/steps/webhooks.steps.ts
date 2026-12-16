import { captureApiResponse, When } from "../fixtures";

When(
  "I send a {word} request to {string} with raw body {string}",
  async ({ request, apiCtx }, method: string, path: string, rawBody: string) => {
    const response = await request.fetch(path, {
      method: method.toUpperCase(),
      data: rawBody,
    });
    await captureApiResponse(apiCtx, response);
  }
);

When(
  "I send a {word} request to {string} with header {string} set to {string} and raw body {string}",
  async (
    { request, apiCtx },
    method: string,
    path: string,
    headerName: string,
    headerValue: string,
    rawBody: string
  ) => {
    const response = await request.fetch(path, {
      method: method.toUpperCase(),
      headers: { [headerName]: headerValue },
      data: rawBody,
    });
    await captureApiResponse(apiCtx, response);
  }
);
