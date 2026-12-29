import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

    // 4. sdd change reopens DONE spec cleanly by ID and writes spec-changes.md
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
    const changesMd = readFileSync(join(specDir, "spec-changes.md"), "utf8");
    expectMatch(changesMd, /Support refunds/, "spec-changes.md records change title");

    // 5. guard.strictPaths denies sensitive path even in advisory mode when story is focused
    runCli("sdd.mjs", ["focus", "AF-001", "--conversation", "conv-factory-1", "--dir", dir], dir, coreRoot);
    cfg.guard.strictPaths = ["src/auth/"];
    writeFileSync(join(dir, ".sdd", "project", "config.json"), JSON.stringify(cfg, null, 2));
    const strictGuard = runHook(
      "phase-guard.mjs",
      {
        cwd: dir,
        workspacePaths: [dir],
        conversationId: "conv-factory-1",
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
        conversationId: "conv-factory-1",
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
    expectMatch(statusOut, /No focused\/active spec in mini/, "Minimal config.json works with sdd status");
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

function testGitBinAndPrefixInit() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-git-bin-"));
  try {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "demo-app", scripts: {} }, null, 2));
    execFileSync("node", [join(STARTER_ROOT, "bin", "sdd.mjs"), "init", "--dir", dir, "--prefix", "DEMO"], {
      cwd: dir,
      encoding: "utf8",
    });

    const cfg = JSON.parse(readFileSync(join(dir, ".sdd", "project", "config.json"), "utf8"));
    expectEqual(cfg.idPrefix, "DEMO", "bin/sdd.mjs init --prefix sets idPrefix");
    expectEqual(cfg.specsDir, ".sdd/project/specs", "specsDir configured");
    expectEqual(cfg.focus.requireConfirmation, true, "focus.requireConfirmation defaults to true");

    const budget = JSON.parse(readFileSync(join(dir, ".sdd", "project", "budget.json"), "utf8"));
    expectEqual(budget.defaults.budgetUsd, 20, "budget defaults.budgetUsd configured");
    expectEqual(budget.adhoc.trackSpend, true, "budget adhoc.trackSpend configured");

    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    expectEqual(pkg.scripts.sdd, "node .sdd/core/scripts/sdd.mjs", "init adds sdd script to package.json");
    expectEqual(existsSync(join(dir, ".sdd", "core", "COMMANDS.md")), true, "init copies .sdd/core/COMMANDS.md");

    const coreRoot = join(dir, ".sdd", "core");
    const helpOut = runCli("sdd.mjs", ["help"], dir, coreRoot);
    for (const cmd of ["new", "task", "discover", "budget", "explain", "tree", "search", "doctor"]) {
      expectMatch(helpOut, new RegExp(`\\b${cmd}\\b`), `sdd help lists ${cmd}`);
    }
    const budgetHelp = runCli("sdd.mjs", ["help", "budget"], dir, coreRoot);
    expectMatch(budgetHelp, /budget set/, "sdd help budget lists subcommands");
    const commandsJson = JSON.parse(runCli("sdd.mjs", ["commands", "--json"], dir, coreRoot));
    expectTrue(Array.isArray(commandsJson) && commandsJson.length >= 6, "sdd commands --json returns command groups");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testTasksAndBudgetCli() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-tasks-budget-"));
  try {
    writeFileSync(join(dir, "playwright.config.ts"), "export default {};\n");
    runCli("init.mjs", ["--dir", dir, "--prefix", "ACME", "--no-foundations"]);
    const coreRoot = join(dir, ".sdd", "core");

    // Auto-generates ACME-001 when ID is omitted
    runCli("sdd.mjs", ["new", "checkout", "--budget", "0.50", "--surfaces", "api", "--dir", dir], dir, coreRoot);
    runCli("sdd.mjs", ["task", "add", "--tag", "API", "Create checkout session", "--dir", dir], dir, coreRoot);
    runCli("sdd.mjs", ["task", "start", "T1", "--dir", dir], dir, coreRoot);

    const specDir = join(dir, ".sdd", "project", "specs", "ACME-001-checkout");
    expectEqual(existsSync(join(specDir, "state.json")), true, "Spec created under specs/ with prefixed auto-ID");

    const transcriptPath = join(dir, "transcript.jsonl");
    writeFileSync(
      transcriptPath,
      `${JSON.stringify({
        step_index: 1,
        created_at: "2026-12-20T10:00:00.000Z",
        model: "gemini-4-neon-high",
        input_tokens: 240_000,
        cache_read_tokens: 0,
        output_tokens: 0,
        tool_calls: [],
      })}\n`,
    );

    runCli("expense-tracker.mjs", ["--transcript", transcriptPath, "--spec", "ACME-001", "--workspace", dir], dir, coreRoot);
    const rep = JSON.parse(readFileSync(join(specDir, "expense-report.json"), "utf8"));
    expectEqual(rep.byTask[0].taskId, "T1", "Spend attributed to active task T1");
    expectEqual(rep.totals.costUsd, 0.6, "Spec cost calculated");

    const convId = "33333333-3333-4333-8333-333333333333";
    runCli("sdd.mjs", ["focus", "ACME-001", "--conversation", convId, "--dir", dir], dir, coreRoot);
    const stopGate = runHook(
      "budget-gate.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: convId, hookEventName: "PreInvocation" },
      coreRoot,
    );
    expectEqual(stopGate.terminationBehavior, "terminate", "Spec budget cap stops focused spec");

    runCli("sdd.mjs", ["task", "done", "T1", "--dir", dir], dir, coreRoot);
    const taskOut = runCli("sdd.mjs", ["task", "list", "--dir", dir], dir, coreRoot);
    expectMatch(taskOut, /\[x\] T1/, "T1 marked done");

    const treeOut = runCli("sdd.mjs", ["tree", "--budget", "--tasks", "--dir", dir], dir, coreRoot);
    expectMatch(treeOut, /ACME-001/, "tree shows spec");
    expectMatch(treeOut, /\[x\] T1/, "tree shows tasks");

    const budgetOut = runCli("sdd.mjs", ["budget", "--dir", dir], dir, coreRoot);
    expectMatch(budgetOut, /ACME-001/, "budget overview lists spec");

    runCli("sdd.mjs", ["budget", "set", "ACME-001", "5.00", "--dir", dir], dir, coreRoot);
    const updatedBudget = JSON.parse(readFileSync(join(dir, ".sdd", "project", "budget.json"), "utf8"));
    expectEqual(updatedBudget.specs["ACME-001"].budgetUsd, 5, "sdd budget set updates spec budget");

    const explainOut = runCli("sdd.mjs", ["explain", "ACME-001", "--dir", dir], dir, coreRoot);
    expectMatch(explainOut, /ACME-001/, "explain spec works");

    const searchOut = runCli("sdd.mjs", ["search", "checkout", "--dir", dir], dir, coreRoot);
    expectMatch(searchOut, /ACME-001/, "search finds spec");

    const doctorOut = runCli("sdd.mjs", ["doctor", "--dir", dir], dir, coreRoot);
    expectMatch(doctorOut, /PASS\s+config\.json/, "doctor passes config check");
    expectMatch(doctorOut, /PASS\s+core\/COMMANDS\.md/, "doctor verifies COMMANDS.md");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testSessionFocusAndFreeForm() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-focus-"));
  try {
    const brainRoot = join(dir, "brain");
    const freeConv = "44444444-4444-4444-8444-444444444444";
    const focusedConv = "55555555-5555-4555-8555-555555555555";
    const freeArt = join(brainRoot, freeConv);
    const freeTx = join(freeArt, ".system_generated", "logs", "transcript.jsonl");
    mkdirSync(join(freeArt, ".system_generated", "logs"), { recursive: true });
    writeFileSync(join(dir, "playwright.config.ts"), "export default {};\n");
    runCli("init.mjs", ["--dir", dir, "--prefix", "APP", "--no-foundations"]);
    const coreRoot = join(dir, ".sdd", "core");

    runCli("sdd.mjs", ["new", "APP-001", "capped-spec", "--budget", "0.10", "--dir", dir], dir, coreRoot);

    const unboundGate = runHook(
      "budget-gate.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: freeConv, artifactDirectoryPath: freeArt, hookEventName: "PreInvocation" },
      coreRoot,
    );
    expectEqual(unboundGate.terminationBehavior, "", "Unbound conversation is never blocked by spec budget");
    expectMatch(unboundGate.injectSteps[0].systemMessage.systemMessage, /SDD Focus Check/, "Unbound conversation asks to confirm focus");

    runCli("sdd.mjs", ["focus", "--adhoc", "--conversation", freeConv, "--artifact-dir", freeArt, "--dir", dir], dir, coreRoot);
    writeFileSync(
      freeTx,
      `${JSON.stringify({
        step_index: 1,
        created_at: "2026-12-20T11:00:00.000Z",
        model: "gemini-4-neon-high",
        input_tokens: 80_000,
        cache_read_tokens: 0,
        output_tokens: 0,
        tool_calls: [],
      })}\n`,
    );
    runHook(
      "expense-tracker.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: freeConv, artifactDirectoryPath: freeArt, transcriptPath: freeTx, hookEventName: "PostInvocation" },
      coreRoot,
    );

    const adhocRep = JSON.parse(readFileSync(join(dir, ".sdd", ".cache", "adhoc-expense.json"), "utf8"));
    expectEqual(adhocRep.totals.costUsd, 0.2, "Ad-hoc spend isolated in adhoc-expense.json");
    expectEqual(
      existsSync(join(dir, ".sdd", "project", "specs", "APP-001-capped-spec", "expense-report.json")),
      false,
      "Ad-hoc spend must NOT pollute APP-001 expense-report.json",
    );

    runCli("sdd.mjs", ["focus", "APP-001", "--conversation", focusedConv, "--dir", dir], dir, coreRoot);
    const focusedStatus = JSON.parse(runCli("sdd.mjs", ["focus", "--status", "--conversation", focusedConv, "--dir", dir], dir, coreRoot));
    expectEqual(focusedStatus.mode, "spec", "focus --status returns spec mode");
    expectEqual(focusedStatus.specId, "APP-001", "focus --status returns focused specId");

    // Verify focus/unfocus are hidden from user-facing CLI help
    const helpOut = runCli("sdd.mjs", ["help", "--dir", dir], dir, coreRoot);
    expectEqual(/Session Focus/.test(helpOut), false, "sdd help must not list Session Focus group");
    expectEqual(/^\s+(focus|unfocus)\s/m.test(helpOut), false, "sdd help must not expose focus/unfocus commands");

    // Verify sdd change auto-binds conversation focus
    const changeConv = "66666666-6666-4666-8666-666666666666";
    runCli("sdd.mjs", ["change", "APP-001", "--title", "Follow-up", "--conversation", changeConv, "--dir", dir], dir, coreRoot);
    const changeStatus = JSON.parse(runCli("sdd.mjs", ["focus", "--status", "--conversation", changeConv, "--dir", dir], dir, coreRoot));
    expectEqual(changeStatus.mode, "spec", "sdd change auto-binds conversation to spec mode");
    expectEqual(changeStatus.specId, "APP-001", "sdd change auto-binds conversation to APP-001");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testDiscoverSpecs() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-discover-"));
  try {
    mkdirSync(join(dir, "src", "app", "api", "plans"), { recursive: true });
    mkdirSync(join(dir, "src", "db", "schemas"), { recursive: true });
    mkdirSync(join(dir, "src", "services"), { recursive: true });
    writeFileSync(join(dir, "src", "app", "api", "plans", "route.ts"), "export function GET() {}\n");
    writeFileSync(join(dir, "src", "db", "schemas", "plan.ts"), "export const plan = {};\n");
    writeFileSync(join(dir, "src", "services", "planService.ts"), "export function listPlans() {}\n");
    writeFileSync(join(dir, "playwright.config.ts"), "export default {};\n");

    runCli("init.mjs", ["--dir", dir, "--prefix", "DSC"]);
    const coreRoot = join(dir, ".sdd", "core");

    const scanJson = JSON.parse(runCli("sdd.mjs", ["discover", "--scan", "--json", "--dir", dir], dir, coreRoot));
    expectEqual(scanJson.foundations.length, 5, "discover returns 5 default foundation specs");
    expectEqual(scanJson.specs.length, 6, "discover returns 5 foundations + 1 domain spec");
    const plansSpec = scanJson.specs.find((s) => s.slug === "plans");
    expectTrue(Boolean(plansSpec), "discover clusters route+schema+service into plans spec");
    expectEqual(plansSpec.specId, "DSC-006", "discover assigns product domain after 001-005 foundations");

    runCli("sdd.mjs", ["discover", "--scaffold", "--dir", dir], dir, coreRoot);
    expectEqual(existsSync(join(dir, ".sdd", "project", "specs", "DSC-006-plans", "state.json")), true, "discover --scaffold creates domain spec at 006 under specs/");
    expectEqual(existsSync(join(dir, ".sdd", "project", "specs", "DSC-006-plans", "scenarios", "api.feature")), true, "discover --scaffold creates api.feature");

    const routeExplain = runCli("sdd.mjs", ["explain", "/api/plans", "--dir", dir], dir, coreRoot);
    expectMatch(routeExplain, /DSC-006/, "explain /api/plans finds owning spec");

    mkdirSync(join(dir, "src", "app", "api", "invoices"), { recursive: true });
    writeFileSync(join(dir, "src", "app", "api", "invoices", "route.ts"), "export function GET() {}\n");
    mkdirSync(join(dir, "terraform"), { recursive: true });
    writeFileSync(join(dir, "terraform", "main.tf"), "# infra\n");
    const diffJson = JSON.parse(runCli("sdd.mjs", ["discover", "--diff", "--json", "--dir", dir], dir, coreRoot));
    expectEqual(diffJson.uncoveredRoutes.length, 1, "discover --diff detects newly added uncovered route");
    expectEqual(diffJson.uncoveredFoundationFiles.length, 1, "discover --diff detects newly added uncovered foundation file");
    expectEqual(diffJson.uncoveredFoundationFiles[0].foundation, "devops", "uncovered foundation file maps to devops");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testFoundationSpecs() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-foundations-"));
  const subDir = mkdtempSync(join(tmpdir(), "sdd-foundations-subset-"));
  const offDir = mkdtempSync(join(tmpdir(), "sdd-foundations-off-"));
  try {
    // Seed realistic files across all 5 foundations + /health + a vertical domain
    mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
    mkdirSync(join(dir, "src", "app", "api", "health"), { recursive: true });
    mkdirSync(join(dir, "src", "app", "api", "orders"), { recursive: true });
    mkdirSync(join(dir, "src", "db"), { recursive: true });
    writeFileSync(join(dir, ".env.example"), "NODE_ENV=development\nDATABASE_URL=\n");
    writeFileSync(join(dir, ".github", "workflows", "ci.yml"), "name: CI\n");
    writeFileSync(join(dir, "Dockerfile"), "FROM node:20-alpine\n");
    writeFileSync(join(dir, "drizzle.config.ts"), "export default {};\n");
    writeFileSync(join(dir, "src", "db", "index.ts"), "export const db = {};\n");
    writeFileSync(join(dir, "src", "middleware.ts"), "export function middleware() {}\n");
    writeFileSync(join(dir, "src", "app", "api", "health", "route.ts"), "export function GET() {}\n");
    writeFileSync(join(dir, "src", "app", "api", "orders", "route.ts"), "export function GET() {}\n");
    writeFileSync(join(dir, "next.config.ts"), "export default {};\n");
    writeFileSync(join(dir, "src", "app", "layout.tsx"), "export default function Layout() {}\n");
    writeFileSync(join(dir, "playwright.config.ts"), "export default {};\n");

    runCli("init.mjs", ["--dir", dir, "--prefix", "FND"]);
    const coreRoot = join(dir, ".sdd", "core");

    // 1. All 5 foundation specs exist with type/domain foundation and pre-scanned ownedPaths
    const expected = [
      ["FND-001-environments", ".env.example"],
      ["FND-002-devops", "Dockerfile"],
      ["FND-003-database", "drizzle.config.ts"],
      ["FND-004-backend", "src/middleware.ts"],
      ["FND-005-frontend", "next.config.ts"],
    ];
    for (const [folder, expectedFile] of expected) {
      const stPath = join(dir, ".sdd", "project", "specs", folder, "state.json");
      expectEqual(existsSync(stPath), true, `Default init scaffolds ${folder}`);
      const st = JSON.parse(readFileSync(stPath, "utf8"));
      expectEqual(st.type, "foundation", `${folder} type is foundation`);
      expectEqual(st.domain, "foundation", `${folder} domain is foundation`);
      expectTrue(st.ownedPaths.includes(expectedFile), `${folder} ownedPaths includes ${expectedFile}`);
    }
    expectEqual(existsSync(join(dir, ".sdd", "project", "specs", "FND-002-devops", "scenarios", "infra.feature")), true, "FND-002-devops scaffolds infra.feature");
    expectEqual(existsSync(join(dir, ".sdd", "project", "specs", "FND-002-devops", "scenarios", "ci-cd.feature")), true, "FND-002-devops scaffolds ci-cd.feature");
    for (const feFile of ["ui.feature", "a11y.feature", "responsive.feature", "resilience.feature", "performance.feature"]) {
      expectEqual(
        existsSync(join(dir, ".sdd", "project", "specs", "FND-005-frontend", "scenarios", feFile)),
        true,
        `FND-005-frontend scaffolds ${feFile}`,
      );
    }

    // 2. Doctor & CI gate pass out of the box on default foundation specs
    const doctorJson = JSON.parse(runCli("sdd.mjs", ["doctor", "--json", "--dir", dir], dir, coreRoot));
    expectEqual(doctorJson.ok, true, "doctor passes with default foundation specs");
    const fndCheck = doctorJson.checks.find((c) => c.name === "foundations");
    expectMatch(fndCheck.detail, /5\/5 foundation specs present/, "doctor reports 5/5 foundation specs");
    runCli("ci-check.mjs", ["--dir", dir], dir, coreRoot);

    // 3. sdd explain resolves files via ownedPaths
    const expDocker = JSON.parse(runCli("sdd.mjs", ["explain", "Dockerfile", "--json", "--dir", dir], dir, coreRoot));
    expectEqual(expDocker.owners[0].id, "FND-002", "explain Dockerfile resolves to FND-002");
    expectTrue(expDocker.owners[0].files.includes("ownedPaths"), "explain matched via ownedPaths");
    const expEnv = JSON.parse(runCli("sdd.mjs", ["explain", ".env.example", "--json", "--dir", dir], dir, coreRoot));
    expectEqual(expEnv.owners[0].id, "FND-001", "explain .env.example resolves to FND-001");
    const expDrizzle = JSON.parse(runCli("sdd.mjs", ["explain", "drizzle.config.ts", "--json", "--dir", dir], dir, coreRoot));
    expectEqual(expDrizzle.owners[0].id, "FND-003", "explain drizzle.config.ts resolves to FND-003");

    // 4. discover --scan excludes /health from Pass 2 and assigns orders to FND-006
    const scanJson = JSON.parse(runCli("sdd.mjs", ["discover", "--scan", "--json", "--dir", dir], dir, coreRoot));
    const domainSpecs = scanJson.specs.filter((s) => s.type !== "foundation");
    expectEqual(domainSpecs.length, 1, "Pass 2 excludes /health and emits only orders domain");
    expectEqual(domainSpecs[0].specId, "FND-006", "orders domain assigned FND-006");
    expectEqual(domainSpecs[0].slug, "orders", "orders domain slug");

    // 5. discover --scaffold creates FND-006-orders without clobbering FND-001..FND-005
    const fnd2StatePath = join(dir, ".sdd", "project", "specs", "FND-002-devops", "state.json");
    const fnd2Before = readFileSync(fnd2StatePath, "utf8");
    runCli("sdd.mjs", ["discover", "--scaffold", "--dir", dir], dir, coreRoot);
    expectEqual(readFileSync(fnd2StatePath, "utf8"), fnd2Before, "discover --scaffold preserves existing foundation spec");
    expectEqual(existsSync(join(dir, ".sdd", "project", "specs", "FND-006-orders", "state.json")), true, "discover --scaffold creates FND-006-orders");

    const ctxMd = readFileSync(join(dir, ".sdd", "project", "context-map.md"), "utf8");
    expectMatch(ctxMd, /## Foundation Specs/, "context-map.md includes Foundation Specs section");
    expectTrue(ctxMd.indexOf("## Foundation Specs") < ctxMd.indexOf("## Spec Ownership Directory"), "Foundation Specs appears before Spec Ownership Directory");

    // 6. sdd tree groups Foundations (5) and Features (1)
    const treeOut = runCli("sdd.mjs", ["tree", "--dir", dir], dir, coreRoot);
    expectMatch(treeOut, /Foundations \(5\)/, "tree groups Foundations (5)");
    expectMatch(treeOut, /Features \(1\)/, "tree groups Features (1)");

    // 7. discover --diff detects newly added terraform/main.tf mapped to FND-002
    mkdirSync(join(dir, "terraform"), { recursive: true });
    writeFileSync(join(dir, "terraform", "main.tf"), "terraform {}\n");
    const diffJson = JSON.parse(runCli("sdd.mjs", ["discover", "--diff", "--json", "--dir", dir], dir, coreRoot));
    const tfHit = diffJson.uncoveredFoundationFiles.find((u) => u.file === "terraform/main.tf");
    expectTrue(Boolean(tfHit), "discover --diff flags terraform/main.tf");
    expectEqual(tfHit.specId, "FND-002", "terraform/main.tf mapped to FND-002");

    // 8. sdd change works on foundation spec
    runCli("sdd.mjs", ["change", "FND-002", "--type", "chore", "--title", "Add Terraform module", "--dir", dir], dir, coreRoot);
    expectEqual(existsSync(join(dir, ".sdd", "project", "specs", "FND-002-devops", "spec-changes.md")), true, "sdd change creates spec-changes.md on foundation spec");

    // 9. init --foundations subset and invalid rejection
    runCli("init.mjs", ["--dir", subDir, "--prefix", "SUB", "--foundations", "environments,devops"]);
    const subCore = join(subDir, ".sdd", "core");
    expectEqual(existsSync(join(subDir, ".sdd", "project", "specs", "SUB-001-environments", "state.json")), true, "subset creates environments");
    expectEqual(existsSync(join(subDir, ".sdd", "project", "specs", "SUB-002-devops", "state.json")), true, "subset creates devops");
    expectEqual(existsSync(join(subDir, ".sdd", "project", "specs", "SUB-003-database", "state.json")), false, "subset skips database");

    let invalidRejected = false;
    try {
      runCli("init.mjs", ["--dir", subDir, "--foundations", "nonexistent"]);
    } catch {
      invalidRejected = true;
    }
    expectEqual(invalidRejected, true, "init rejects unknown foundation slug");

    // 10. sdd new --template works and rejects unknown templates
    runCli("sdd.mjs", ["new", "--template", "database", "--dir", subDir], subDir, subCore);
    expectEqual(existsSync(join(subDir, ".sdd", "project", "specs", "SUB-003-database", "scenarios", "database.feature")), true, "sdd new --template database creates database.feature");
    // Verify grouped core templates layout and backward-compatible project overrides
    expectEqual(existsSync(join(subCore, "templates", "foundations")), false, "templates/foundations directory removed");
    expectEqual(existsSync(join(subCore, "templates", "backend", "api.feature")), true, "grouped backend/api.feature exists");
    mkdirSync(join(subDir, ".sdd", "project", "templates", "devops"), { recursive: true });
    writeFileSync(join(subDir, ".sdd", "project", "templates", "devops", "infra.feature"), "@web @infra @spec:<ID>\nFeature: Grouped Override <Feature Title>\n\n  @happy-path\n  Scenario: Custom grouped infra\n    Given a grouped override\n    Then it is used\n");
    writeFileSync(join(subDir, ".sdd", "project", "templates", "ui.feature"), "@web @ui @spec:<ID>\nFeature: Flat Override <Feature Title>\n\n  @happy-path\n  Scenario: Custom flat ui\n    Given a flat override\n    Then it is used\n");
    runCli("sdd.mjs", ["new", "override-check", "--surfaces", "infra,ui,theming,i18n", "--dir", subDir], subDir, subCore);
    expectMatch(readFileSync(join(subDir, ".sdd", "project", "specs", "SUB-004-override-check", "scenarios", "infra.feature"), "utf8"), /Grouped Override/, "grouped project template override works");
    expectMatch(readFileSync(join(subDir, ".sdd", "project", "specs", "SUB-004-override-check", "scenarios", "ui.feature"), "utf8"), /Flat Override/, "flat project template override stays backward-compatible");
    expectEqual(existsSync(join(subDir, ".sdd", "project", "specs", "SUB-004-override-check", "scenarios", "theming.feature")), true, "on-demand theming surface generates theming.feature");
    expectEqual(existsSync(join(subDir, ".sdd", "project", "specs", "SUB-004-override-check", "scenarios", "i18n.feature")), true, "on-demand i18n surface generates i18n.feature");
    let badTplRejected = false;
    try {
      runCli("sdd.mjs", ["new", "bad", "--template", "unknown-tpl", "--dir", subDir], subDir, subCore);
    } catch {
      badTplRejected = true;
    }
    expectEqual(badTplRejected, true, "sdd new rejects unknown --template");

    // 11. init --no-foundations disables foundation scaffolding & discovery
    runCli("init.mjs", ["--dir", offDir, "--prefix", "OFF", "--no-foundations"]);
    const offCfg = JSON.parse(readFileSync(join(offDir, ".sdd", "project", "config.json"), "utf8"));
    expectEqual(offCfg.discovery.foundations, false, "--no-foundations sets discovery.foundations=false");
    const offTree = JSON.parse(runCli("sdd.mjs", ["tree", "--json", "--dir", offDir], offDir, join(offDir, ".sdd", "core")));
    expectEqual(offTree.specs.length, 0, "--no-foundations scaffolds 0 specs");

    // 12. Brownfield collision-safe ID allocation (when 001 is occupied)
    const brnDir = mkdtempSync(join(tmpdir(), "sdd-foundations-brn-"));
    try {
      runCli("init.mjs", ["--dir", brnDir, "--prefix", "BRN", "--no-foundations"]);
      const brnCore = join(brnDir, ".sdd", "core");
      runCli("sdd.mjs", ["new", "BRN-001", "existing-feature", "--dir", brnDir], brnDir, brnCore);
      const brnCfgPath = join(brnDir, ".sdd", "project", "config.json");
      const brnCfg = JSON.parse(readFileSync(brnCfgPath, "utf8"));
      brnCfg.discovery = { foundations: "auto", customFoundations: [] };
      writeFileSync(brnCfgPath, JSON.stringify(brnCfg, null, 2));
      const brnScan = JSON.parse(runCli("sdd.mjs", ["discover", "--scan", "--json", "--dir", brnDir], brnDir, brnCore));
      const envFound = brnScan.foundations.find((f) => f.slug === "environments");
      const devopsFound = brnScan.foundations.find((f) => f.slug === "devops");
      expectEqual(envFound.specId, "BRN-002", "collision-safe allocator skips occupied BRN-001");
      expectEqual(devopsFound.specId, "BRN-003", "collision-safe allocator assigns BRN-003 to devops");
      expectEqual(
        existsSync(join(brnDir, ".sdd", "project", "specs", "BRN-001-existing-feature", "state.json")),
        true,
        "existing BRN-001-existing-feature preserved",
      );
    } finally {
      rmSync(brnDir, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(subDir, { recursive: true, force: true });
    rmSync(offDir, { recursive: true, force: true });
  }
}

function testBudgetCalculationFixes() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-budget-fixes-"));
  try {
    const brainRoot = join(dir, "brain");
    const parentConv = "77777777-7777-4777-8777-777777777777";
    const unrelatedConv = "88888888-8888-4888-8888-888888888888";
    const realSubConv = "99999999-9999-4999-8999-999999999999";
    const unboundConv = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    const parentArt = join(brainRoot, parentConv);
    const parentTx = join(parentArt, ".system_generated", "logs", "transcript.jsonl");
    const unrelatedTx = join(brainRoot, unrelatedConv, ".system_generated", "logs", "transcript.jsonl");
    const realSubTx = join(brainRoot, realSubConv, ".system_generated", "logs", "transcript.jsonl");
    const unboundArt = join(brainRoot, unboundConv);
    const unboundTx = join(unboundArt, ".system_generated", "logs", "transcript.jsonl");

    mkdirSync(join(parentArt, ".system_generated", "logs"), { recursive: true });
    mkdirSync(join(brainRoot, unrelatedConv, ".system_generated", "logs"), { recursive: true });
    mkdirSync(join(brainRoot, realSubConv, ".system_generated", "logs"), { recursive: true });
    mkdirSync(join(unboundArt, ".system_generated", "logs"), { recursive: true });

    writeFileSync(join(dir, "playwright.config.ts"), "export default {};\n");
    runCli("init.mjs", ["--dir", dir, "--prefix", "FIX", "--no-foundations"]);
    const coreRoot = join(dir, ".sdd", "core");

    runCli("sdd.mjs", ["new", "FIX-001", "calc-spec", "--budget", "0.20", "--dir", dir], dir, coreRoot);
    runCli("sdd.mjs", ["task", "add", "--tag", "API", "Compute totals", "--dir", dir], dir, coreRoot);
    runCli("sdd.mjs", ["task", "start", "T1", "--conversation", parentConv, "--dir", dir], dir, coreRoot);

    const budgetPath = join(dir, ".sdd", "project", "budget.json");
    const budgetCfg = JSON.parse(readFileSync(budgetPath, "utf8"));
    budgetCfg.defaults.taskSoftWarnUsd = 0.05;
    budgetCfg.adhoc.warnAtUsd = 0.1;
    budgetCfg.adhoc.enforce = false;
    writeFileSync(budgetPath, JSON.stringify(budgetCfg, null, 2));

    // Unrelated conversation transcript (should NOT be pulled in)
    writeFileSync(
      unrelatedTx,
      `${JSON.stringify({
        step_index: 1,
        created_at: "2026-12-22T10:00:00.000Z",
        model: "gemini-helium-high",
        input_tokens: 500_000,
        cache_read_tokens: 0,
        output_tokens: 0,
      })}\n`,
    );

    // Real subagent transcript (SHOULD be pulled in)
    writeFileSync(
      realSubTx,
      `${JSON.stringify({
        step_index: 1,
        created_at: "2026-12-22T10:00:05.000Z",
        model: "gemini-helium-high",
        input_tokens: 20_000,
        cache_read_tokens: 0,
        output_tokens: 0,
      })}\n`,
    );

    // Parent mentions unrelatedConv in a generic read_file output, and creates realSubConv via invoke_subagent output
    const parentLines = [
      {
        step_index: 1,
        created_at: "2026-12-22T10:00:00.000Z",
        model: "gemini-helium-high",
        input_tokens: 20_000,
        cache_read_tokens: 0,
        output_tokens: 0,
        tool_calls: [{ name: "read_file" }],
      },
      {
        step_index: 2,
        created_at: "2026-12-22T10:00:01.000Z",
        content: `Read expense-report referencing ${unrelatedConv}`,
      },
      {
        step_index: 3,
        created_at: "2026-12-22T10:00:02.000Z",
        content: `Created the following subagent:\n{\n  "conversationId": "${realSubConv}"\n}`,
      },
    ];
    writeFileSync(parentTx, `${parentLines.map((l) => JSON.stringify(l)).join("\n")}\n`);

    runHook(
      "expense-tracker.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: parentConv, artifactDirectoryPath: parentArt, transcriptPath: parentTx, hookEventName: "PostInvocation" },
      coreRoot,
    );

    // Bug 5: append retried PLANNER_RESPONSE with duplicate/rewound step_index 1
    parentLines.push({
      step_index: 1,
      created_at: "2026-12-22T10:00:10.000Z",
      model: "gemini-helium-high",
      input_tokens: 10_000,
      cache_read_tokens: 0,
      output_tokens: 0,
    });
    writeFileSync(parentTx, `${parentLines.map((l) => JSON.stringify(l)).join("\n")}\n`);
    runHook(
      "expense-tracker.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: parentConv, artifactDirectoryPath: parentArt, transcriptPath: parentTx, hookEventName: "PostInvocation" },
      coreRoot,
    );

    const specDir = join(dir, ".sdd", "project", "specs", "FIX-001-calc-spec");
    const report = JSON.parse(readFileSync(join(specDir, "expense-report.json"), "utf8"));
    // Bug 1: only realSubConv rolled up, NOT unrelatedConv
    expectEqual(report.subagents.map((s) => s.conversationId), [realSubConv], "Only real subagent should be rolled up");
    // Bug 3: gemini-helium-high uses pricing.json (not default_fallback)
    expectEqual(report.byModel[0].pricingSource, "pricing.json", "gemini-helium-high should match pricing.json");
    // Bug 5: parent (20k + 10k retry) + real subagent (20k) = 50k @ $2/1M = $0.10
    expectEqual(report.totals.costUsd, 0.1, "Retried duplicate step_index must be counted");

    // Bug 4: taskSoftWarnUsd emits SDD Kit Task Spend Notice for active task T1
    const taskWarnGate = runHook(
      "budget-gate.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: parentConv, artifactDirectoryPath: parentArt, hookEventName: "PreInvocation" },
      coreRoot,
    );
    expectEqual(
      taskWarnGate.injectSteps.some((s) => /Task Spend Notice/.test(s.systemMessage?.systemMessage || "")),
      true,
      "taskSoftWarnUsd should emit Task Spend Notice",
    );

    // Bug 6a: budget.json hardCapBypass: false overrides stale state.budgetHardCapBypass: true
    const statePath = join(specDir, "state.json");
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    state.budgetHardCapBypass = true;
    writeFileSync(statePath, JSON.stringify(state, null, 2));

    const updatedBudget = JSON.parse(readFileSync(budgetPath, "utf8"));
    updatedBudget.specs["FIX-001"].budgetUsd = 0.05;
    updatedBudget.specs["FIX-001"].hardCapBypass = false;
    writeFileSync(budgetPath, JSON.stringify(updatedBudget, null, 2));

    const bypassOverrideGate = runHook(
      "budget-gate.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: parentConv, artifactDirectoryPath: parentArt, hookEventName: "PreInvocation" },
      coreRoot,
    );
    expectEqual(bypassOverrideGate.terminationBehavior, "terminate", "budget.json hardCapBypass: false must override stale state.json true");

    // Bug 2: unbound Free-Form session enforces adhoc warnAtUsd & enforce
    writeFileSync(
      unboundTx,
      `${JSON.stringify({
        step_index: 1,
        created_at: "2026-12-22T11:00:00.000Z",
        model: "gemini-helium-high",
        input_tokens: 100_000,
        cache_read_tokens: 0,
        output_tokens: 0,
      })}\n`,
    );
    runHook(
      "expense-tracker.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: unboundConv, artifactDirectoryPath: unboundArt, transcriptPath: unboundTx, hookEventName: "PostInvocation" },
      coreRoot,
    );

    const unboundWarnGate = runHook(
      "budget-gate.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: unboundConv, artifactDirectoryPath: unboundArt, hookEventName: "PreInvocation" },
      coreRoot,
    );
    expectEqual(
      unboundWarnGate.injectSteps.some((s) => /Ad-hoc Spend Notice/.test(s.systemMessage?.systemMessage || "")),
      true,
      "Unbound session must emit Ad-hoc Spend Notice when over warnAtUsd",
    );

    const enforceBudget = JSON.parse(readFileSync(budgetPath, "utf8"));
    enforceBudget.adhoc.enforce = true;
    writeFileSync(budgetPath, JSON.stringify(enforceBudget, null, 2));
    const unboundStopGate = runHook(
      "budget-gate.mjs",
      { cwd: dir, workspacePaths: [dir], conversationId: unboundConv, artifactDirectoryPath: unboundArt, hookEventName: "PreInvocation" },
      coreRoot,
    );
    expectEqual(unboundStopGate.terminationBehavior, "terminate", "Unbound session must terminate when adhoc.enforce is true");

    // Bug 6b: reset-adhoc removes ADHOC row from ledger.csv while keeping FIX-001
    const ledgerBefore = readFileSync(join(dir, ".sdd", "project", "ledger.csv"), "utf8");
    expectMatch(ledgerBefore, /^ADHOC,/m, "ledger.csv has ADHOC row before reset-adhoc");
    runCli("sdd.mjs", ["budget", "reset-adhoc", "--dir", dir], dir, coreRoot);
    const ledgerAfter = readFileSync(join(dir, ".sdd", "project", "ledger.csv"), "utf8");
    expectEqual(/^ADHOC,/m.test(ledgerAfter), false, "reset-adhoc must remove ADHOC row from ledger.csv");
    expectMatch(ledgerAfter, /^FIX-001,/m, "reset-adhoc must preserve spec rows in ledger.csv");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testExpandedHooks() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-expanded-hooks-"));
  try {
    // 1. Validate core hooks.json lists all 6 lifecycle events and scripts exist
    const hooksCfg = JSON.parse(readFileSync(join(CORE_ROOT, "hooks.json"), "utf8"));
    const eventsFound = new Set();
    for (const def of Object.values(hooksCfg)) {
      for (const [event, items] of Object.entries(def)) {
        if (event === "enabled" || !Array.isArray(items)) continue;
        eventsFound.add(event);
        for (const item of items) {
          const handlers = Array.isArray(item?.hooks) ? item.hooks : [item];
          for (const h of handlers) {
            const match = /node\s+(\S+)/.exec(String(h?.command || ""));
            expectTrue(Boolean(match), `Hook command specifies node script: ${h?.command}`);
            expectEqual(existsSync(resolve(CORE_ROOT, match[1])), true, `Hook script exists: ${match[1]}`);
          }
        }
      }
    }
    for (const ev of ["SessionStart", "PreToolUse", "PostToolUse", "PreInvocation", "PostInvocation", "Stop"]) {
      expectEqual(eventsFound.has(ev), true, `hooks.json includes ${ev}`);
    }

    // 2. session-start.mjs no-op on uninitialized repo
    const uninitStart = JSON.parse(
      execFileSync("node", [join(CORE_ROOT, "hooks", "session-start.mjs")], {
        cwd: CORE_ROOT,
        input: JSON.stringify({ cwd: dir, workspacePaths: [dir], hookEventName: "SessionStart" }),
        encoding: "utf8",
      }).trim(),
    );
    expectEqual(uninitStart, { injectSteps: [] }, "SessionStart no-op on uninitialized repo");

    // 3. post-tool-audit.mjs no-op on uninitialized repo
    const uninitPost = JSON.parse(
      execFileSync("node", [join(CORE_ROOT, "hooks", "post-tool-audit.mjs")], {
        cwd: CORE_ROOT,
        input: JSON.stringify({
          cwd: dir,
          workspacePaths: [dir],
          hookEventName: "PostToolUse",
          toolCall: { id: "u1", name: "write_file", args: { Path: "src/index.ts" } },
        }),
        encoding: "utf8",
      }).trim(),
    );
    expectEqual(uninitPost, {}, "PostToolUse no-op on uninitialized repo");

    // Initialize repo and test vendored hooks
    writeFileSync(join(dir, "playwright.config.ts"), "export default {};\n");
    runCli("init.mjs", ["--dir", dir, "--prefix", "HK", "--no-foundations"]);
    const coreRoot = join(dir, ".sdd", "core");
    const convId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const artDir = join(dir, "brain", convId);
    mkdirSync(join(artDir, "scratch"), { recursive: true });

    runCli("sdd.mjs", ["new", "HK-001", "hooks-demo", "--dir", dir], dir, coreRoot);
    runCli("sdd.mjs", ["approve", "--dir", dir], dir, coreRoot);

    const runCoreHook = (relScript, payload) =>
      JSON.parse(
        execFileSync("node", [join(coreRoot, relScript)], {
          cwd: coreRoot,
          input: JSON.stringify(payload),
          encoding: "utf8",
        }).trim(),
      );

    // 4. SessionStart injects strict protojson systemMessage
    const startOut = runCoreHook("hooks/session-start.mjs", {
      cwd: dir,
      workspacePaths: [dir],
      conversationId: convId,
      hookEventName: "SessionStart",
    });
    expectEqual(Object.keys(startOut), ["injectSteps"], "SessionStart emits only injectSteps");
    expectMatch(startOut.injectSteps[0].systemMessage.systemMessage, /HK-001/, "SessionStart mentions open spec");

    // 5. PostToolUse ignores errored tool calls
    const errOut = runCoreHook("hooks/post-tool-audit.mjs", {
      cwd: dir,
      workspacePaths: [dir],
      conversationId: convId,
      artifactDirectoryPath: artDir,
      hookEventName: "PostToolUse",
      error: "permission denied",
      toolCall: { id: "e1", name: "write_file", args: { Path: "src/app.ts" } },
    });
    expectEqual(errOut, {}, "PostToolUse ignores errored tool calls");
    expectEqual(existsSync(join(dir, ".sdd", ".cache", "edit-audit.jsonl")), false, "Errored edit must not be logged");

    // 6. PostToolUse appends edit-audit.jsonl on protected path edit
    const auditOut = runCoreHook("hooks/post-tool-audit.mjs", {
      cwd: dir,
      workspacePaths: [dir],
      conversationId: convId,
      artifactDirectoryPath: artDir,
      hookEventName: "PostToolUse",
      toolCall: { id: "e2", name: "edit_file", args: { Path: "src/app.ts" } },
    });
    expectEqual(auditOut, {}, "PostToolUse returns empty protojson");
    const auditLines = readFileSync(join(dir, ".sdd", ".cache", "edit-audit.jsonl"), "utf8").trim().split("\n");
    expectEqual(auditLines.length, 1, "One edit audit line appended");
    expectEqual(JSON.parse(auditLines[0]).targetPath, "src/app.ts", "Logged targetPath matches");

    // 7. PostToolUse detects post-edit drift on approved spec.md and budget-gate emits notice
    const specPath = join(dir, ".sdd", "project", "specs", "HK-001-hooks-demo", "spec.md");
    writeFileSync(specPath, `${readFileSync(specPath, "utf8")}\n# post-approval edit\n`);
    runCoreHook("hooks/post-tool-audit.mjs", {
      cwd: dir,
      workspacePaths: [dir],
      conversationId: convId,
      artifactDirectoryPath: artDir,
      hookEventName: "PostToolUse",
      toolCall: {
        id: "e3",
        name: "write_file",
        args: { Path: ".sdd/project/specs/HK-001-hooks-demo/spec.md" },
      },
    });
    const gateOut = runCoreHook("hooks/budget-gate.mjs", {
      cwd: dir,
      workspacePaths: [dir],
      conversationId: convId,
      artifactDirectoryPath: artDir,
      hookEventName: "PreInvocation",
      invocationNum: 0,
    });
    expectEqual(
      gateOut.injectSteps.some((s) => /Post-Edit Spec Drift Notice/.test(s.systemMessage?.systemMessage || "")),
      true,
      "budget-gate emits Post-Edit Spec Drift Notice",
    );

    // 8. Verify legacy scripts/ shim matches hooks/ behavior
    const shimGuard = runHook(
      "phase-guard.mjs",
      {
        cwd: dir,
        workspacePaths: [dir],
        conversationId: convId,
        hookEventName: "PreToolUse",
        toolCall: { id: "s1", name: "write_file", args: { Path: "src/app.ts" } },
      },
      coreRoot,
    );
    expectEqual(shimGuard.decision, "allow", "Legacy scripts/phase-guard.mjs shim works");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testMcpServer() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-mcp-"));
  try {
    writeFileSync(join(dir, "playwright.config.ts"), "export default {};\n");
    runCli("init.mjs", ["--dir", dir, "--prefix", "MCP", "--no-foundations"]);
    const coreRoot = join(dir, ".sdd", "core");
    const serverPath = join(coreRoot, "mcp", "server.mjs");

    expectEqual(existsSync(join(coreRoot, "mcp_config.json")), true, "Vendored mcp_config.json exists");
    expectEqual(existsSync(serverPath), true, "Vendored mcp/server.mjs exists");

    const requests = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "ping" },
      { jsonrpc: "2.0", id: 3, method: "tools/list" },
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "sdd_new", arguments: { slug: "orders", surfaces: "api" } } },
      { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "sdd_task", arguments: { action: "add", tag: "API", title: "Create order" } } },
      { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "sdd_status", arguments: {} } },
      { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "sdd_tree", arguments: { budget: true, tasks: true } } },
      { jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "sdd_explain", arguments: { target: "MCP-001" } } },
      { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "sdd_budget", arguments: { action: "show" } } },
      { jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "sdd_lifecycle", arguments: { action: "approve" } } },
      { jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "sdd_search", arguments: { query: "orders" } } },
      { jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "sdd_doctor", arguments: {} } },
      { jsonrpc: "2.0", id: 13, method: "tools/call", params: { name: "sdd_plugins", arguments: { action: "list" } } },
      { jsonrpc: "2.0", id: 14, method: "tools/call", params: { name: "sdd_workflows", arguments: { action: "list" } } },
      { jsonrpc: "2.0", id: 21, method: "tools/call", params: { name: "sdd_workflows", arguments: { action: "run", name: "multi-angle-review", spec: "MCP-001", dry_run: true } } },
      { jsonrpc: "2.0", id: 15, method: "resources/list" },
      { jsonrpc: "2.0", id: 16, method: "resources/read", params: { uri: "sdd://config" } },
      { jsonrpc: "2.0", id: 17, method: "resources/read", params: { uri: "sdd://budget" } },
      { jsonrpc: "2.0", id: 18, method: "resources/read", params: { uri: "sdd://spec/MCP-001/spec.md" } },
      { jsonrpc: "2.0", id: 19, method: "unknown/method" },
      { jsonrpc: "2.0", id: 20, method: "resources/read", params: { uri: "sdd://../../etc/passwd" } },
    ];

    const stdout = execFileSync("node", [serverPath], {
      cwd: dir,
      input: `${requests.map((r) => JSON.stringify(r)).join("\n")}\n`,
      encoding: "utf8",
    });

    const responses = new Map(
      stdout
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
        .map((msg) => [msg.id, msg]),
    );

    expectEqual(responses.get(1).result.serverInfo.name, "sdd-kit", "MCP initialize serverInfo.name");
    expectEqual(responses.get(2).result, {}, "MCP ping");
    expectEqual(responses.get(3).result.tools.length, 16, "MCP exposes 16 tools");
    for (const id of [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 21]) {
      expectEqual(Boolean(responses.get(id).result.isError), false, `MCP tool call id=${id} succeeds`);
    }
    const wfRun = JSON.parse(responses.get(21).result.content[0].text);
    expectEqual(wfRun.dryRun, true, "MCP sdd_workflows run dry_run=true");
    expectTrue(wfRun.steps.every((s) => s.status === "planned" || s.status === "pending"), "MCP sdd_workflows run returns planned steps");
    expectMatch(responses.get(6).result.content[0].text, /MCP-001/, "sdd_status returns MCP-001");
    expectEqual(JSON.parse(responses.get(12).result.content[0].text).ok, true, "sdd_doctor reports ok=true");
    expectTrue(
      responses.get(15).result.resources.some((r) => r.uri === "sdd://spec/MCP-001/spec.md"),
      "resources/list includes spec.md resource",
    );
    expectMatch(responses.get(16).result.contents[0].text, /"idPrefix": "MCP"/, "resources/read sdd://config");
    expectMatch(responses.get(17).result.contents[0].text, /"schemaVersion": 2/, "resources/read sdd://budget");
    expectMatch(responses.get(18).result.contents[0].text, /MCP-001/, "resources/read spec.md");
    expectEqual(responses.get(19).error.code, -32601, "Unknown MCP method returns -32601");
    expectEqual(responses.get(20).error.code, -32602, "Disallowed resource URI returns -32602");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function findFilesByExt(rootDir, ext) {
  const found = [];
  if (!existsSync(rootDir)) return found;
  for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
    const full = join(rootDir, entry.name);
    if (entry.isDirectory()) {
      found.push(...findFilesByExt(full, ext));
    } else if (entry.name.endsWith(ext)) {
      found.push(full);
    }
  }
  return found;
}

