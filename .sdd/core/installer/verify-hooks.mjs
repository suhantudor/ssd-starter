import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

const INSTALLER_DIR = import.meta.dirname;
const CORE_ROOT = resolve(INSTALLER_DIR, "..");
const STARTER_ROOT = resolve(CORE_ROOT, "..", "..");

function expectEqual(actual, expected, message) {
  if (!isDeepStrictEqual(actual, expected)) {
    throw new Error(
      `${message || "Assertion failed"}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function expectMatch(actual, regex, message) {
  if (!regex.test(String(actual))) {
    throw new Error(`${message || "Match assertion failed"}: ${String(actual)} did not match ${regex}`);
  }
}

function expectTrue(condition, message) {
  if (!condition) {
    throw new Error(message || "Expected condition to be true");
  }
}

function runHook(scriptName, payload, pluginRoot = CORE_ROOT) {
  const stdout = execFileSync("node", [join(pluginRoot, "scripts", scriptName)], {
    cwd: pluginRoot,
    input: JSON.stringify(payload),
    encoding: "utf8",
  });
  return JSON.parse(stdout.trim());
}

function runCli(scriptName, args, cwd, pluginRoot = CORE_ROOT) {
  const scriptPath =
    scriptName === "init.mjs" ? join(INSTALLER_DIR, scriptName) : join(pluginRoot, "scripts", scriptName);
  return execFileSync("node", [scriptPath, ...args], {
    cwd: cwd || pluginRoot,
    encoding: "utf8",
  });
}

function testMultiStackInit() {
  const cases = [
    { marker: "pyproject.toml", expected: "pytest-bdd", expectedFile: "test_bdd.py" },
    { marker: "go.mod", expected: "godog", expectedFile: "sdd_test.go" },
    { marker: "vitest.config.ts", expected: "vitest-cucumber", expectedFile: "vitest.bdd.config.ts" },
  ];

  for (const item of cases) {
    const dir = mkdtempSync(join(tmpdir(), `sdd-init-${item.expected}-`));
    try {
      writeFileSync(join(dir, item.marker), "");
      runCli("init.mjs", ["--dir", dir]);

      const coreDir = join(dir, ".sdd", "core");
      expectEqual(existsSync(join(coreDir, "plugin.json")), true, "Vendored .sdd/core/plugin.json");
      expectEqual(existsSync(join(coreDir, "hooks.json")), true, "Vendored .sdd/core/hooks.json");
      expectEqual(existsSync(join(coreDir, "scripts", "sdd.mjs")), true, "Vendored .sdd/core/scripts/sdd.mjs");
      expectEqual(existsSync(join(coreDir, "installer")), false, "installer/ must not be copied to core");

      const cfg = JSON.parse(readFileSync(join(dir, ".sdd", "project", "config.json"), "utf8"));
      expectEqual(cfg.bdd.adapter, item.expected, `Auto-detected adapter for ${item.marker}`);
      expectEqual(existsSync(join(dir, ".sdd", "project", "bdd", item.expectedFile)), true, `Adapter file ${item.expectedFile}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

function testGoAdapterAndCucumberTelemetry() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-go-cucumber-"));
  try {
    writeFileSync(join(dir, "go.mod"), "module example.com/demo\n\ngo 1.23\n");
    runCli("init.mjs", ["--dir", dir]);
    const coreRoot = join(dir, ".sdd", "core");

    const cfg = JSON.parse(readFileSync(join(dir, ".sdd", "project", "config.json"), "utf8"));
    expectEqual(cfg.bdd.adapter, "godog", "Go adapter auto-detected");
    expectEqual(cfg.bdd.resultsFile, ".sdd/.cache/last-results.json", "Go resultsFile default");
    expectEqual(cfg.bdd.scopes, ["@api", "@cli", "@unit"], "Go default scopes");
    expectEqual(cfg.bdd.runCommand, "go test -v ./.sdd/project/bdd", "Go default runCommand");
    expectEqual(cfg.guard.protectedPaths, ["cmd/", "internal/", "pkg/"], "Go default protectedPaths");
    expectEqual(cfg.conventions.verifyCommands, ["go vet ./...", "go test ./..."], "Go default verifyCommands");
    expectEqual(existsSync(join(dir, ".sdd", "project", "bdd", "sdd_test.go")), true, "sdd_test.go copied");
    expectEqual(existsSync(join(dir, ".sdd", "project", "bdd", "api_steps.go")), true, "api_steps.go copied");
    expectEqual(existsSync(join(dir, ".sdd", "project", "bdd", "README.md")), true, "godog README.md copied");

    runCli("sdd.mjs", ["new", "GO-001", "healthcheck", "--dir", dir], dir, coreRoot);
    const specDir = join(dir, ".sdd", "project", "specs", "GO-001-healthcheck");
    writeFileSync(
      join(specDir, "scenarios", "api.feature"),
      `@api @spec:GO-001
Feature: Healthcheck
  @happy-path
  Scenario: Returns 200
    When I send a GET request to "/health"
    Then the response status should be 200

  @not-found
  Scenario: Missing route returns 404
    When I send a GET request to "/missing"
    Then the response status should be 404
`,
    );

    mkdirSync(join(dir, ".sdd", ".cache"), { recursive: true });
    writeFileSync(
      join(dir, ".sdd", ".cache", "last-results.json"),
      JSON.stringify([
        {
          uri: "../specs/GO-001-healthcheck/scenarios/api.feature",
          name: "Healthcheck",
          tags: [{ name: "@api" }, { name: "@spec:GO-001" }],
          elements: [
            {
              type: "background",
              name: "Setup",
              steps: [{ result: { status: "passed" } }],
            },
            {
              type: "scenario",
              name: "Returns 200",
              tags: [{ name: "@happy-path" }],
              steps: [{ result: { status: "passed" } }, { result: { status: "passed" } }],
            },
            {
              type: "scenario",
              name: "Missing route returns 404",
              tags: [{ name: "@not-found" }],
              steps: [{ result: { status: "passed" } }, { result: { status: "failed" } }],
            },
          ],
        },
      ]),
    );

    const transcriptPath = join(dir, "transcript.jsonl");
    writeFileSync(
      transcriptPath,
      `${JSON.stringify({
        step_index: 1,
        created_at: "2026-12-16T12:00:00.000Z",
        model: "gemini-4-neon-high",
        input_tokens: 100_000,
        cache_read_tokens: 0,
        output_tokens: 0,
        tool_calls: [],
      })}\n`,
    );

    runCli("expense-tracker.mjs", ["--transcript", transcriptPath, "--spec", specDir, "--workspace", dir], dir, coreRoot);
    const report = JSON.parse(readFileSync(join(specDir, "expense-report.json"), "utf8"));
    expectEqual(report.scenarioMetrics.totalScenarios, 2, "Go total scenarios");
    expectEqual(report.scenarioMetrics.passedScenarios, 1, "Go passed scenarios from Cucumber JSON");
    expectEqual(report.scenarioMetrics.failedScenarios, 1, "Go failed scenarios from Cucumber JSON");
    expectEqual(report.scenarioMetrics.costPerPassingScenarioUsd, 0.25, "Go cost per passing scenario");

    const statusOut = runCli("sdd.mjs", ["status", "--dir", dir], dir, coreRoot);
    expectMatch(statusOut, /1 passed, 1 failed/, "sdd status shows Cucumber JSON counts");

    // Verify Go route discovery in sdd coverage
    writeFileSync(
      join(dir, "main.go"),
      `package main
import "net/http"
func register(mux *http.ServeMux) {
  mux.HandleFunc("/health", nil)
  mux.HandleFunc("/missing", nil)
}
`,
    );
    mkdirSync(join(dir, "cmd"), { recursive: true });
    writeFileSync(
      join(dir, "cmd", "routes.go"),
      `package cmd
func wire(r interface{ GET(string, any) }) {
  r.GET("/health", nil)
  r.GET("/missing", nil)
}
`,
    );
    const covJson = JSON.parse(runCli("sdd.mjs", ["coverage", "--dir", dir, "--json"], dir, coreRoot));
    expectEqual(covJson.total, 2, "Go route discovery finds 2 routes");
    expectEqual(covJson.covered, 2, "Go scenarios cover both /health and /missing");
    expectEqual(covJson.coveragePct, 100, "Go route coverage 100%");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testAiFactoryEnhancements() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-factory-v13-"));
  try {
    writeFileSync(join(dir, "playwright.config.ts"), "export default {};\n");
    runCli("init.mjs", ["--dir", dir, "--project-name", "factory-demo"]);
    const coreRoot = join(dir, ".sdd", "core");

    // 1. init.mjs scaffolds constitution.md, guard.strictPaths, and routing
    expectEqual(existsSync(join(dir, ".sdd", "project", "constitution.md")), true, "constitution.md created");
    const constitutionText = readFileSync(join(dir, ".sdd", "project", "constitution.md"), "utf8");
    expectMatch(constitutionText, /factory-demo/, "constitution.md substitutes projectName");

    const cfg = JSON.parse(readFileSync(join(dir, ".sdd", "project", "config.json"), "utf8"));
    expectEqual(cfg.guard.strictPaths, [], "guard.strictPaths defaults to empty array");
    expectEqual(cfg.routing.SPEC, "pro", "routing defaults SPEC to pro");
    expectEqual(cfg.routing.SCENARIOS, "pro", "routing defaults SCENARIOS to pro");
    expectEqual(cfg.routing.TESTS, "fast", "routing defaults TESTS to fast");
    expectEqual(cfg.routing.BUILD, "fast", "routing defaults BUILD to fast");

    // 2. sdd new --surfaces creates all 9 .feature files + tasks.md
    runCli(
      "sdd.mjs",
      ["new", "AF-001", "payments", "--dir", dir, "--surfaces", "api,ui,flows,webhooks,security,integrations,cli,a11y,seo"],
      dir,
      coreRoot,
    );
    const specDir = join(dir, ".sdd", "project", "specs", "AF-001-payments");
    for (const file of [
      "api.feature",
      "ui.feature",
      "flows.feature",
      "webhooks.feature",
      "security.feature",
      "integrations.feature",
      "cli.feature",
      "a11y.feature",
      "seo.feature",
    ]) {
      expectEqual(existsSync(join(specDir, "scenarios", file)), true, `Created scenario ${file}`);
    }
    expectEqual(existsSync(join(specDir, "tasks.md")), true, "tasks.md created");

    // 3. Clarify Gate blocks approval when [NEEDS CLARIFICATION] is present, passes once removed
    const specPath = join(specDir, "spec.md");
    const originalSpec = readFileSync(specPath, "utf8");
    writeFileSync(specPath, `${originalSpec}\n- [NEEDS CLARIFICATION: Should webhooks retry?]\n`);
    let clarifyBlocked = false;
    try {
      runCli("sdd.mjs", ["approve", "--dir", dir], dir, coreRoot);
    } catch {
      clarifyBlocked = true;
    }
    expectEqual(clarifyBlocked, true, "Clarify Gate blocks approval on [NEEDS CLARIFICATION]");

    writeFileSync(specPath, originalSpec);
    runCli("sdd.mjs", ["approve", "--dir", dir], dir, coreRoot);
    runCli("sdd.mjs", ["phase", "DONE", "--skip-verification", "--dir", dir], dir, coreRoot);

    // 4. sdd change reopens DONE spec cleanly by ID and writes changes.md
    runCli(
      "sdd.mjs",
      ["change", "AF-001", "--title", "Support refunds", "--reason", "Customer self-service", "--dir", dir],
      dir,
      coreRoot,
    );
    const stateAfterChange = JSON.parse(readFileSync(join(specDir, "state.json"), "utf8"));
    expectEqual(stateAfterChange.active, true, "sdd change reactivates spec");
    expectEqual(stateAfterChange.phase, "SPEC", "sdd change sets phase to SPEC");
    expectEqual(stateAfterChange.approved, false, "sdd change clears approved flag");
    expectEqual(stateAfterChange.changeHistory.length, 1, "sdd change records changeHistory");
    const changesMd = readFileSync(join(specDir, "changes.md"), "utf8");
    expectMatch(changesMd, /Support refunds/, "changes.md records change title");

    // 5. guard.strictPaths denies sensitive path even in advisory mode
    cfg.guard.strictPaths = ["src/auth/"];
    writeFileSync(join(dir, ".sdd", "project", "config.json"), JSON.stringify(cfg, null, 2));
    const strictGuard = runHook(
      "phase-guard.mjs",
      {
        cwd: dir,
        workspacePaths: [dir],
        hookEventName: "PreToolUse",
        toolCall: { id: "ts1", name: "write_file", args: { Path: "src/auth/guard.ts" } },
      },
      coreRoot,
    );
    expectEqual(strictGuard.decision, "deny", "guard.strictPaths blocks unapproved edits in advisory mode");

    const nonStrictGuard = runHook(
      "phase-guard.mjs",
      {
        cwd: dir,
        workspacePaths: [dir],
        hookEventName: "PreToolUse",
        toolCall: { id: "ts2", name: "write_file", args: { Path: "src/utils/helper.ts" } },
      },
      coreRoot,
    );
    expectEqual(nonStrictGuard.decision, "allow", "Non-strict protected paths stay advisory");

    // 6. sdd context generates context-map.md
    mkdirSync(join(dir, "src", "services"), { recursive: true });
    writeFileSync(join(dir, "src", "services", "billingService.ts"), "export {};\n");
    runCli("sdd.mjs", ["context", "--dir", dir], dir, coreRoot);
    const ctxMd = readFileSync(join(dir, ".sdd", "project", "context-map.md"), "utf8");
    expectMatch(ctxMd, /billingService\.ts/, "context-map.md inventories services");
    expectMatch(ctxMd, /AF-001/, "context-map.md includes AF-001");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testLanguagePresetsAndPolyglotInit() {
  // 1. init.mjs --help prints --lang
  const helpOut = runCli("init.mjs", ["--help"]);
  expectMatch(helpOut, /--lang/, "init.mjs --help documents --lang");

  // 2. Explicit --lang ts,go on empty temp dir
  const polyExplicitDir = mkdtempSync(join(tmpdir(), "sdd-lang-explicit-"));
  try {
    runCli("init.mjs", ["--dir", polyExplicitDir, "--lang", "ts,go"]);
    const cfg = JSON.parse(readFileSync(join(polyExplicitDir, ".sdd", "project", "config.json"), "utf8"));
    expectEqual(cfg.languages, ["ts", "go"], "--lang ts,go sets languages array");
    expectEqual(cfg.guard.protectedPaths, ["src/", "cmd/", "internal/", "pkg/"], "--lang ts,go unions protectedPaths");
    expectEqual(
      cfg.conventions.verifyCommands,
      ["npx tsc --noEmit", "go vet ./...", "go test ./..."],
      "--lang ts,go unions verifyCommands",
    );
    expectEqual(cfg.bdd.adapter, "vitest-cucumber", "--lang ts,go picks ts default adapter");
    const constitution = readFileSync(join(polyExplicitDir, ".sdd", "project", "constitution.md"), "utf8");
    expectMatch(constitution, /TypeScript \(ts\), Go \(go\)/, "constitution.md formats languages");
  } finally {
    rmSync(polyExplicitDir, { recursive: true, force: true });
  }

  // 3. Auto-detecting polyglot repo (tsconfig.json + go.mod + playwright.config.ts)
  const polyDetectDir = mkdtempSync(join(tmpdir(), "sdd-lang-detect-"));
  try {
    writeFileSync(join(polyDetectDir, "tsconfig.json"), "{}\n");
    writeFileSync(join(polyDetectDir, "go.mod"), "module example.com/poly\n\ngo 1.23\n");
    writeFileSync(join(polyDetectDir, "playwright.config.ts"), "export default {};\n");
    runCli("init.mjs", ["--dir", polyDetectDir]);
    const cfg = JSON.parse(readFileSync(join(polyDetectDir, ".sdd", "project", "config.json"), "utf8"));
    expectEqual(cfg.languages, ["ts", "go"], "Auto-detected polyglot languages");
    expectEqual(cfg.bdd.adapter, "playwright-bdd", "Playwright marker wins for adapter");
    expectEqual(cfg.guard.protectedPaths, ["src/", "cmd/", "internal/", "pkg/"], "Auto-detected polyglot protectedPaths");
    expectEqual(
      cfg.conventions.verifyCommands,
      ["npx tsc --noEmit", "go vet ./...", "go test ./..."],
      "Auto-detected polyglot verifyCommands",
    );
  } finally {
    rmSync(polyDetectDir, { recursive: true, force: true });
  }

  // 4. Invalid --lang cobol fails with non-zero exit
  const invalidDir = mkdtempSync(join(tmpdir(), "sdd-lang-invalid-"));
  try {
    let failed = false;
    try {
      runCli("init.mjs", ["--dir", invalidDir, "--lang", "cobol"]);
    } catch {
      failed = true;
    }
    expectEqual(failed, true, "Unsupported --lang must fail");
  } finally {
    rmSync(invalidDir, { recursive: true, force: true });
  }

  // 5. Minimal hand-written config.json + 6. Language-scoped route discovery
  const miniDir = mkdtempSync(join(tmpdir(), "sdd-lang-mini-"));
  try {
    mkdirSync(join(miniDir, ".sdd", "project", "specs"), { recursive: true });
    writeFileSync(
      join(miniDir, ".sdd", "project", "config.json"),
      JSON.stringify({ enabled: true, projectName: "mini", languages: ["python"] }, null, 2),
    );
    const statusOut = runCli("sdd.mjs", ["status", "--dir", miniDir]);
    expectMatch(statusOut, /No active spec in mini/, "Minimal config.json works with sdd status");
    const ciOut = runCli("ci-check.mjs", ["--dir", miniDir]);
    expectMatch(ciOut, /SDD CI Gate passed/, "Minimal config.json works with ci-check.mjs");

    // Language-scoped route discovery: languages=["go"] ignores .js files
    writeFileSync(
      join(miniDir, ".sdd", "project", "config.json"),
      JSON.stringify({ enabled: true, projectName: "go-only", languages: ["go"], guard: { protectedPaths: ["cmd/"] } }, null, 2),
    );
    mkdirSync(join(miniDir, "cmd"), { recursive: true });
    writeFileSync(
      join(miniDir, "cmd", "routes.go"),
      `package cmd\nfunc wire(r interface{ GET(string, any) }) {\n  r.GET("/health", nil)\n}\n`,
    );
    writeFileSync(join(miniDir, "cmd", "mock.js"), `app.${"get"}("/stray", () => {});\n`);
    const covJson = JSON.parse(runCli("sdd.mjs", ["coverage", "--dir", miniDir, "--json"]));
    expectEqual(covJson.total, 1, "Language-scoped route discovery ignores .js when languages=[\"go\"]");
    expectEqual(covJson.routes[0].route, "/health", "Discovers /health from cmd/routes.go");
  } finally {
    rmSync(miniDir, { recursive: true, force: true });
  }
}

function main() {
  testMultiStackInit();
  testGoAdapterAndCucumberTelemetry();
  testAiFactoryEnhancements();
  testLanguagePresetsAndPolyglotInit();

  const tempRoot = mkdtempSync(join(tmpdir(), "sdd-kit-verify-v11-"));
  try {
    const brainRoot = join(tempRoot, "brain");
    const parentConvId = "11111111-1111-4111-8111-111111111111";
    const childConvId = "22222222-2222-4222-8222-222222222222";
    const artifactDir = join(brainRoot, parentConvId);
    const parentTranscriptPath = join(artifactDir, ".system_generated", "logs", "transcript.jsonl");
    const childTranscriptPath = join(brainRoot, childConvId, ".system_generated", "logs", "transcript.jsonl");

    mkdirSync(join(artifactDir, ".system_generated", "logs"), { recursive: true });
    mkdirSync(join(brainRoot, childConvId, ".system_generated", "logs"), { recursive: true });
    writeFileSync(join(tempRoot, "playwright.config.ts"), "export default {};\n");

    const common = {
      conversationId: parentConvId,
      workspacePaths: [tempRoot],
      transcriptPath: parentTranscriptPath,
      artifactDirectoryPath: artifactDir,
      modelName: "gemini-4-neon-high",
      cwd: tempRoot,
    };

    // 1. Silent no-op when .sdd/project/config.json is absent
    const uninitGuard = runHook("phase-guard.mjs", {
      ...common,
      hookEventName: "PreToolUse",
      toolCall: { id: "t0", name: "write_file", args: { Path: "src/app/page.tsx" } },
    });
    expectEqual(uninitGuard.decision, "allow", "Uninitialized repo must allow");
    expectEqual(existsSync(join(artifactDir, "scratch", ".sdd_advisory.json")), false);

    // 2. init.mjs auto-detects playwright-bdd and installs .sdd/core + .sdd/project
    runCli("init.mjs", ["--dir", tempRoot, "--protected", "src/,drizzle/"]);
    const coreRoot = join(tempRoot, ".sdd", "core");
    const pluginsCfg = JSON.parse(readFileSync(join(tempRoot, ".agent", "plugins.json"), "utf8"));
    expectEqual(pluginsCfg.entries[0].path, ".sdd", "plugins.json path points to .sdd");
    expectEqual(pluginsCfg.entries[0].include_only, ["core"], "plugins.json includes only core");
    expectEqual(existsSync(join(tempRoot, ".sdd", "project", "bdd", "playwright.ts")), true);
    for (const stepFile of [
      "api.steps.ts",
      "ui.steps.ts",
      "flows.steps.ts",
      "seo.steps.ts",
      "a11y.steps.ts",
      "webhooks.steps.ts",
      "security.steps.ts",
      "integrations.steps.ts",
      "cli.steps.ts",
    ]) {
      expectEqual(
        existsSync(join(tempRoot, ".sdd", "project", "bdd", "steps", stepFile)),
        true,
        `Scaffolded playwright-bdd step file ${stepFile}`,
      );
    }

    // 3. sdd.mjs new creates active spec, deactivating any prior active spec
    const budgetPath = join(tempRoot, ".sdd", "project", "budget.json");
    expectEqual(existsSync(budgetPath), true, "init.mjs must scaffold .sdd/project/budget.json");
    runCli("sdd.mjs", ["new", "OLD-000", "prior", "--dir", tempRoot, "--budget", "2.0"], tempRoot, coreRoot);
    runCli("sdd.mjs", ["new", "TEST-001", "demo", "--dir", tempRoot, "--budget", "1.0", "--title", "Demo Feature"], tempRoot, coreRoot);
    const budgetDoc = JSON.parse(readFileSync(budgetPath, "utf8"));
    expectEqual(budgetDoc.stories["OLD-000"].budgetUsd, 2.0, "sdd new must register OLD-000 in budget.json");
    expectEqual(budgetDoc.stories["TEST-001"].budgetUsd, 1.0, "sdd new must register TEST-001 in budget.json");

    const oldState = JSON.parse(readFileSync(join(tempRoot, ".sdd", "project", "specs", "OLD-000-prior", "state.json"), "utf8"));
    expectEqual(oldState.active, false, "Prior active spec must be deactivated");

    const specDir = join(tempRoot, ".sdd", "project", "specs", "TEST-001-demo");
    const statePath = join(specDir, "state.json");
    writeFileSync(
      join(specDir, "scenarios", "api.feature"),
      `@web @api @spec:TEST-001
Feature: Demo feature
  @happy-path
  Scenario: First behavior
    When I send a GET request to "/api/faqs"
    Then the response status should be 200

  @not-found
  Scenario: Second behavior
    When I send a GET request to "/api/faqs/missing"
    Then the response status should be 404
`,
    );

    // 4. Approve -> computes approvedHash; drift check passes
    runCli("sdd.mjs", ["approve", "--dir", tempRoot], tempRoot, coreRoot);
    runCli("sdd.mjs", ["phase", "BUILD", "--dir", tempRoot], tempRoot, coreRoot);
    const approvedState = JSON.parse(readFileSync(statePath, "utf8"));
    expectEqual(approvedState.phase, "BUILD", "Phase set to BUILD");
    expectEqual(approvedState.approved, true);
    expectTrue(typeof approvedState.approvedHash === "string" && approvedState.approvedHash.length === 64);

    // Approved non-drifted edit passes strict guard
    const configPath = join(tempRoot, ".sdd", "project", "config.json");
    const cfg = JSON.parse(readFileSync(configPath, "utf8"));
    cfg.guard.mode = "strict";
    writeFileSync(configPath, JSON.stringify(cfg, null, 2));

    const approvedStrict = runHook(
      "phase-guard.mjs",
      {
        ...common,
        hookEventName: "PreToolUse",
        toolCall: { id: "t1", name: "write_file", args: { Path: "src/app/page.tsx" } },
      },
      coreRoot,
    );
    expectEqual(approvedStrict.decision, "allow", "Approved spec without drift allows src/ edit");

    // 5. Modify feature file -> spec drift detected in strict & advisory modes
    const featurePath = join(specDir, "scenarios", "api.feature");
    const originalFeature = readFileSync(featurePath, "utf8");
    writeFileSync(featurePath, `${originalFeature}\n# drifted\n`);

    const driftStrict = runHook(
      "phase-guard.mjs",
      {
        ...common,
        hookEventName: "PreToolUse",
        toolCall: { id: "t2", name: "write_file", args: { Path: "src/app/page.tsx" } },
      },
      coreRoot,
    );
    expectEqual(driftStrict.decision, "deny", "Strict guard must block on spec drift");
    expectMatch(driftStrict.reason, /drift/i, "Drift reason message");

    cfg.guard.mode = "advisory";
    writeFileSync(configPath, JSON.stringify(cfg, null, 2));

    const driftAdvisory = runHook(
      "phase-guard.mjs",
      {
        ...common,
        hookEventName: "PreToolUse",
        toolCall: { id: "t3", name: "write_file", args: { Path: "src/app/page.tsx" } },
      },
      coreRoot,
    );
    expectEqual(driftAdvisory.decision, "allow", "Advisory mode allows even on drift");

    const driftGate = runHook("budget-gate.mjs", { ...common, hookEventName: "PreInvocation", invocationNum: 0 }, coreRoot);
    expectEqual(driftGate.injectSteps.length, 1);
    expectMatch(driftGate.injectSteps[0].systemMessage.systemMessage, /Spec Drift Advisory/);

    // Restore & re-approve
    writeFileSync(featurePath, originalFeature);
    runCli("sdd.mjs", ["approve", "--dir", tempRoot], tempRoot, coreRoot);

    // 6. Playwright JSON results telemetry
    mkdirSync(join(tempRoot, ".sdd", ".cache"), { recursive: true });
    writeFileSync(
      join(tempRoot, ".sdd", ".cache", "last-results.json"),
      JSON.stringify({
        suites: [
          {
            title: "api.feature",
            file: "TEST-001-demo/scenarios/api.feature.spec.js",
            specs: [
              {
                title: "First behavior",
                tags: ["@web", "@api", "@spec:TEST-001", "@happy-path"],
                ok: true,
                tests: [{ results: [{ status: "passed" }] }],
              },
              {
                title: "Second behavior",
                tags: ["@web", "@api", "@spec:TEST-001", "@not-found"],
                ok: false,
                tests: [{ results: [{ status: "failed" }] }],
              },
            ],
          },
        ],
      }),
    );

    // 7. Parent + subagent transcript + rework cost attribution
    const parentSteps = [
      {
        step_index: 1,
        created_at: "2026-12-16T10:00:00.000Z",
        model: "gemini-4-neon-high",
        input_tokens: 100_000,
        cache_read_tokens: 0,
        output_tokens: 0,
        tool_calls: [{ name: "invoke_subagent", conversationId: childConvId }],
      },
      {
        step_index: 2,
        created_at: "2026-12-16T10:00:10.000Z",
        exit_code: 1,
      },
      {
        step_index: 3,
        created_at: "2026-12-16T10:00:20.000Z",
        model: "gemini-4-neon-high",
        input_tokens: 40_000,
        cache_read_tokens: 0,
        output_tokens: 0,
        tool_calls: [{ id: "c1" }],
      },
    ];
    const childSteps = [
      {
        step_index: 1,
        created_at: "2026-12-16T10:00:05.000Z",
        model: "gemini-4-neon-high",
        input_tokens: 40_000,
        cache_read_tokens: 0,
        output_tokens: 0,
        tool_calls: [{ id: "sub-c1" }],
      },
    ];
    writeFileSync(parentTranscriptPath, `${parentSteps.map((s) => JSON.stringify(s)).join("\n")}\n`);
    writeFileSync(childTranscriptPath, `${childSteps.map((s) => JSON.stringify(s)).join("\n")}\n`);

    const postOut = runHook("expense-tracker.mjs", { ...common, hookEventName: "PostInvocation" }, coreRoot);
    expectEqual(postOut, {});
    const stopOut = runHook(
      "expense-tracker.mjs",
      {
        ...common,
        hookEventName: "Stop",
        terminationReason: "NO_TOOL_CALL",
      },
      coreRoot,
    );
    expectEqual(stopOut.decision, "stop");

    // Idempotent re-run
    runHook("expense-tracker.mjs", { ...common, hookEventName: "Stop", terminationReason: "NO_TOOL_CALL" }, coreRoot);

    const report = JSON.parse(readFileSync(join(specDir, "expense-report.json"), "utf8"));
    expectEqual(report.totals.costUsd, 0.45, "Parent + child rollup total cost");
    expectEqual(report.totals.subagentCostUsd, 0.1, "Subagent cost rollup");
    expectEqual(report.totals.reworkCostUsd, 0.1, "Rework cost after exit_code 1");
    expectEqual(report.totals.reworkInvocations, 1, "Rework invocation count");
    expectEqual(report.subagents.length, 1, "One subagent rolled up");
    expectEqual(report.scenarioMetrics.totalScenarios, 2);
    expectEqual(report.scenarioMetrics.passedScenarios, 1);
    expectEqual(report.scenarioMetrics.failedScenarios, 1);
    expectEqual(report.scenarioMetrics.costPerPassingScenarioUsd, 0.45);
    expectTrue(report.efficiencyHints.length >= 1, "Should produce efficiency hints");

    const ledgerLines = readFileSync(join(tempRoot, ".sdd", "project", "ledger.csv"), "utf8").trim().split("\n");
    expectEqual(ledgerLines.length, 2, "Header + 1 spec row in ledger.csv");

    // 8. CLI audit, status, pr-summary, upgrade
    runCli("sdd.mjs", ["status", "--dir", tempRoot], tempRoot, coreRoot);
    runCli("sdd.mjs", ["audit", "--dir", tempRoot], tempRoot, coreRoot);
    const prMd = runCli("sdd.mjs", ["pr-summary", "--dir", tempRoot], tempRoot, coreRoot);
    expectMatch(prMd, /SDD Summary — `TEST-001`/, "PR summary header");
    runCli("sdd.mjs", ["upgrade", "--dir", tempRoot], tempRoot, coreRoot);

    // 8b. --upgrade-core refreshes .sdd/core without touching .sdd/project
    writeFileSync(join(coreRoot, "stale-marker.txt"), "stale");
    const customConfigBefore = readFileSync(configPath, "utf8");
    runCli("init.mjs", ["--dir", tempRoot, "--upgrade-core"]);
    expectEqual(existsSync(join(coreRoot, "stale-marker.txt")), false, "--upgrade-core must clean stale files in .sdd/core");
    expectEqual(readFileSync(configPath, "utf8"), customConfigBefore, "--upgrade-core must not touch .sdd/project/config.json");
    expectEqual(existsSync(featurePath), true, "--upgrade-core must preserve .sdd/project/specs");

    // Self-copy guard: upgrading inside sdd-starter itself must leave .sdd/core intact
    runCli("init.mjs", ["--dir", STARTER_ROOT, "--upgrade-core"]);
    expectEqual(existsSync(join(CORE_ROOT, "plugin.json")), true, "Self-copy guard must preserve sdd-starter .sdd/core");
    expectEqual(existsSync(join(CORE_ROOT, "installer", "init.mjs")), true, "Self-copy guard must preserve sdd-starter init.mjs");

    // 9. CI gate fails while spec is active=true, passes once DONE (and freezes verification.json)
    let ciFailedActive = false;
    try {
      runCli("ci-check.mjs", ["--dir", tempRoot], tempRoot, coreRoot);
    } catch {
      ciFailedActive = true;
    }
    expectEqual(ciFailedActive, true, "CI check must fail when an active spec remains");

    // Add Next.js routes to test coverage + Scenario Outline expansion + dashboard
    mkdirSync(join(tempRoot, "src", "app", "api", "faqs", "[id]"), { recursive: true });
    mkdirSync(join(tempRoot, "src", "app", "(web)", "docs", "[slug]"), { recursive: true });
    mkdirSync(join(tempRoot, "src", "app", "api", "uncovered"), { recursive: true });
    writeFileSync(join(tempRoot, "src", "app", "api", "faqs", "route.ts"), "export function GET() {}\n");
    writeFileSync(join(tempRoot, "src", "app", "api", "faqs", "[id]", "route.ts"), "export function GET() {}\n");
    writeFileSync(join(tempRoot, "src", "app", "(web)", "docs", "[slug]", "page.tsx"), "export default function P() {}\n");
    writeFileSync(join(tempRoot, "src", "app", "api", "uncovered", "route.ts"), "export function GET() {}\n");

    writeFileSync(
      join(specDir, "scenarios", "ui.feature"),
      `@web @ui @spec:TEST-001
Feature: Docs
  @happy-path
  Scenario Outline: Topic pages
    When I navigate to "/docs/<slug>"
    Then the page should load successfully

    Examples:
      | slug            |
      | getting-started |
`,
    );
    runCli("sdd.mjs", ["approve", "--dir", tempRoot], tempRoot, coreRoot);

    const doneOut = runCli("sdd.mjs", ["phase", "DONE", "--dir", tempRoot], tempRoot, coreRoot);
    expectMatch(doneOut, /verification\.json/, "phase DONE writes verification.json");
    const verification = JSON.parse(readFileSync(join(specDir, "verification.json"), "utf8"));
    expectEqual(verification.specId, "TEST-001", "verification snapshot specId");
    expectEqual(verification.verdict, "failed", "verification verdict is failed when 1 scenario failed");

    // --require-verified fails when verdict is failed
    let ciFailedVerify = false;
    try {
      runCli("ci-check.mjs", ["--dir", tempRoot, "--require-verified"], tempRoot, coreRoot);
    } catch {
      ciFailedVerify = true;
    }
    expectEqual(ciFailedVerify, true, "CI check --require-verified fails on failed verification verdict");

    // Fix test results so all pass, then re-verify with --run-checks
    writeFileSync(
      join(tempRoot, ".sdd", ".cache", "last-results.json"),
      JSON.stringify({
        suites: [
          {
            title: "api.feature",
            file: "TEST-001-demo/scenarios/api.feature.spec.js",
            specs: [
              { title: "First behavior", tags: ["@web", "@api", "@spec:TEST-001"], ok: true, tests: [{ results: [{ status: "passed" }] }] },
              { title: "Second behavior", tags: ["@web", "@api", "@spec:TEST-001"], ok: true, tests: [{ results: [{ status: "passed" }] }] },
            ],
          },
        ],
      }),
    );
    // Override verifyCommands to a runnable local command since tempRoot has no node_modules
    cfg.conventions = { verifyCommands: ['node -e "process.exit(0)"'] };
    writeFileSync(configPath, JSON.stringify(cfg, null, 2));

    const verifiedOut = runCli("sdd.mjs", ["verify", "--run-checks", "--dir", tempRoot, "--spec", ".sdd/project/specs/TEST-001-demo"], tempRoot, coreRoot);
    expectMatch(verifiedOut, /verified/, "sdd verify reports verified after passing tests");
    const verifiedSnap = JSON.parse(readFileSync(join(specDir, "verification.json"), "utf8"));
    expectEqual(verifiedSnap.verdict, "verified", "verification verdict updated to verified");

    runCli("ci-check.mjs", ["--dir", tempRoot, "--max-budget", "1.0", "--require-verified"], tempRoot, coreRoot);

    // Coverage detects Next.js routes, Scenario Outline Examples, and uncovered endpoint
    const nextCov = JSON.parse(runCli("sdd.mjs", ["coverage", "--dir", tempRoot, "--json"], tempRoot, coreRoot));
    expectEqual(nextCov.total, 4, "Next.js route discovery finds 4 routes (3 API + 1 page)");
    expectEqual(nextCov.covered, 3, "Coverage matches /api/faqs, /api/faqs/[id], and expanded /docs/[slug]");
    expectEqual(nextCov.uncoveredRoutes[0].route, "/api/uncovered", "Identifies uncovered route");

    let covFailedThreshold = false;
    try {
      runCli("sdd.mjs", ["coverage", "--dir", tempRoot, "--fail-under", "100"], tempRoot, coreRoot);
    } catch {
      covFailedThreshold = true;
    }
    expectEqual(covFailedThreshold, true, "sdd coverage --fail-under fails when uncovered route exists");

    // Dashboard generation
    const dashOut = runCli("sdd.mjs", ["dashboard", "--dir", tempRoot], tempRoot, coreRoot);
    expectMatch(dashOut, /dashboard\.md/, "sdd dashboard writes dashboard.md");
    const dashMd = readFileSync(join(tempRoot, ".sdd", "project", "dashboard.md"), "utf8");
    expectMatch(dashMd, /TEST-001/, "dashboard lists TEST-001");
    expectMatch(dashMd, /\/api\/uncovered/, "dashboard lists uncovered route");

    // CI gate fails if max-budget exceeded
    let ciFailedBudget = false;
    try {
      runCli("ci-check.mjs", ["--dir", tempRoot, "--max-budget", "0.2"], tempRoot, coreRoot);
    } catch {
      ciFailedBudget = true;
    }
    expectEqual(ciFailedBudget, true, "CI check must fail when spend exceeds --max-budget");

    // 10. Re-activate and test budget-gate 75% warn & 100% terminate
    const st = JSON.parse(readFileSync(statePath, "utf8"));
    st.active = true;
    st.phase = "BUILD";
    writeFileSync(statePath, JSON.stringify(st, null, 2));

    parentSteps.push({
      step_index: 4,
      created_at: "2026-12-16T10:01:00.000Z",
      model: "gemini-4-neon-high",
      input_tokens: 140_000,
      cache_read_tokens: 0,
      output_tokens: 0,
      tool_calls: [],
    });
    writeFileSync(parentTranscriptPath, `${parentSteps.map((s) => JSON.stringify(s)).join("\n")}\n`);
    runHook("expense-tracker.mjs", { ...common, hookEventName: "PostInvocation" }, coreRoot);

    const warnGate = runHook("budget-gate.mjs", { ...common, hookEventName: "PreInvocation", invocationNum: 1 }, coreRoot);
    expectEqual(warnGate.terminationBehavior, "");
    expectMatch(warnGate.injectSteps[0].systemMessage.systemMessage, /Budget Warning/);

    parentSteps.push({
      step_index: 5,
      created_at: "2026-12-16T10:01:30.000Z",
      model: "gemini-4-neon-high",
      input_tokens: 100_000,
      cache_read_tokens: 0,
      output_tokens: 0,
      tool_calls: [],
    });
    writeFileSync(parentTranscriptPath, `${parentSteps.map((s) => JSON.stringify(s)).join("\n")}\n`);
    runHook("expense-tracker.mjs", { ...common, hookEventName: "PostInvocation" }, coreRoot);

    const stopGate = runHook("budget-gate.mjs", { ...common, hookEventName: "PreInvocation", invocationNum: 2 }, coreRoot);
    expectEqual(stopGate.terminationBehavior, "terminate");

    process.stdout.write("All sdd-kit v1.3 checks passed.\n");
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

main();
