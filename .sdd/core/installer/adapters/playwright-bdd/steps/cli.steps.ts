import { execSync } from "node:child_process";

import { expect } from "@playwright/test";

import { Then, When } from "../fixtures";

When("I run the command {string}", async ({ cliCtx }, command: string) => {
  try {
    const stdout = execSync(command, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    cliCtx.lastExitCode = 0;
    cliCtx.lastStdout = stdout ?? "";
    cliCtx.lastStderr = "";
  } catch (error) {
    const execError = error as { status?: number | null; stdout?: string | Buffer; stderr?: string | Buffer };
    cliCtx.lastExitCode = typeof execError.status === "number" ? execError.status : 1;
    cliCtx.lastStdout = String(execError.stdout ?? "");
    cliCtx.lastStderr = String(execError.stderr ?? "");
  }
});

Then("the command exit code should be {int}", async ({ cliCtx }, expectedCode: number) => {
  expect(cliCtx.lastExitCode, "Expected a CLI command to be executed").not.toBeNull();
  expect(cliCtx.lastExitCode).toBe(expectedCode);
});

Then("the command exit code should not be {int}", async ({ cliCtx }, unexpectedCode: number) => {
  expect(cliCtx.lastExitCode, "Expected a CLI command to be executed").not.toBeNull();
  expect(cliCtx.lastExitCode).not.toBe(unexpectedCode);
});

Then("the command output should contain {string}", async ({ cliCtx }, snippet: string) => {
  expect(cliCtx.lastExitCode, "Expected a CLI command to be executed").not.toBeNull();
  const combined = `${cliCtx.lastStdout}\n${cliCtx.lastStderr}`.toLowerCase();
  expect(combined).toContain(snippet.toLowerCase());
});