function testPortableWorkflows() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-workflows-"));
  try {
    // Ensure zero IDE-specific Python workflow scripts remain under .sdd/core/workflows
    expectEqual(
      findFilesByExt(join(CORE_ROOT, "workflows"), ".py"),
      [],
      "No .py files should exist under .sdd/core/workflows/",
    );

    runCli("init.mjs", ["--dir", dir, "--prefix", "WF", "--no-foundations"]);
    const coreRoot = join(dir, ".sdd", "core");
    expectEqual(
      findFilesByExt(join(coreRoot, "workflows"), ".py"),
      [],
      "No .py files copied to vendored .sdd/core/workflows/",
    );

    const listJson = JSON.parse(runCli("sdd.mjs", ["workflow", "list", "--json", "--dir", dir], dir, coreRoot));
    const names = listJson.workflows.map((w) => w.name);
    for (const expected of ["discover-enrich", "multi-angle-review", "spec-verify-pipeline"]) {
      expectTrue(names.includes(expected), `Core workflow listed: ${expected}`);
    }
    for (const wf of listJson.workflows) {
      expectEqual(wf.valid, true, `Workflow valid: ${wf.name}`);
      expectEqual(wf.runbookExists, true, `Workflow WORKFLOW.md exists: ${wf.name}`);
    }

    const showJson = JSON.parse(
      runCli("sdd.mjs", ["workflow", "show", "multi-angle-review", "--json", "--dir", dir], dir, coreRoot),
    );
    expectEqual(showJson.name, "multi-angle-review", "workflow show returns multi-angle-review");
    expectTrue(Array.isArray(showJson.steps) && showJson.steps.length === 6, "multi-angle-review declares 6 steps");
    expectMatch(showJson.relativeRunbookPath, /WORKFLOW\.md$/, "workflow show exposes WORKFLOW.md path");

    // Create a spec and test portable workflow dry-run & execution
    runCli("sdd.mjs", ["new", "WF-001", "portable-demo", "--dir", dir], dir, coreRoot);

    const dryRun = JSON.parse(
      runCli(
        "sdd.mjs",
        ["workflow", "run", "spec-verify-pipeline", "--spec", "WF-001", "--dry-run", "--json", "--dir", dir],
        dir,
        coreRoot,
      ),
    );
    expectEqual(dryRun.dryRun, true, "spec-verify-pipeline dryRun=true");
    expectEqual(dryRun.ok, true, "spec-verify-pipeline dry-run ok=true");
    const auditCmdStep = dryRun.steps.find((s) => s.id === "static-audit");
    expectMatch(auditCmdStep.command, /--spec WF-001/, "command template interpolates --spec WF-001");
    const qaStep = dryRun.steps.find((s) => s.id === "qa-verification");
    expectEqual(qaStep.role, "sdd-qa", "qa-verification role is sdd-qa");
    expectEqual(qaStep.tier, "fast", "qa-verification resolves routing.VERIFY tier");
    const revStep = dryRun.steps.find((s) => s.id === "reviewer-gate");
    expectEqual(revStep.role, "sdd-reviewer", "reviewer-gate role is sdd-reviewer");
    expectEqual(revStep.tier, "pro", "reviewer-gate resolves routing.REVIEW tier");

    const liveRun = JSON.parse(
      runCli(
        "sdd.mjs",
        ["workflow", "run", "multi-angle-review", "--spec", "WF-001", "--json", "--dir", dir],
        dir,
        coreRoot,
      ),
    );
    expectEqual(liveRun.ok, true, "multi-angle-review command steps succeed");
    for (const cmdId of ["gather-status", "gather-explain"]) {
      const step = liveRun.steps.find((s) => s.id === cmdId);
      expectEqual(step.status, "passed", `${cmdId} passed`);
      expectEqual(step.exitCode, 0, `${cmdId} exitCode=0`);
    }
    const reviewAgents = liveRun.steps.filter((s) => s.kind === "agent");
    expectEqual(reviewAgents.length, 3, "multi-angle-review emits 3 agent steps");
    for (const ag of reviewAgents) {
      expectEqual(ag.status, "awaiting_agent", `${ag.id} status=awaiting_agent`);
      expectEqual(ag.parallelGroup, "reviews", `${ag.id} parallelGroup=reviews`);
    }

    // Custom project workflow discovery and dry-run
    const customDir = join(dir, ".sdd", "project", "workflows", "custom-check");
    mkdirSync(customDir, { recursive: true });
    writeFileSync(
      join(customDir, "workflow.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          name: "custom-check",
          description: "Project workflow",
          mode: "sequential",
          runbook: "WORKFLOW.md",
          steps: [
            {
              id: "status-check",
              name: "Check status",
              kind: "command",
              command: "node .sdd/core/scripts/sdd.mjs status {{specFlag}}",
            },
          ],
        },
        null,
        2,
      ),
    );
    writeFileSync(join(customDir, "WORKFLOW.md"), "# Custom Check\n");
    const listWithCustom = JSON.parse(runCli("sdd.mjs", ["workflow", "list", "--json", "--dir", dir], dir, coreRoot));
    expectTrue(
      listWithCustom.workflows.some((w) => w.name === "custom-check" && w.source === "project" && w.valid),
      "Custom project workflow discovered and valid",
    );
    const customDryRun = JSON.parse(
      runCli("sdd.mjs", ["workflow", "run", "custom-check", "--spec", "WF-001", "--dry-run", "--json", "--dir", dir], dir, coreRoot),
    );
    expectEqual(customDryRun.ok, true, "Custom workflow dry-run ok=true");
    expectEqual(customDryRun.steps[0].status, "planned", "Custom workflow step planned");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testPluginSystem() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-plugins-"));
  try {
    // 1. Validate bundled secret-guard.mjs denies dynamically constructed secrets
    const secretGuardPath = join(CORE_ROOT, "plugins", "sdd-security", "hooks", "secret-guard.mjs");
    const runSecretGuard = (args) =>
      JSON.parse(
        execFileSync("node", [secretGuardPath], {
          cwd: join(CORE_ROOT, "plugins", "sdd-security"),
          input: JSON.stringify({ toolCall: { name: "write_file", args } }),
          encoding: "utf8",
        }).trim(),
      );

    expectEqual(
      runSecretGuard({ Path: "src/app.ts", Content: "export const ok = true;\n" }).decision,
      "allow",
      "secret-guard allows safe write",
    );
    const fakePem = ["-----BEGIN ", "RSA PRIVATE", " KEY-----"].join("");
    expectEqual(
      runSecretGuard({ Path: "src/key.ts", Content: fakePem }).decision,
      "deny",
      "secret-guard blocks PEM private key header",
    );
    const fakeStripe = ["sk_", "live_", "000000000000000000"].join("");
    expectEqual(
      runSecretGuard({ Path: "src/billing.ts", Content: `const k = "${fakeStripe}";` }).decision,
      "deny",
      "secret-guard blocks Stripe-like live key",
    );
    expectEqual(
      runSecretGuard({ Path: ".env.example", Content: `KEY=${fakeStripe}` }).decision,
      "allow",
      "secret-guard allows .env.example",
    );

    // 2. Seed an unrelated user entry in .agent/plugins.json before init
    mkdirSync(join(dir, ".agent"), { recursive: true });
    mkdirSync(join(dir, "tools", "custom-plugin"), { recursive: true });
    writeFileSync(
      join(dir, ".agent", "plugins.json"),
      JSON.stringify({ entries: [{ path: "tools/custom-plugin" }] }, null, 2),
    );

    // 3. init with --plugins sdd-security
    runCli("init.mjs", ["--dir", dir, "--prefix", "PLG", "--plugins", "sdd-security"]);
    const coreRoot = join(dir, ".sdd", "core");
    expectEqual(existsSync(join(dir, ".sdd", "project", "plugins")), true, "init creates .sdd/project/plugins");

    const pluginsAfterInit = JSON.parse(readFileSync(join(dir, ".agent", "plugins.json"), "utf8"));
    expectEqual(pluginsAfterInit.entries[0], { path: ".sdd", include_only: ["core"] }, "entries[0] is core");
    expectTrue(
      pluginsAfterInit.entries.some(
        (e) => e.path === ".sdd/core/plugins" && e.include_only.includes("sdd-security"),
      ),
      "sdd-security registered in .agent/plugins.json",
    );
    expectTrue(
      pluginsAfterInit.entries.some((e) => e.path === "tools/custom-plugin"),
      "Unrelated custom plugins.json entry preserved",
    );

    // 4. list / enable / disable
    const listBefore = JSON.parse(runCli("sdd.mjs", ["plugin", "list", "--json", "--dir", dir], dir, coreRoot));
    const secBefore = listBefore.plugins.find((p) => p.dirName === "sdd-security");
    const docBefore = listBefore.plugins.find((p) => p.dirName === "sdd-docs");
    expectEqual(secBefore.enabled, true, "sdd-security enabled via init --plugins");
    expectEqual(docBefore.enabled, false, "sdd-docs disabled by default");

    runCli("sdd.mjs", ["plugin", "enable", "sdd-docs", "--dir", dir], dir, coreRoot);
    runCli("sdd.mjs", ["plugin", "disable", "sdd-security", "--dir", dir], dir, coreRoot);

    const pluginsAfterToggle = JSON.parse(readFileSync(join(dir, ".agent", "plugins.json"), "utf8"));
    const coreEntry = pluginsAfterToggle.entries.find((e) => e.path === ".sdd/core/plugins");
    expectEqual(coreEntry.include_only, ["sdd-docs"], "Core plugins entry reflects enable/disable");

    // 5. create project plugin with all capabilities
    runCli(
      "sdd.mjs",
      ["plugin", "create", "team-pack", "--with-hooks", "--with-mcp", "--with-skill", "--with-agent", "--dir", dir],
      dir,
      coreRoot,
    );
    const teamDir = join(dir, ".sdd", "project", "plugins", "team-pack");
    for (const rel of [
      "plugin.json",
      "rules/AGENTS.md",
      "hooks.json",
      "hooks/check.mjs",
      "mcp_config.json",
      "mcp/server.mjs",
      "skills/team-pack/SKILL.md",
      "agents/team-pack-specialist.md",
    ]) {
      expectEqual(existsSync(join(teamDir, rel)), true, `team-pack scaffolded ${rel}`);
    }

    // 6. upgrade-core preserves project plugin and keeps .agent/plugins.json synced
    runCli("init.mjs", ["--dir", dir, "--upgrade-core"]);
    expectEqual(existsSync(join(teamDir, "plugin.json")), true, "upgrade-core preserves project plugin");
    expectEqual(existsSync(join(coreRoot, "mcp", "server.mjs")), true, "upgrade-core refreshes mcp/server.mjs");
    expectEqual(existsSync(join(coreRoot, "hooks", "session-start.mjs")), true, "upgrade-core refreshes hooks/");
    expectEqual(existsSync(join(coreRoot, "workflows", "discover-enrich", "workflow.json")), true, "upgrade-core refreshes workflows/workflow.json");
    expectEqual(existsSync(join(coreRoot, "workflows", "discover-enrich", "WORKFLOW.md")), true, "upgrade-core refreshes workflows/WORKFLOW.md");
    expectEqual(existsSync(join(coreRoot, "workflows", "discover-enrich", "discover_enrich.py")), false, "upgrade-core removes stale Python workflow script");
    expectEqual(existsSync(join(coreRoot, "plugins", "sdd-security", "plugin.json")), true, "upgrade-core refreshes core plugins/");

    const pluginsAfterUpgrade = JSON.parse(readFileSync(join(dir, ".agent", "plugins.json"), "utf8"));
    expectEqual(pluginsAfterUpgrade.entries[0], { path: ".sdd", include_only: ["core"] }, "entries[0] stays core after upgrade-core");
    expectTrue(
      pluginsAfterUpgrade.entries.some((e) => e.path === ".sdd/project/plugins" && e.include_only.includes("team-pack")),
      "team-pack preserved in plugins.json after upgrade-core",
    );
    expectTrue(
      pluginsAfterUpgrade.entries.some((e) => e.path === ".sdd/core/plugins" && e.include_only.includes("sdd-docs")),
      "sdd-docs preserved in plugins.json after upgrade-core",
    );
    expectTrue(
      pluginsAfterUpgrade.entries.some((e) => e.path === "tools/custom-plugin"),
      "unrelated entry preserved after upgrade-core",
    );

    // 7. sdd doctor --json passes all checks (including new ones)
    const doctorJson = JSON.parse(runCli("sdd.mjs", ["doctor", "--json", "--dir", dir], dir, coreRoot));
    expectEqual(doctorJson.ok, true, "sdd doctor reports ok=true with plugins/hooks/mcp/workflows");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testV3GlobAndShellGuard() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-v3-glob-"));
  try {
    runCli("init.mjs", ["--dir", dir, "--prefix", "GLB", "--mode", "strict", "--no-foundations"]);
    const coreRoot = join(dir, ".sdd", "core");
    const cfgPath = join(dir, ".sdd", "project", "config.json");
    const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
    cfg.guard.protectedPaths = ["src/**", "!src/**/*.test.ts"];
    cfg.guard.guardShellCommands = true;
    writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

    runCli("sdd.mjs", ["new", "GLB-001", "glob-test", "--dir", dir], dir, coreRoot);
    runCli("sdd.mjs", ["focus", "GLB-001", "--conversation", "conv-glob", "--dir", dir], dir, coreRoot);

    const denySrc = runHook(
      "phase-guard.mjs",
      {
        cwd: dir,
        conversationId: "conv-glob",
        hookEventName: "PreToolUse",
        toolCall: { name: "write_file", args: { Path: "src/app/index.ts" } },
      },
      coreRoot,
    );
    expectEqual(denySrc.decision, "deny", "Glob src/** blocks src/app/index.ts");

    const allowTest = runHook(
      "phase-guard.mjs",
      {
        cwd: dir,
        conversationId: "conv-glob",
        hookEventName: "PreToolUse",
        toolCall: { name: "write_file", args: { Path: "src/app/index.test.ts" } },
      },
      coreRoot,
    );
    expectEqual(allowTest.decision, "allow", "Negation !src/**/*.test.ts allows test file");

    const denyShell = runHook(
      "phase-guard.mjs",
      {
        cwd: dir,
        conversationId: "conv-glob",
        hookEventName: "PreToolUse",
        toolCall: { name: "run_command", args: { CommandLine: "echo bad > src/app/hack.ts" } },
      },
      coreRoot,
    );
    expectEqual(denyShell.decision, "deny", "Shell command guard blocks redirect into protected path");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testV3MultiFormatResultsAndScanners() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-v3-scan-"));
  try {
    // FastAPI app/ directory MUST NOT be short-circuited as Next.js!
    mkdirSync(join(dir, "app"), { recursive: true });
    writeFileSync(join(dir, "pyproject.toml"), "[project]\nname = 'demo'\n");
    writeFileSync(join(dir, "uv.lock"), "");
    writeFileSync(
      join(dir, "app", "main.py"),
      `from fastapi import FastAPI\napp = FastAPI()\n@app.get("/v1/items")\ndef items(): return []\n`,
    );
    writeFileSync(join(dir, "schema.graphql"), `type Query {\n  viewer: String\n}\n`);
    writeFileSync(join(dir, "api.proto"), `service Billing {\n  rpc Charge(Req) returns (Res);\n}\n`);

    runCli("init.mjs", ["--dir", dir, "--prefix", "PYA", "--no-foundations"]);
    const coreRoot = join(dir, ".sdd", "core");
    const cfg = JSON.parse(readFileSync(join(dir, ".sdd", "project", "config.json"), "utf8"));
    expectEqual(cfg.conventions.verifyCommands, ["uv run pytest"], "uv toolchain detected for Python");

    const cov = JSON.parse(runCli("sdd.mjs", ["coverage", "--json", "--dir", dir], dir, coreRoot));
    const routes = cov.routes.map((r) => r.route);
    expectTrue(routes.includes("/v1/items"), "Python FastAPI app/ route discovered");
    expectTrue(routes.includes("/graphql/Query.viewer"), "GraphQL Query field discovered");
    expectTrue(routes.includes("/rpc/Billing/Charge"), "gRPC RPC method discovered");

    // Multi-adapter universal test result parsers: JUnit XML + CTRF + TAP + go test -json
    cfg.bdd.resultsFiles = [
      ".sdd/.cache/junit.xml",
      ".sdd/.cache/ctrf.json",
      ".sdd/.cache/out.tap",
      ".sdd/.cache/go-test.jsonl",
    ];
    writeFileSync(join(dir, ".sdd", "project", "config.json"), JSON.stringify(cfg, null, 2));
    runCli("sdd.mjs", ["new", "PYA-001", "items", "--dir", dir], dir, coreRoot);

    mkdirSync(join(dir, ".sdd", ".cache"), { recursive: true });
    writeFileSync(
      join(dir, ".sdd", ".cache", "junit.xml"),
      `<testsuite><testcase classname="PYA-001" name="list items"/></testsuite>`,
    );
    writeFileSync(
      join(dir, ".sdd", ".cache", "ctrf.json"),
      JSON.stringify({ results: { tests: [{ name: "PYA-001 create item", status: "passed" }] } }),
    );
    writeFileSync(
      join(dir, ".sdd", ".cache", "out.tap"),
      `TAP version 14\n1..1\nnot ok 1 - PYA-001 delete item\n`,
    );
    writeFileSync(
      join(dir, ".sdd", ".cache", "go-test.jsonl"),
      `${JSON.stringify({ Action: "pass", Package: "pkg/items", Test: "TestPYA-001Sync" })}\n`,
    );

    const statusOut = runCli("sdd.mjs", ["status", "--spec", "PYA-001", "--dir", dir], dir, coreRoot);
    expectMatch(statusOut, /3 passed, 1 failed/, "Aggregates JUnit+CTRF+TAP+go-test-json results");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testV3ProfilesArchiveWorkflowsAndEcosystem() {
  const dir = mkdtempSync(join(tmpdir(), "sdd-v3-eco-"));
  try {
    mkdirSync(join(dir, "apps", "web"), { recursive: true });
    mkdirSync(join(dir, "apps", "api"), { recursive: true });
    writeFileSync(join(dir, "apps", "web", "tsconfig.json"), "{}");
    writeFileSync(join(dir, "apps", "api", "go.mod"), "module api\n");
    writeFileSync(join(dir, "yarn.lock"), "");

    runCli("init.mjs", ["--dir", dir, "--prefix", "MON", "--profile", "strict", "--ide", "claude-code,cursor,codex,copilot", "--ci", "gitlab", "--no-foundations"]);
    const coreRoot = join(dir, ".sdd", "core");

    // Monorepo language detection + IDE sync + CI gen
    const cfg = JSON.parse(readFileSync(join(dir, ".sdd", "project", "config.json"), "utf8"));
    expectTrue(cfg.languages.includes("ts") && cfg.languages.includes("go"), "Monorepo detects ts and go");
    expectEqual(existsSync(join(dir, "CLAUDE.md")), true, "claude-code CLAUDE.md synced");
    expectEqual(existsSync(join(dir, ".mcp.json")), true, ".mcp.json synced");
    expectEqual(existsSync(join(dir, ".cursor", "rules", "sdd-kit.mdc")), true, "cursor rule synced");
    expectEqual(existsSync(join(dir, "AGENTS.md")), true, "codex AGENTS.md synced");
    expectEqual(existsSync(join(dir, ".github", "copilot-instructions.md")), true, "copilot instructions synced");
    expectEqual(existsSync(join(dir, ".gitlab-ci.yml")), true, "gitlab CI generated");

    // Custom surface + template override
    mkdirSync(join(dir, ".sdd", "project", "templates"), { recursive: true });
    writeFileSync(join(dir, ".sdd", "project", "templates", "spec.md"), "# Custom Spec <ID>: <Feature Title>\n");
    runCli("sdd.mjs", ["new", "MON-001", "mobile-sync", "--type", "feature", "--domain", "mobile", "--surfaces", "mobile,data,infra", "--dir", dir], dir, coreRoot);
    const specDir = join(dir, ".sdd", "project", "specs", "MON-001-mobile-sync");
    expectMatch(readFileSync(join(specDir, "spec.md"), "utf8"), /# Custom Spec MON-001/, "Project template override used");
    expectEqual(existsSync(join(specDir, "scenarios", "mobile.feature")), true, "Built-in mobile.feature created");
    expectEqual(existsSync(join(specDir, "scenarios", "data.feature")), true, "Built-in data.feature created");
    expectEqual(existsSync(join(specDir, "scenarios", "infra.feature")), true, "Built-in infra.feature created");

    // Strict transition guard blocks jump SPEC -> BUILD
    let jumpBlocked = false;
    try {
      runCli("sdd.mjs", ["phase", "BUILD", "--spec", "MON-001", "--dir", dir], dir, coreRoot);
    } catch {
      jumpBlocked = true;
    }
    expectEqual(jumpBlocked, true, "Strict profile blocks phase jump SPEC -> BUILD");

    // Tree filter + archive/unarchive
    const filtered = JSON.parse(runCli("sdd.mjs", ["tree", "--domain", "mobile", "--json", "--dir", dir], dir, coreRoot));
    expectEqual(filtered.specs.length, 1, "tree --domain filters matching spec");
    runCli("sdd.mjs", ["archive", "MON-001", "--dir", dir], dir, coreRoot);
    expectEqual(existsSync(join(dir, ".sdd", "project", "archive", "MON-001-mobile-sync", "state.json")), true, "Spec moved to archive/");
    runCli("sdd.mjs", ["archive", "MON-001", "--unarchive", "--dir", dir], dir, coreRoot);
    expectEqual(existsSync(join(dir, ".sdd", "project", "specs", "MON-001-mobile-sync", "state.json")), true, "Spec restored from archive/");

    // Budget record + period spend + circuit breaker + Claude Code transcript format
    const budgetPath = join(dir, ".sdd", "project", "budget.json");
    const bCfg = JSON.parse(readFileSync(budgetPath, "utf8"));
    bCfg.periods = { dailyUsd: 0.01, enforce: true };
    bCfg.limits = { maxInvocationsPerSpec: 2, enforce: true };
    writeFileSync(budgetPath, JSON.stringify(bCfg, null, 2));

    runCli(
      "sdd.mjs",
      ["budget", "record", "--spec", "MON-001", "--model", "claude-sonnet", "--input", "10000", "--output", "1000", "--cache-write", "2000", "--dir", dir],
      dir,
      coreRoot,
    );
    const rep = JSON.parse(readFileSync(join(specDir, "expense-report.json"), "utf8"));
    expectTrue(rep.totals.costUsd > 0.01, "budget record calculates cost including cache_write");

    runCli("sdd.mjs", ["focus", "MON-001", "--conversation", "conv-period", "--dir", dir], dir, coreRoot);
    const periodGate = runHook(
      "budget-gate.mjs",
      { cwd: dir, conversationId: "conv-period", hookEventName: "PreInvocation" },
      coreRoot,
    );
    expectEqual(periodGate.terminationBehavior, "terminate", "Daily period budget terminates when enforced");

    // Stateful workflow create + run + resume + --input + when condition
    runCli("sdd.mjs", ["workflow", "create", "release-check", "--mode", "sequential", "--dir", dir], dir, coreRoot);
    const runOut = JSON.parse(
      runCli("sdd.mjs", ["workflow", "run", "release-check", "--spec", "MON-001", "--json", "--dir", dir], dir, coreRoot),
    );
    expectTrue(Boolean(runOut.runId), "Stateful workflow run persists runId");
    const resumed = JSON.parse(
      runCli("sdd.mjs", ["workflow", "resume", runOut.runId, "--step", "final-gate", "--verdict", "PASS", "--json", "--dir", dir], dir, coreRoot),
    );
    expectEqual(resumed.steps.find((s) => s.id === "final-gate").status, "completed", "workflow resume marks step completed");

    // MCP prompts + new tools + .feature resource
    const mcpLines = [
      { jsonrpc: "2.0", id: 1, method: "prompts/list", params: {} },
      { jsonrpc: "2.0", id: 2, method: "prompts/get", params: { name: "sdd-review-spec", arguments: { spec: "MON-001" } } },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "sdd_focus", arguments: { mode: "adhoc" } } },
      { jsonrpc: "2.0", id: 4, method: "resources/list", params: {} },
    ];
    const mcpOut = execFileSync(process.execPath, [join(coreRoot, "mcp", "server.mjs")], {
      cwd: dir,
      input: `${mcpLines.map((l) => JSON.stringify(l)).join("\n")}\n`,
      encoding: "utf8",
    });
    const mcpRes = new Map(mcpOut.trim().split("\n").map((l) => JSON.parse(l)).map((m) => [m.id, m]));
    expectEqual(mcpRes.get(1).result.prompts.length, 3, "MCP exposes 3 prompts");
    expectMatch(mcpRes.get(2).result.messages[0].content.text, /MON-001/, "MCP prompts/get interpolates spec");
    expectEqual(Boolean(mcpRes.get(3).result.isError), false, "MCP sdd_focus succeeds");
    expectTrue(
      mcpRes.get(4).result.resources.some((r) => r.uri === "sdd://spec/MON-001/scenarios/mobile.feature"),
      "MCP resources/list exposes .feature files",
    );

    const doctor = JSON.parse(runCli("sdd.mjs", ["doctor", "--json", "--dir", dir], dir, coreRoot));
    expectEqual(doctor.ok, true, "sdd doctor ok=true with schemas and v3 config");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function testV3FullCoverageAudit() {
  // 1. budget record exact pricing.json lookup + cacheWritePer1M + EUR formatting + Cache Write Tokens row
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-audit-budget-"));
    try {
      runCli("init.mjs", ["--dir", dir, "--prefix", "AUD", "--no-foundations"]);
      const coreRoot = join(dir, ".sdd", "core");
      const budgetPath = join(dir, ".sdd", "project", "budget.json");
      const bCfg = JSON.parse(readFileSync(budgetPath, "utf8"));
      bCfg.currency = "EUR";
      writeFileSync(budgetPath, JSON.stringify(bCfg, null, 2));
      runCli("sdd.mjs", ["new", "AUD-001", "pricing", "--dir", dir], dir, coreRoot);
      const specDir = join(dir, ".sdd", "project", "specs", "AUD-001-pricing");
      const recOut = JSON.parse(
        runCli(
          "sdd.mjs",
          [
            "budget", "record", "--spec", "AUD-001", "--model", "claude-sonnet",
            "--input", "100000", "--cache-write", "100000", "--output", "10000",
            "--json", "--dir", dir,
          ],
          dir,
          coreRoot,
        ),
      );
      // 0.1*3.0 + 0.1*3.75 + 0.01*15.0 = 0.30 + 0.375 + 0.15 = 0.825
      expectEqual(recOut.costUsd, 0.825, "budget record uses exact pricing.json rates (claude-sonnet + cache_write)");
      const repMd = readFileSync(join(specDir, "expense-report.md"), "utf8");
      expectMatch(repMd, /Cache Write Tokens/, "expense-report.md shows Cache Write Tokens");
      expectMatch(repMd, /€0\.8250/, "expense-report.md formats EUR currency symbol");
      const repJson = JSON.parse(readFileSync(join(specDir, "expense-report.json"), "utf8"));
      expectEqual(repJson.byModel[0].pricingSource, "pricing.json", "budget record resolves pricingSource=pricing.json");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 2. Cross-agent transcript adapters: Claude Code, Codex/OpenAI, OTel gen_ai.*, local $0 ollama
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-audit-telemetry-"));
    try {
      runCli("init.mjs", ["--dir", dir, "--prefix", "TEL", "--no-foundations"]);
      const coreRoot = join(dir, ".sdd", "core");
      runCli("sdd.mjs", ["new", "TEL-001", "agents", "--dir", dir], dir, coreRoot);
      const specDir = join(dir, ".sdd", "project", "specs", "TEL-001-agents");
      const transcriptPath = join(dir, "mixed.jsonl");
      const lines = [
        // Claude Code: 100k input ($0.30) + 100k cache_creation ($0.375) + 10k output ($0.15) = 0.825
        { message: { model: "claude-sonnet", usage: { input_tokens: 100_000, cache_creation_input_tokens: 100_000, cache_read_input_tokens: 0, output_tokens: 10_000 } } },
        // Codex/OpenAI: 200k prompt (100k cached -> 100k uncached $0.25 + 100k cached $0.025) + 10k completion ($0.15) + 10k reasoning ($0.15) = 0.575
        { model: "gpt-5", usage: { prompt_tokens: 200_000, completion_tokens: 10_000, prompt_tokens_details: { cached_tokens: 100_000 }, completion_tokens_details: { reasoning_tokens: 10_000 } } },
        // OTel gen_ai.*: 100k input ($0.03) + 10k output ($0.025) = 0.055
        { attributes: { "gen_ai.request.model": "gemini-2.5-flash", "gen_ai.usage.input_tokens": 100_000, "gen_ai.usage.output_tokens": 10_000 } },
        // Local ollama: $0
        { model: "ollama", input_tokens: 500_000, cache_read_tokens: 0, output_tokens: 100_000 },
      ];
      writeFileSync(transcriptPath, `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
      runCli("expense-tracker.mjs", ["--transcript", transcriptPath, "--spec", specDir, "--workspace", dir], dir, coreRoot);
      const rep = JSON.parse(readFileSync(join(specDir, "expense-report.json"), "utf8"));
      expectEqual(rep.totals.modelInvocations, 4, "All 4 cross-agent transcript entries counted");
      expectEqual(rep.totals.costUsd, 1.455, "Exact sum across Claude+Codex+OTel+ollama = 1.455");
      expectEqual(rep.totals.cacheWriteTokens, 100_000, "Tracks cacheWriteTokens from Claude Code");
      expectEqual(rep.totals.reasoningTokens, 10_000, "Tracks reasoningTokens from Codex");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 3. Budget gate enforcement: taskHardCapUsd, phaseCaps+enforcePhaseCaps, maxInvocationsPerSpec, downgradeOnSoftWarn
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-audit-gates-"));
    try {
      runCli("init.mjs", ["--dir", dir, "--prefix", "GAT", "--no-foundations"]);
      const coreRoot = join(dir, ".sdd", "core");
      const cfgPath = join(dir, ".sdd", "project", "config.json");
      const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
      cfg.routing.downgradeOnSoftWarn = true;
      writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

      runCli("sdd.mjs", ["new", "GAT-001", "caps", "--budget", "1.00", "--dir", dir], dir, coreRoot);
      runCli("sdd.mjs", ["task", "add", "--tag", "API", "Do work", "--spec", "GAT-001", "--dir", dir], dir, coreRoot);
      runCli("sdd.mjs", ["task", "start", "T1", "--spec", "GAT-001", "--conversation", "conv-gat", "--dir", dir], dir, coreRoot);
      runCli("sdd.mjs", ["budget", "record", "--spec", "GAT-001", "--model", "gemini-2.5-pro", "--cost", "0.80", "--task", "T1", "--phase", "SPEC", "--dir", dir], dir, coreRoot);

      // 3a. Soft warn with downgradeOnSoftWarn hint
      const warn = runHook("budget-gate.mjs", { cwd: dir, conversationId: "conv-gat", hookEventName: "PreInvocation" }, coreRoot);
      expectEqual(warn.terminationBehavior, "", "Soft warn does not terminate");
      expectMatch(warn.injectSteps[0].systemMessage.systemMessage, /Auto-downgrade advised/, "downgradeOnSoftWarn injects hint");

      // 3b. taskHardCapUsd hard stop
      const budgetPath = join(dir, ".sdd", "project", "budget.json");
      const bCfg = JSON.parse(readFileSync(budgetPath, "utf8"));
      bCfg.defaults.taskHardCapUsd = 0.5;
      writeFileSync(budgetPath, JSON.stringify(bCfg, null, 2));
      const taskStop = runHook("budget-gate.mjs", { cwd: dir, conversationId: "conv-gat", hookEventName: "PreInvocation" }, coreRoot);
      expectEqual(taskStop.terminationBehavior, "terminate", "taskHardCapUsd terminates active task");

      // 3c. phaseCaps + enforcePhaseCaps hard stop
      bCfg.defaults.taskHardCapUsd = null;
      bCfg.defaults.phaseCaps = { SPEC: 0.5 };
      bCfg.defaults.enforcePhaseCaps = true;
      writeFileSync(budgetPath, JSON.stringify(bCfg, null, 2));
      const phaseStop = runHook("budget-gate.mjs", { cwd: dir, conversationId: "conv-gat", hookEventName: "PreInvocation" }, coreRoot);
      expectEqual(phaseStop.terminationBehavior, "terminate", "phaseCaps + enforcePhaseCaps terminates");

      // 3d. maxInvocationsPerSpec circuit breaker even with $0 spend cap
      bCfg.defaults.enforcePhaseCaps = false;
      bCfg.defaults.phaseCaps = {};
      bCfg.limits = { maxInvocationsPerSpec: 1, enforce: true };
      writeFileSync(budgetPath, JSON.stringify(bCfg, null, 2));
      const limitStop = runHook("budget-gate.mjs", { cwd: dir, conversationId: "conv-gat", hookEventName: "PreInvocation" }, coreRoot);
      expectEqual(limitStop.terminationBehavior, "terminate", "maxInvocationsPerSpec circuit breaker terminates");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 4. Multi-framework & custom scanners (Spring, ASP.NET, Axum, Rails, Laravel, CLI, customScanners)
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-audit-scanners-"));
    try {
      mkdirSync(join(dir, "src"), { recursive: true });
      mkdirSync(join(dir, "config"), { recursive: true });
      mkdirSync(join(dir, "routes"), { recursive: true });
      writeFileSync(join(dir, "src", "OrderController.java"), `@GetMapping("/api/orders")\nclass OrderController {}\n`);
      writeFileSync(join(dir, "src", "HealthController.cs"), `[HttpGet("health")]\nclass HealthController {}\n`);
      writeFileSync(join(dir, "src", "main.rs"), `Router::new().route("/metrics", get(h));\n`);
      writeFileSync(join(dir, "config", "routes.rb"), `  get "/posts"\n`);
      writeFileSync(join(dir, "routes", "api.php"), `Route::post("/hooks", fn() => null);\n`);
      writeFileSync(join(dir, "src", "cli.ts"), `program.command("deploy");\n`);
      writeFileSync(join(dir, "src", "events.ts"), `registerEvent("user.created");\n`);

      runCli("init.mjs", ["--dir", dir, "--prefix", "SCN", "--no-foundations"]);
      const coreRoot = join(dir, ".sdd", "core");
      const cfgPath = join(dir, ".sdd", "project", "config.json");
      const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
      cfg.languages = [];
      cfg.discovery = {
        scanners: ["jvm-dotnet", "rust-web", "ruby-php", "cli"],
        customScanners: [
          {
            name: "events",
            kind: "event",
            roots: ["src"],
            extensions: [".ts"],
            pattern: 'registerEvent\\("([^"]+)"\\)',
            routePrefix: "/events/",
          },
        ],
      };
      writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

      const cov = JSON.parse(runCli("sdd.mjs", ["coverage", "--json", "--dir", dir], dir, coreRoot));
      const routes = cov.routes.map((r) => r.route);
      for (const expected of ["/api/orders", "/health", "/metrics", "/posts", "/hooks", "/cli/deploy", "/events/user.created"]) {
        expectTrue(routes.includes(expected), `Scanner discovered ${expected}`);
      }
      expectEqual(cov.byKind.cli.total, 1, "byKind tracks cli surface");
      expectEqual(cov.byKind.event.total, 1, "byKind tracks custom event surface");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 5. Lite profile, bugfix type, custom language, and monorepo workspaces guard + verify
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-audit-ws-"));
    try {
      runCli("init.mjs", ["--dir", dir, "--profile", "lite", "--lang", "zig", "--allow-custom-lang", "--prefix", "ZIG"]);
      const coreRoot = join(dir, ".sdd", "core");
      const cfgPath = join(dir, ".sdd", "project", "config.json");
      const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
      cfg.workspaces = {
        api: {
          path: "packages/api",
          idPrefix: "API",
          protectedPaths: ["packages/api/src/**"],
          mode: "strict",
          verifyCommands: ['node -e "process.exit(0)"'],
        },
      };
      writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

      runCli("sdd.mjs", ["new", "fix-crash", "--type", "bugfix", "--dir", dir], dir, coreRoot);
      runCli("sdd.mjs", ["approve", "--spec", "ZIG-001", "--dir", dir], dir, coreRoot);
      runCli("sdd.mjs", ["audit", "--spec", "ZIG-001", "--dir", dir], dir, coreRoot);
      runCli("ci-check.mjs", ["--dir", dir, "--allow-active"], dir, coreRoot);

      runCli("sdd.mjs", ["new", "orders", "--workspace", "api", "--dir", dir], dir, coreRoot);
      expectEqual(existsSync(join(dir, ".sdd", "project", "specs", "API-001-orders", "state.json")), true, "Workspace idPrefix assigned API-001");
      runCli("sdd.mjs", ["focus", "API-001", "--conversation", "conv-ws", "--dir", dir], dir, coreRoot);

      const wsDeny = runHook(
        "phase-guard.mjs",
        {
          cwd: dir,
          conversationId: "conv-ws",
          hookEventName: "PreToolUse",
          toolCall: { name: "write_file", args: { Path: "packages/api/src/index.ts" } },
        },
        coreRoot,
      );
      expectEqual(wsDeny.decision, "deny", "Workspace strict mode blocks edit even when root is advisory");

      const verifyJson = JSON.parse(
        runCli("sdd.mjs", ["verify", "--spec", "API-001", "--run-checks", "--json", "--dir", dir], dir, coreRoot),
      );
      expectEqual(verifyJson.verifyCommands[0].status, "passed", "verify runs workspace verifyCommands");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 6. Stateful workflows: override core, --input, when condition, step chaining, parallelGroup
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-audit-wf-"));
    try {
      runCli("init.mjs", ["--dir", dir, "--prefix", "WFV"]);
      const coreRoot = join(dir, ".sdd", "core");
      const wfDir = join(dir, ".sdd", "project", "workflows", "multi-angle-review");
      mkdirSync(wfDir, { recursive: true });
      writeFileSync(join(wfDir, "WORKFLOW.md"), "# Overridden Workflow\n");
      writeFileSync(
        join(wfDir, "workflow.json"),
        JSON.stringify({
          schemaVersion: 1,
          name: "multi-angle-review",
          description: "Project override",
          mode: "parallel",
          runbook: "WORKFLOW.md",
          inputs: { type: "object", properties: { env: { type: "string", default: "dev" } } },
          steps: [
            { id: "step1", kind: "command", command: "echo hello-world" },
            { id: "chained", kind: "command", when: "inputs.env == staging", command: "echo {{steps.step1.stdout}}-{{inputs.env}}" },
            { id: "skipped_step", kind: "command", when: "inputs.env == prod", command: "echo never" },
            { id: "par1", kind: "command", parallelGroup: "pgrp", command: "echo p1" },
            { id: "par2", kind: "command", parallelGroup: "pgrp", command: "echo p2" },
          ],
        }),
      );

      const list = JSON.parse(runCli("sdd.mjs", ["workflow", "list", "--json", "--dir", dir], dir, coreRoot));
      const override = list.workflows.find((w) => w.name === "multi-angle-review");
      expectEqual(override.overridesCore, true, "Project workflow overrides core workflow");

      const run = JSON.parse(
        runCli("sdd.mjs", ["workflow", "run", "multi-angle-review", "--input", "env=staging", "--json", "--dir", dir], dir, coreRoot),
      );
      expectEqual(run.ok, true, "Advanced workflow run ok=true");
      expectEqual(run.steps.find((s) => s.id === "chained").stdout, "hello-world-staging", "Step chaining + --input interpolation work");
      expectEqual(run.steps.find((s) => s.id === "skipped_step").status, "skipped", "when condition skips non-matching step");
      expectEqual(run.steps.find((s) => s.id === "par1").status, "passed", "parallelGroup step 1 passed");
      expectEqual(run.steps.find((s) => s.id === "par2").status, "passed", "parallelGroup step 2 passed");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 7. Plugin lifecycleHooks (onApprove, onCiCheck) + ci-init --git-hooks + doctor schema validation
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-audit-hooks-"));
    try {
      mkdirSync(join(dir, ".git"), { recursive: true });
      runCli("init.mjs", ["--dir", dir, "--prefix", "PLG"]);
      const coreRoot = join(dir, ".sdd", "core");
      const markerPath = join(dir, "approved-hook.txt");
      const pluginDir = join(dir, ".sdd", "project", "plugins", "life-hook");
      mkdirSync(pluginDir, { recursive: true });
      writeFileSync(
        join(pluginDir, "plugin.json"),
        JSON.stringify({
          name: "life-hook",
          version: "1.0.0",
          lifecycleHooks: {
            onApprove: `node -e 'require("node:fs").writeFileSync(${JSON.stringify(markerPath)}, "ok")'`,
            onCiCheck: `node -e 'process.exit(1)'`,
          },
        }),
      );
      runCli("sdd.mjs", ["plugin", "sync", "--dir", dir], dir, coreRoot);
      runCli("sdd.mjs", ["new", "PLG-001", "hook-test", "--dir", dir], dir, coreRoot);
      runCli("sdd.mjs", ["approve", "--spec", "PLG-001", "--dir", dir], dir, coreRoot);
      expectEqual(existsSync(markerPath), true, "Plugin lifecycleHooks.onApprove executed");

      let ciBlocked = false;
      try {
        runCli("ci-check.mjs", ["--dir", dir, "--allow-active"], dir, coreRoot);
      } catch {
        ciBlocked = true;
      }
      expectEqual(ciBlocked, true, "Plugin lifecycleHooks.onCiCheck failure fails ci-check.mjs");

      runCli("sdd.mjs", ["ci-init", "--provider", "github", "--git-hooks", "--dir", dir], dir, coreRoot);
      expectEqual(existsSync(join(dir, ".github", "workflows", "sdd-check.yml")), true, "ci-init generates GitHub Actions workflow");
      expectEqual(existsSync(join(dir, ".git", "hooks", "pre-push")), true, "ci-init --git-hooks installs pre-push hook");

      // Doctor schema validation catches invalid profile
      const cfgPath = join(dir, ".sdd", "project", "config.json");
      const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
      cfg.profile = "bogus";
      writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
      const doc = JSON.parse(runCli("sdd.mjs", ["doctor", "--json", "--dir", dir], dir, coreRoot));
      expectEqual(doc.ok, false, "sdd doctor fails on invalid config schema");
      expectEqual(doc.checks.find((c) => c.name === "schema-config").ok, false, "schema-config reports invalid profile");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

function testV3DeepAuditRegressions() {
  // 1. Plain prefix "src" must NOT match sibling "src2/foo.ts"
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-deep-glob-"));
    try {
      runCli("init.mjs", ["--dir", dir, "--prefix", "PRX", "--mode", "strict"]);
      const coreRoot = join(dir, ".sdd", "core");
      const cfgPath = join(dir, ".sdd", "project", "config.json");
      const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
      cfg.guard.protectedPaths = ["src"];
      writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

      const denySrc = runHook(
        "phase-guard.mjs",
        { cwd: dir, conversationId: "c1", hookEventName: "PreToolUse", toolCall: { name: "write_file", args: { Path: "src/foo.ts" } } },
        coreRoot,
      );
      expectEqual(denySrc.decision, "deny", 'Plain "src" blocks "src/foo.ts"');

      const allowSrc2 = runHook(
        "phase-guard.mjs",
        { cwd: dir, conversationId: "c1", hookEventName: "PreToolUse", toolCall: { name: "write_file", args: { Path: "src2/foo.ts" } } },
        coreRoot,
      );
      expectEqual(allowSrc2.decision, "allow", 'Plain "src" must NOT block "src2/foo.ts"');

      // 2. Custom pre-build phase DESIGN blocked before approval, allowed after approval
      cfg.lifecycle = { phases: ["DESIGN", "BUILD", "DONE"] };
      writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
      runCli("sdd.mjs", ["new", "PRX-001", "custom-phase", "--dir", dir], dir, coreRoot);
      const statePath = join(dir, ".sdd", "project", "specs", "PRX-001-custom-phase", "state.json");
      const st = JSON.parse(readFileSync(statePath, "utf8"));
      st.phase = "DESIGN";
      writeFileSync(statePath, JSON.stringify(st, null, 2));
      runCli("sdd.mjs", ["focus", "PRX-001", "--conversation", "c-des", "--dir", dir], dir, coreRoot);

      const denyDesign = runHook(
        "phase-guard.mjs",
        { cwd: dir, conversationId: "c-des", hookEventName: "PreToolUse", toolCall: { name: "write_file", args: { Path: "src/a.ts" } } },
        coreRoot,
      );
      expectEqual(denyDesign.decision, "deny", "Custom pre-build phase DESIGN blocks unapproved edit");

      runCli("sdd.mjs", ["approve", "--spec", "PRX-001", "--dir", dir], dir, coreRoot);
      const allowDesign = runHook(
        "phase-guard.mjs",
        { cwd: dir, conversationId: "c-des", hookEventName: "PreToolUse", toolCall: { name: "write_file", args: { Path: "src/a.ts" } } },
        coreRoot,
      );
      expectEqual(allowDesign.decision, "allow", "Custom pre-build phase DESIGN allows approved edit");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 3. Workflow sequential pause & resume (PASS executes downstream; BLOCKED halts)
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-deep-wf-"));
    try {
      runCli("init.mjs", ["--dir", dir, "--prefix", "WFP"]);
      const coreRoot = join(dir, ".sdd", "core");
      const marker = join(dir, "downstream.txt");
      const wfDir = join(dir, ".sdd", "project", "workflows", "pause-test");
      mkdirSync(wfDir, { recursive: true });
      writeFileSync(join(wfDir, "WORKFLOW.md"), "# Pause Test\n");
      writeFileSync(
        join(wfDir, "workflow.json"),
        JSON.stringify({
          schemaVersion: 1,
          name: "pause-test",
          description: "Test pause before downstream command",
          mode: "sequential",
          runbook: "WORKFLOW.md",
          steps: [
            { id: "cmd1", kind: "command", command: "echo step1" },
            { id: "agent1", kind: "agent", role: "sdd-reviewer", routingPhase: "REVIEW", prompt: "Review" },
            { id: "cmd2", kind: "command", command: `node -e 'require("node:fs").writeFileSync(${JSON.stringify(marker)}, "ran")'` },
          ],
        }),
      );

      const paused = JSON.parse(runCli("sdd.mjs", ["workflow", "run", "pause-test", "--json", "--dir", dir], dir, coreRoot));
      expectEqual(paused.steps[0].status, "passed", "cmd1 passed before pause");
      expectEqual(paused.steps[1].status, "awaiting_agent", "agent1 awaiting_agent");
      expectEqual(paused.steps[2].status, "pending", "cmd2 held pending while paused");
      expectEqual(existsSync(marker), false, "cmd2 must NOT execute prematurely");

      // Resume with BLOCKED halts workflow (exits non-zero with JSON stdout)
      let blockedRaw = "";
      let blockedExitCode = 0;
      try {
        blockedRaw = runCli("sdd.mjs", ["workflow", "resume", paused.runId, "--step", "agent1", "--verdict", "BLOCKED", "--json", "--dir", dir], dir, coreRoot);
      } catch (err) {
        blockedExitCode = err?.status ?? 1;
        blockedRaw = String(err?.stdout || "");
      }
      expectEqual(blockedExitCode, 1, "Resuming with BLOCKED exits with code 1");
      const blocked = JSON.parse(blockedRaw);
      expectEqual(blocked.ok, false, "Resuming with BLOCKED sets ok=false");
      expectEqual(blocked.steps[2].status, "skipped", "cmd2 skipped when agent1 BLOCKED");
      expectEqual(existsSync(marker), false, "cmd2 still not executed on BLOCKED");

      // Resume fresh run with PASS executes downstream cmd2
      const paused2 = JSON.parse(runCli("sdd.mjs", ["workflow", "run", "pause-test", "--json", "--dir", dir], dir, coreRoot));
      const passed = JSON.parse(
        runCli("sdd.mjs", ["workflow", "resume", paused2.runId, "--step", "agent1", "--verdict", "PASS", "--json", "--dir", dir], dir, coreRoot),
      );
      expectEqual(passed.ok, true, "Resuming with PASS sets ok=true");
      expectEqual(passed.steps[2].status, "passed", "cmd2 executes on PASS");
      expectEqual(existsSync(marker), true, "cmd2 side effect materialized on PASS");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 4. Enhanced sdd search + EUR currency & domain metadata consistency
  {
    const dir = mkdtempSync(join(tmpdir(), "sdd-deep-search-"));
    try {
      runCli("init.mjs", ["--dir", dir, "--prefix", "SRC", "--no-foundations"]);
      const coreRoot = join(dir, ".sdd", "core");
      const budgetPath = join(dir, ".sdd", "project", "budget.json");
      const bCfg = JSON.parse(readFileSync(budgetPath, "utf8"));
      bCfg.currency = "EUR";
      writeFileSync(budgetPath, JSON.stringify(bCfg, null, 2));

      runCli("sdd.mjs", ["new", "SRC-001", "invoices", "--domain", "billing", "--dir", dir], dir, coreRoot);
      const specDir = join(dir, ".sdd", "project", "specs", "SRC-001-invoices");
      writeFileSync(join(specDir, "scenarios", "api.feature"), `@web @api @spec:SRC-001\nFeature: Invoices\n  @happy-path\n  Scenario: UniqueTokenFeatureX\n    When I request "/api/invoices"\n    Then status is 200\n`);
      writeFileSync(join(specDir, "spec-changes.md"), "# Changes\n## Change #1\nUniqueTokenChangeY\n");
      runCli("sdd.mjs", ["budget", "record", "--spec", "SRC-001", "--model", "claude-sonnet", "--cost", "1.5", "--dir", dir], dir, coreRoot);

      const featHit = JSON.parse(runCli("sdd.mjs", ["search", "UniqueTokenFeatureX", "--json", "--dir", dir], dir, coreRoot));
      expectEqual(featHit.hits.length, 1, "search finds token in scenarios/*.feature");
      const chgHit = JSON.parse(runCli("sdd.mjs", ["search", "UniqueTokenChangeY", "--json", "--dir", dir], dir, coreRoot));
      expectEqual(chgHit.hits.length, 1, "search finds token in spec-changes.md");

      const explainProj = runCli("sdd.mjs", ["explain", "--dir", dir], dir, coreRoot);
      expectMatch(explainProj, /€1\.5000/, "explain project formats EUR");
      const explainSpec = runCli("sdd.mjs", ["explain", "SRC-001", "--dir", dir], dir, coreRoot);
      expectMatch(explainSpec, /domain=billing/, "explain spec includes domain");
      expectMatch(explainSpec, /€1\.5000/, "explain spec formats EUR");
      const treeOut = runCli("sdd.mjs", ["tree", "--budget", "--dir", dir], dir, coreRoot);
      expectMatch(treeOut, /€1\.50/, "tree --budget formats EUR");
      const prOut = runCli("sdd.mjs", ["pr-summary", "--spec", "SRC-001", "--dir", dir], dir, coreRoot);
      expectMatch(prOut, /€1\.5000/, "pr-summary formats EUR");
      expectMatch(prOut, /billing/, "pr-summary includes domain");

      runCli("sdd.mjs", ["archive", "SRC-001", "--dir", dir], dir, coreRoot);
      const missArchived = JSON.parse(runCli("sdd.mjs", ["search", "UniqueTokenFeatureX", "--json", "--dir", dir], dir, coreRoot));
      expectEqual(missArchived.hits.length, 0, "search excludes archived specs by default");
      const findArchived = JSON.parse(runCli("sdd.mjs", ["search", "UniqueTokenFeatureX", "--include-archived", "--json", "--dir", dir], dir, coreRoot));
      expectEqual(findArchived.hits.length, 1, "search --include-archived finds archived spec");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 5. Core agent hygiene check (no v1 epics/ or project-specific leaks)
  const qaText = readFileSync(join(CORE_ROOT, "agents", "sdd-qa.md"), "utf8");
  expectTrue(!qaText.includes("epics/<EP-ID>"), "sdd-qa.md has no legacy epics/<EP-ID> path");
  const revText = readFileSync(join(CORE_ROOT, "agents", "sdd-reviewer.md"), "utf8");
  expectTrue(!revText.includes("D1/SQLite"), "sdd-reviewer.md has no D1/SQLite leak");
  expectTrue(!revText.includes("withCustomerAuth"), "sdd-reviewer.md has no withCustomerAuth leak");
}

function main() {
  testMultiStackInit();
  testGoAdapterAndCucumberTelemetry();
  testAiFactoryEnhancements();
  testLanguagePresetsAndPolyglotInit();
  testGitBinAndPrefixInit();
  testTasksAndBudgetCli();
  testSessionFocusAndFreeForm();
  testDiscoverSpecs();
  testFoundationSpecs();
  testBudgetCalculationFixes();
  testExpandedHooks();
  testMcpServer();
  testPortableWorkflows();
  testPluginSystem();
  testV3GlobAndShellGuard();
  testV3MultiFormatResultsAndScanners();
  testV3ProfilesArchiveWorkflowsAndEcosystem();
  testV3FullCoverageAudit();
  testV3DeepAuditRegressions();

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
    expectEqual(budgetDoc.specs["OLD-000"].budgetUsd, 2.0, "sdd new must register OLD-000 in budget.json");
    expectEqual(budgetDoc.specs["TEST-001"].budgetUsd, 1.0, "sdd new must register TEST-001 in budget.json");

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

    // 4. Focus conversation on TEST-001, approve -> computes approvedHash; drift check passes
    runCli(
      "sdd.mjs",
      ["focus", "TEST-001", "--conversation", parentConvId, "--artifact-dir", artifactDir, "--dir", tempRoot],
      tempRoot,
      coreRoot,
    );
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

    testSpecIdGrouping();

    process.stdout.write("All sdd-kit checks passed.\n");
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

function testSpecIdGrouping() {
  const lpDir = mkdtempSync(join(tmpdir(), "sdd-group-lp-"));
  const goDir = mkdtempSync(join(tmpdir(), "sdd-group-go-"));
  const cfgDir = mkdtempSync(join(tmpdir(), "sdd-group-cfg-"));
  const disDir = mkdtempSync(join(tmpdir(), "sdd-group-dis-"));
  const fndDir = mkdtempSync(join(tmpdir(), "sdd-group-fnd-"));
  try {
    // 1. Landing page stays flat (mode: "auto", < 2 groups detected)
    mkdirSync(join(lpDir, "src", "app", "pricing"), { recursive: true });
    mkdirSync(join(lpDir, "src", "app", "about"), { recursive: true });
    mkdirSync(join(lpDir, "src", "app", "contact"), { recursive: true });
    mkdirSync(join(lpDir, "src", "app", "blog", "[slug]"), { recursive: true });
    mkdirSync(join(lpDir, "src", "app", "api", "contact"), { recursive: true });
    writeFileSync(join(lpDir, "next.config.ts"), "export default {};\n");
    writeFileSync(join(lpDir, "src", "app", "page.tsx"), "export default function Home() {}\n");
    writeFileSync(join(lpDir, "src", "app", "pricing", "page.tsx"), "export default function Pricing() {}\n");
    writeFileSync(join(lpDir, "src", "app", "about", "page.tsx"), "export default function About() {}\n");
    writeFileSync(join(lpDir, "src", "app", "contact", "page.tsx"), "export default function Contact() {}\n");
    writeFileSync(join(lpDir, "src", "app", "blog", "[slug]", "page.tsx"), "export default function Blog() {}\n");
    writeFileSync(join(lpDir, "src", "app", "api", "contact", "route.ts"), "export function POST() {}\n");

    runCli("init.mjs", ["--dir", lpDir, "--prefix", "LP"]);
    const lpCore = join(lpDir, ".sdd", "core");
    const lpScan = JSON.parse(runCli("sdd.mjs", ["discover", "--scan", "--json", "--dir", lpDir], lpDir, lpCore));
    expectEqual(lpScan.groupingActive, false, "landing page keeps groupingActive=false");
    expectEqual(lpScan.foundations[0].specId, "LP-001", "landing page foundation stays LP-001");
    expectTrue(lpScan.specs.filter((s) => s.type !== "foundation").every((s) => /^LP-\d{3}$/.test(s.specId)), "landing page features stay LP-NNN");

    // 2. Stack-agnostic auto-detection with custom names (Go routes, zero config.groups)
    mkdirSync(join(goDir, "internal", "routes"), { recursive: true });
    writeFileSync(join(goDir, "go.mod"), "module example.com/fleet\n\ngo 1.22\n");
    writeFileSync(
      join(goDir, "internal", "routes", "routes.go"),
      [
        "package routes",
        "func Register(mux *http.ServeMux) {",
        '  mux.HandleFunc("/merchant/catalog", h)',
        '  mux.HandleFunc("/merchant/payouts", h)',
        '  mux.HandleFunc("/driver/trips", h)',
        '  mux.HandleFunc("/driver/earnings", h)',
        '  mux.HandleFunc("/pricing", h)',
        "}",
      ].join("\n"),
    );

    runCli("init.mjs", ["--dir", goDir, "--prefix", "GO", "--no-foundations"]);
    const goCfgPath = join(goDir, ".sdd", "project", "config.json");
    const goCfg = JSON.parse(readFileSync(goCfgPath, "utf8"));
    goCfg.discovery = { foundations: "auto", customFoundations: [] };
    writeFileSync(goCfgPath, JSON.stringify(goCfg, null, 2));
    const goCore = join(goDir, ".sdd", "core");
    const goScan = JSON.parse(runCli("sdd.mjs", ["discover", "--scan", "--json", "--dir", goDir], goDir, goCore));
    expectEqual(goScan.groupingActive, true, "multi-area Go repo activates grouping automatically");
    expectEqual(goScan.foundations[0].specId, "GO-FND-001", "auto-grouped Go foundations use GO-FND-001");
    const goIds = goScan.specs.filter((s) => s.type !== "foundation").map((s) => s.specId);
    expectTrue(goIds.includes("GO-MRC-001") && goIds.includes("GO-MRC-002"), "custom merchant group gets GO-MRC-001/002");
    expectTrue(goIds.includes("GO-DRV-001") && goIds.includes("GO-DRV-002"), "custom driver group gets GO-DRV-001/002");
    expectTrue(goIds.includes("GO-WEB-001"), "unprefixed /pricing falls into GO-WEB-001");

    // 3. init --groups admin:ADM,customer:CUS,web:WEB + sdd new --group + duplicate slugs + tree/explain/search
    runCli("init.mjs", ["--dir", cfgDir, "--prefix", "APP", "--groups", "admin:ADM,customer:CUS,web:WEB"]);
    const cfgCore = join(cfgDir, ".sdd", "core");
    expectEqual(existsSync(join(cfgDir, ".sdd", "project", "specs", "APP-FND-001-environments", "state.json")), true, "init --groups scaffolds APP-FND-001");
    expectEqual(existsSync(join(cfgDir, ".sdd", "project", "specs", "APP-FND-005-frontend", "state.json")), true, "init --groups scaffolds APP-FND-005");

    runCli("sdd.mjs", ["new", "orders", "--group", "admin", "--dir", cfgDir], cfgDir, cfgCore);
    runCli("sdd.mjs", ["new", "orders", "--group", "customer", "--dir", cfgDir], cfgDir, cfgCore);
    expectEqual(existsSync(join(cfgDir, ".sdd", "project", "specs", "APP-ADM-001-orders", "state.json")), true, "new --group admin creates APP-ADM-001-orders");
    expectEqual(existsSync(join(cfgDir, ".sdd", "project", "specs", "APP-CUS-001-orders", "state.json")), true, "new --group customer creates APP-CUS-001-orders");

    const expAdmin = JSON.parse(runCli("sdd.mjs", ["explain", "admin/orders", "--json", "--dir", cfgDir], cfgDir, cfgCore));
    expectEqual(expAdmin.specId, "APP-ADM-001", "explain admin/orders resolves APP-ADM-001");
    const expCus = JSON.parse(runCli("sdd.mjs", ["explain", "customer/orders", "--json", "--dir", cfgDir], cfgDir, cfgCore));
    expectEqual(expCus.specId, "APP-CUS-001", "explain customer/orders resolves APP-CUS-001");

    const treeAdminJson = JSON.parse(runCli("sdd.mjs", ["tree", "--group", "admin", "--json", "--dir", cfgDir], cfgDir, cfgCore));
    expectEqual(treeAdminJson.specs.length, 1, "tree --group admin filters to 1 spec");
    expectEqual(treeAdminJson.specs[0].specId, "APP-ADM-001", "tree --group admin returns APP-ADM-001");

    const treeText = runCli("sdd.mjs", ["tree", "--dir", cfgDir], cfgDir, cfgCore);
    expectMatch(treeText, /Foundations \(5\)/, "grouped tree shows Foundations (5)");
    expectMatch(treeText, /Admin \[ADM\] \(1\)/, "grouped tree shows Admin [ADM] (1)");
    expectMatch(treeText, /Customer \[CUS\] \(1\)/, "grouped tree shows Customer [CUS] (1)");

    // doctor rejects duplicate group codes
    const badCfgPath = join(cfgDir, ".sdd", "project", "config.json");
    const badCfg = JSON.parse(readFileSync(badCfgPath, "utf8"));
    badCfg.groups.ops = "ADM";
    writeFileSync(badCfgPath, JSON.stringify(badCfg, null, 2));
    const badDoc = JSON.parse(runCli("sdd.mjs", ["doctor", "--json", "--dir", cfgDir], cfgDir, cfgCore));
    const schemaCheck = badDoc.checks.find((c) => c.name === "schema-config");
    expectEqual(schemaCheck.ok, false, "doctor flags duplicate group code ADM");
    expectMatch(schemaCheck.detail, /duplicate group code/, "doctor explains duplicate group code");

    // 4. grouping.mode: "disabled" forces flat IDs even on multi-area repo
    mkdirSync(join(disDir, "src", "routes"), { recursive: true });
    writeFileSync(
      join(disDir, "src", "routes", "app.ts"),
      'app.get("/admin/users", h); app.get("/customer/orders", h); app.get("/pricing", h);\n',
    );
    runCli("init.mjs", ["--dir", disDir, "--prefix", "DIS", "--no-foundations"]);
    const disCfgPath = join(disDir, ".sdd", "project", "config.json");
    const disCfg = JSON.parse(readFileSync(disCfgPath, "utf8"));
    disCfg.grouping = { mode: "disabled" };
    disCfg.discovery = { foundations: "auto", customFoundations: [] };
    writeFileSync(disCfgPath, JSON.stringify(disCfg, null, 2));
    const disScan = JSON.parse(runCli("sdd.mjs", ["discover", "--scan", "--json", "--dir", disDir], disDir, join(disDir, ".sdd", "core")));
    expectEqual(disScan.groupingActive, false, "grouping.mode=disabled forces flat IDs");
    expectEqual(disScan.foundations[0].specId, "DIS-001", "disabled grouping keeps foundations flat");

    // 5. Custom foundationCode ("CORE" and "")
    runCli("init.mjs", ["--dir", fndDir, "--prefix", "CR", "--groups", "admin:ADM,web:WEB", "--foundation-code", "CORE"]);
    expectEqual(existsSync(join(fndDir, ".sdd", "project", "specs", "CR-CORE-001-environments", "state.json")), true, "custom --foundation-code CORE produces CR-CORE-001");
    const fndOffDir = mkdtempSync(join(tmpdir(), "sdd-group-fndoff-"));
    try {
      runCli("init.mjs", ["--dir", fndOffDir, "--prefix", "NF", "--groups", "admin:ADM,web:WEB", "--foundation-code", "none"]);
      expectEqual(existsSync(join(fndOffDir, ".sdd", "project", "specs", "NF-001-environments", "state.json")), true, "--foundation-code none keeps foundations as NF-001");
      runCli("sdd.mjs", ["new", "users", "--group", "admin", "--dir", fndOffDir], fndOffDir, join(fndOffDir, ".sdd", "core"));
      expectEqual(existsSync(join(fndOffDir, ".sdd", "project", "specs", "NF-ADM-001-users", "state.json")), true, "features still use NF-ADM-001 when foundationCode is none");
    } finally {
      rmSync(fndOffDir, { recursive: true, force: true });
    }

    // 6. examples/pulsebill end-to-end verification
    const repoRoot = resolve(import.meta.dirname, "..", "..", "..");
    const exampleDir = join(repoRoot, "examples", "pulsebill");
    const coreRoot = join(repoRoot, ".sdd", "core");
    const exDoc = JSON.parse(runCli("sdd.mjs", ["doctor", "--json", "--dir", exampleDir], exampleDir, coreRoot));
    expectEqual(exDoc.checks.find((c) => c.name === "schema-config").ok, true, "pulsebill config passes schema validation");
    expectEqual(exDoc.checks.find((c) => c.name === "spec-drift").ok, true, "pulsebill specs have zero drift");
    expectMatch(exDoc.checks.find((c) => c.name === "foundations").detail, /5\/5 foundation specs present/, "pulsebill has 5/5 foundation specs");

    const exTree = JSON.parse(runCli("sdd.mjs", ["tree", "--json", "--dir", exampleDir], exampleDir, coreRoot));
    expectEqual(exTree.specs.length, 9, "pulsebill has 9 specs total");
    for (const id of ["BILL-FND-001", "BILL-FND-002", "BILL-FND-003", "BILL-FND-004", "BILL-FND-005", "BILL-WEB-001", "BILL-CUS-001", "BILL-ADM-001"]) {
      runCli("sdd.mjs", ["audit", "--spec", id, "--dir", exampleDir], exampleDir, coreRoot);
    }
    let clarifyBlocked = false;
    try {
      runCli("sdd.mjs", ["approve", "--spec", "BILL-CUS-002", "--dir", exampleDir], exampleDir, coreRoot);
    } catch {
      clarifyBlocked = true;
    }
    expectEqual(clarifyBlocked, true, "pulsebill BILL-CUS-002 still blocked by Clarify Gate");
  } finally {
    rmSync(lpDir, { recursive: true, force: true });
    rmSync(goDir, { recursive: true, force: true });
    rmSync(cfgDir, { recursive: true, force: true });
    rmSync(disDir, { recursive: true, force: true });
    rmSync(fndDir, { recursive: true, force: true });
  }
}

main();
