import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import {
  buildVerificationSnapshot,
  CURRENT_CONFIG_SCHEMA_VERSION,
  checkSpecDrift,
  computeSpecHash,
  findActiveSpec,
  inspectFeatureFiles,
  listAllSpecs,
  loadPricing,
  loadProjectConfig,
  parsePlaywrightResults,
  readJsonSafe,
  renderDashboardMarkdown,
  resolveProjectConfigPath,
  scanSurfaceCoverage,
  upsertExpenseLedgerCsv,
  VALID_PHASES,
  writeJsonSafe,
} from "./lib/sdd-utils.mjs";

const PLUGIN_ROOT = resolve(import.meta.dirname, "..");

function parseCli(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(token);
    }
  }
  return { command: positionals[0] || "status", args: positionals.slice(1), flags };
}

function requireProjectConfig(workspaceDir) {
  const configPath = resolveProjectConfigPath(workspaceDir);
  if (!existsSync(configPath)) {
    throw new Error(`No .sdd/project/config.json found in ${workspaceDir}. Run init.mjs first.`);
  }
  const config = loadProjectConfig(workspaceDir);
  if (!config) {
    throw new Error(`SDD is disabled or invalid in ${configPath}.`);
  }
  return config;
}

function resolveTargetSpec(workspaceDir, config, specFlag) {
  if (typeof specFlag === "string" && specFlag.length > 0) {
    const specDir = resolve(workspaceDir, specFlag);
    const statePath = join(specDir, "state.json");
    const state = readJsonSafe(statePath, null);
    if (!state) {
      throw new Error(`No state.json found at ${statePath}`);
    }
    return { specDir, statePath, state };
  }

  const active = findActiveSpec(workspaceDir, config);
  if (active) {
    return active;
  }

  const all = listAllSpecs(workspaceDir, config);
  if (all.length === 1) {
    return all[0];
  }

  throw new Error("No active spec found. Pass --spec .sdd/project/specs/<ID>-<slug> or run `sdd new <ID> <slug>`.");
}

function cmdNew(workspaceDir, config, args, flags) {
  const specId = args[0];
  const featureSlug = args[1];
  if (!(specId && featureSlug)) {
    throw new Error("Usage: sdd new <ID> <slug> [--title \"...\"] [--budget <usd>]");
  }

  const pricing = loadPricing(import.meta.dirname, config);
  const budgetUsd = flags.budget ? Number(flags.budget) : pricing.defaultBudgetUsd;
  const specsRoot = resolve(workspaceDir, config.specsDir || ".sdd/project/specs");
  const specDir = join(specsRoot, `${specId}-${featureSlug}`);
  if (existsSync(specDir) && !flags.force) {
    throw new Error(`Spec directory already exists: ${specDir}`);
  }

  // Deactivate any previously active spec so only one spec is active at a time.
  for (const existing of listAllSpecs(workspaceDir, config)) {
    if (existing.state.active === true) {
      existing.state.active = false;
      writeJsonSafe(existing.statePath, existing.state);
    }
  }

  mkdirSync(join(specDir, "scenarios"), { recursive: true });
  const now = new Date().toISOString();
  const state = {
    specId,
    featureSlug,
    active: true,
    phase: "SPEC",
    approved: false,
    approvedAt: null,
    approvedHash: null,
    budgetUsd,
    softWarnPct: pricing.softWarnPct,
    hardStopPct: pricing.hardStopPct,
    budgetHardCapBypass: false,
    phaseHistory: [{ phase: "SPEC", at: now }],
  };
  writeJsonSafe(join(specDir, "state.json"), state);

  const title = typeof flags.title === "string" ? flags.title : featureSlug.replaceAll("-", " ");
  const specTemplate = readFileSync(join(PLUGIN_ROOT, "templates", "spec.md"), "utf8");
  const specMd = specTemplate.replaceAll("<ID>", specId).replaceAll("<Feature Title>", title);
  writeFileSync(join(specDir, "spec.md"), specMd, "utf8");

  const defaultScope = Array.isArray(config.bdd?.scopes) && config.bdd.scopes[0] ? config.bdd.scopes[0] : "@web";
  const featureTemplate = readFileSync(join(PLUGIN_ROOT, "templates", "feature.feature"), "utf8");
  const featureText = featureTemplate
    .replaceAll("@web", defaultScope)
    .replaceAll("<ID>", specId)
    .replaceAll("<Feature Title>", title);
  writeFileSync(join(specDir, "scenarios", "api.feature"), featureText, "utf8");

  process.stdout.write(`Created active spec ${specId} (${specDir}) in phase SPEC.\n`);
}

function cmdApprove(workspaceDir, config, flags) {
  const { specDir, statePath, state } = resolveTargetSpec(workspaceDir, config, flags.spec);
  const approvedHash = computeSpecHash(specDir);
  const now = new Date().toISOString();

  state.approved = true;
  state.approvedAt = now;
  state.approvedHash = approvedHash;
  writeJsonSafe(statePath, state);

  process.stdout.write(`Approved ${state.specId} (${basename(specDir)}) — hash ${approvedHash.slice(0, 12)}\n`);
}

function cmdPhase(workspaceDir, config, args, flags) {
  const nextPhase = String(args[0] || "").toUpperCase();
  if (!VALID_PHASES.includes(nextPhase)) {
    throw new Error(`Invalid phase "${nextPhase}". Must be one of: ${VALID_PHASES.join(", ")}`);
  }

  const { specDir, statePath, state } = resolveTargetSpec(workspaceDir, config, flags.spec);
  const now = new Date().toISOString();
  state.phase = nextPhase;
  if (nextPhase === "DONE") {
    state.active = false;
  }
  const history = Array.isArray(state.phaseHistory) ? [...state.phaseHistory] : [];
  history.push({ phase: nextPhase, at: now });
  state.phaseHistory = history;
  writeJsonSafe(statePath, state);

  const reportPath = join(specDir, "expense-report.json");
  if (nextPhase === "DONE" && existsSync(reportPath)) {
    const report = readJsonSafe(reportPath, null);
    if (report) {
      report.status = "DONE";
      writeJsonSafe(reportPath, report);
      upsertExpenseLedgerCsv(workspaceDir, config.ledgerFile, report);
    }
  }

  let verificationLine = "";
  if (nextPhase === "DONE" && !flags["skip-verification"]) {
    const snapshot = buildVerificationSnapshot(
      workspaceDir,
      config,
      { specDir, state },
      { runChecks: Boolean(flags["run-checks"]) },
    );
    verificationLine = `\nSaved verification snapshot: ${join(specDir, "verification.json")} (verdict: ${snapshot.verdict})`;
  }

  process.stdout.write(`Transitioned ${state.specId} -> ${nextPhase} (active: ${state.active})${verificationLine}\n`);
}

function cmdStatus(workspaceDir, config, flags) {
  const active = findActiveSpec(workspaceDir, config);
  const target = flags.spec ? resolveTargetSpec(workspaceDir, config, flags.spec) : active;
  if (!target) {
    const all = listAllSpecs(workspaceDir, config);
    process.stdout.write(
      `No active spec in ${config.projectName || basename(workspaceDir)}. Total specs on disk: ${all.length}.\n`,
    );
    return;
  }

  const { specDir, state } = target;
  const drift = checkSpecDrift(specDir, state);
  const allowedScopes = Array.isArray(config.bdd?.scopes) ? config.bdd.scopes : [];
  const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
  const pwResults = parsePlaywrightResults(workspaceDir, config, state.specId, specDir);
  const report = readJsonSafe(join(specDir, "expense-report.json"), null);

  const spent = Number(report?.totals?.costUsd ?? 0);
  const limit = Number(state.budgetUsd ?? config.budget?.defaultUsd ?? 5.0);
  const rework = Number(report?.totals?.reworkCostUsd ?? 0);
  const subagent = Number(report?.totals?.subagentCostUsd ?? 0);
  const verification = readJsonSafe(join(specDir, "verification.json"), null);

  const lines = [
    `Spec: ${state.specId} (${state.featureSlug})`,
    `Phase: ${state.phase} | Active: ${state.active} | Approved: ${state.approved}${drift.drifted ? " [DRIFT DETECTED]" : ""}`,
    `Scenarios: ${featureSummary.totalScenarios} defined${pwResults.hasResults ? `, ${pwResults.passedScenarios} passed, ${pwResults.failedScenarios} failed, ${pwResults.skippedScenarios} skipped` : " (no run results)"}`,
    `Spend: $${spent.toFixed(4)} / $${limit.toFixed(2)} | Rework: $${rework.toFixed(4)} | Subagents: $${subagent.toFixed(4)}`,
  ];
  if (verification) {
    lines.push(
      `Verification: ${verification.verdict} (${verification.verifiedAt}${verification.git?.shortCommit ? `, commit ${verification.git.shortCommit}` : ""})`,
    );
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

function cmdAudit(workspaceDir, config, flags) {
  const target = resolveTargetSpec(workspaceDir, config, flags.spec);
  const { specDir, state } = target;
  const allowedScopes = Array.isArray(config.bdd?.scopes) ? config.bdd.scopes : [];
  const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
  const drift = checkSpecDrift(specDir, state);
  const pwResults = parsePlaywrightResults(workspaceDir, config, state.specId, specDir);

  const errors = [];
  const warnings = [];

  if (drift.drifted) {
    errors.push(`Spec drift detected: approvedHash does not match current spec.md / scenarios/*.feature.`);
  }
  if (featureSummary.totalScenarios === 0) {
    errors.push("No Gherkin scenarios found under scenarios/*.feature.");
  }
  if (featureSummary.missingScopeTags.length > 0) {
    errors.push(
      `${featureSummary.missingScopeTags.length} scenario(s) missing project scope tag (${allowedScopes.join(", ")}).`,
    );
  }
  if (featureSummary.missingSpecTags.length > 0) {
    errors.push(`${featureSummary.missingSpecTags.length} scenario(s) missing @spec:${state.specId} tag.`);
  }
  if (featureSummary.hasHappyPath && featureSummary.negativeTagsFound.length === 0) {
    warnings.push("Spec defines @happy-path scenarios but no negative contract tags (@validation/@auth/@not-found/@conflict).");
  }
  if (pwResults.hasResults && pwResults.executedScenarios < featureSummary.totalScenarios) {
    warnings.push(
      `Only ${pwResults.executedScenarios}/${featureSummary.totalScenarios} defined scenarios appeared in last test results.`,
    );
  }

  for (const w of warnings) {
    process.stdout.write(`WARN: ${w}\n`);
  }
  for (const e of errors) {
    process.stdout.write(`ERROR: ${e}\n`);
  }

  if (errors.length === 0) {
    process.stdout.write(
      `Audit passed for ${state.specId}: ${featureSummary.totalScenarios} scenario(s), negative tags: [${featureSummary.negativeTagsFound.join(", ")}].\n`,
    );
  } else {
    process.exitCode = 1;
  }
}

function cmdPrSummary(workspaceDir, config, flags) {
  const target = resolveTargetSpec(workspaceDir, config, flags.spec);
  const { specDir, state } = target;
  const allowedScopes = Array.isArray(config.bdd?.scopes) ? config.bdd.scopes : [];
  const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
  const pwResults = parsePlaywrightResults(workspaceDir, config, state.specId, specDir);
  const report = readJsonSafe(join(specDir, "expense-report.json"), null);
  const verification = readJsonSafe(join(specDir, "verification.json"), null);

  const spent = Number(report?.totals?.costUsd ?? 0);
  const limit = Number(state.budgetUsd ?? config.budget?.defaultUsd ?? 5.0);
  const util = limit > 0 ? (spent / limit) * 100 : 0;
  const rework = Number(report?.totals?.reworkCostUsd ?? 0);
  const subagent = Number(report?.totals?.subagentCostUsd ?? 0);
  const cacheRate = Number(report?.totals?.cacheHitRatePct ?? 0);

  const scenarioSummary = pwResults.hasResults
    ? `${pwResults.passedScenarios}/${featureSummary.totalScenarios} passing (${pwResults.failedScenarios} failed, ${pwResults.skippedScenarios} skipped)`
    : `${featureSummary.totalScenarios} defined`;

  const lines = [
    `## SDD Summary — \`${state.specId}\` (${state.featureSlug})`,
    "",
    "| Field | Value |",
    "| :--- | :--- |",
    `| Phase / Approved | \`${state.phase}\` / ${state.approved ? "Yes" : "No"} |`,
    `| Gherkin Scenarios | ${scenarioSummary} |`,
    `| Negative Coverage | ${featureSummary.negativeTagsFound.join(", ") || "None"} |`,
    `| Agent Spend | $${spent.toFixed(4)} / $${limit.toFixed(2)} (${util.toFixed(1)}%) |`,
    `| Cache Hit / Rework / Subagents | ${cacheRate.toFixed(1)}% / $${rework.toFixed(4)} / $${subagent.toFixed(4)} |`,
  ];
  if (verification) {
    lines.push(
      `| Verification Snapshot | \`${verification.verdict}\` (${verification.git?.shortCommit ? `\`${verification.git.shortCommit}\`` : "no git commit"}) |`,
    );
  }

  if (report?.byPhase?.length) {
    lines.push("", "### Phase Breakdown", "", "| Phase | Invocations | Cost (USD) |", "| :--- | ---: | ---: |");
    for (const row of report.byPhase) {
      lines.push(`| \`${row.phase}\` | ${row.invocations} | $${Number(row.costUsd || 0).toFixed(4)} |`);
    }
  }

  process.stdout.write(`${lines.join("\n")}\n`);
}

function cmdVerify(workspaceDir, config, flags) {
  const targets = flags.all
    ? listAllSpecs(workspaceDir, config)
    : [resolveTargetSpec(workspaceDir, config, flags.spec)];

  if (targets.length === 0) {
    process.stdout.write("No specs found to verify.\n");
    return;
  }

  const runChecks = Boolean(flags["run-checks"]);
  const snapshots = [];
  for (const target of targets) {
    const snapshot = buildVerificationSnapshot(workspaceDir, config, target, { runChecks });
    snapshots.push(snapshot);
    if (!flags.json) {
      const cmdSummary = runChecks
        ? ` | checks: ${snapshot.verifyCommands.filter((c) => c.status === "passed").length}/${snapshot.verifyCommands.length}`
        : "";
      process.stdout.write(
        `${snapshot.specId} (${snapshot.featureSlug}): ${snapshot.verdict} — ${snapshot.scenarios.defined} scenario(s)${cmdSummary} -> verification.json\n`,
      );
    }
  }

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(flags.all ? snapshots : snapshots[0], null, 2)}\n`);
  }

  if (snapshots.some((s) => s.verdict === "failed")) {
    process.exitCode = 1;
  }
}

function cmdCoverage(workspaceDir, config, flags) {
  const summary = scanSurfaceCoverage(workspaceDir, config, {
    includeSpecMd: Boolean(flags["include-spec-md"]),
    includeDev: Boolean(flags["include-dev"]),
  });

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } else {
    const lines = [
      `Surface Coverage: ${summary.covered}/${summary.total} (${summary.coveragePct.toFixed(1)}%)`,
      `  API routes: ${summary.api.covered}/${summary.api.total} (${summary.api.coveragePct.toFixed(1)}%)`,
      `  UI pages:   ${summary.pages.covered}/${summary.pages.total} (${summary.pages.coveragePct.toFixed(1)}%)`,
    ];
    if (summary.uncoveredRoutes.length > 0) {
      lines.push(`Uncovered (${summary.uncoveredRoutes.length}):`);
      for (const item of summary.uncoveredRoutes) {
        lines.push(`  - [${item.kind.toUpperCase()}] ${item.route} (${item.file})`);
      }
    }
    process.stdout.write(`${lines.join("\n")}\n`);
  }

  if (flags["fail-under"] !== undefined && flags["fail-under"] !== true) {
    const minPct = Number(flags["fail-under"]);
    if (Number.isFinite(minPct) && summary.coveragePct < minPct) {
      process.stderr.write(
        `Coverage check FAILED: ${summary.coveragePct.toFixed(1)}% is below required ${minPct.toFixed(1)}%.\n`,
      );
      process.exitCode = 1;
    }
  }
}

function cmdDashboard(workspaceDir, config, flags) {
  const { markdown, coverage, summary } = renderDashboardMarkdown(workspaceDir, config);
  if (flags.stdout) {
    process.stdout.write(markdown);
    return;
  }

  const outRel = typeof flags.out === "string" && flags.out.length > 0 ? flags.out : ".sdd/project/dashboard.md";
  const outPath = resolve(workspaceDir, outRel);
  mkdirSync(dirnameFrom(outPath), { recursive: true });
  writeFileSync(outPath, markdown, "utf8");
  process.stdout.write(
    `Wrote SDD dashboard: ${outPath} (${summary.specs} specs, ${summary.totalScenarios} scenarios, ${coverage.coveragePct.toFixed(1)}% route coverage).\n`,
  );
}

function dirnameFrom(filePath) {
  return resolve(filePath, "..");
}

function cmdUpgrade(workspaceDir) {
  const configPath = resolveProjectConfigPath(workspaceDir);
  if (existsSync(configPath)) {
    const config = readJsonSafe(configPath, {});
    const currentSchema = Number(config.schemaVersion ?? config.version ?? 0);
    if (currentSchema < CURRENT_CONFIG_SCHEMA_VERSION) {
      config.schemaVersion = CURRENT_CONFIG_SCHEMA_VERSION;
      writeJsonSafe(configPath, config);
      process.stdout.write(`Updated ${configPath} schemaVersion -> ${CURRENT_CONFIG_SCHEMA_VERSION}\n`);
    } else {
      process.stdout.write(`Project config schemaVersion (${currentSchema}) is up to date.\n`);
    }
  }

  if (existsSync(join(PLUGIN_ROOT, ".git"))) {
    try {
      const remotes = execFileSync("git", ["-C", PLUGIN_ROOT, "remote"], { encoding: "utf8" }).trim();
      if (remotes.length > 0) {
        const pullOut = execFileSync("git", ["-C", PLUGIN_ROOT, "pull", "--ff-only"], { encoding: "utf8" }).trim();
        process.stdout.write(`sdd-kit git pull: ${pullOut}\n`);
      } else {
        process.stdout.write(`sdd-kit git repository is local (no remote configured) at ${PLUGIN_ROOT}.\n`);
      }
    } catch (error) {
      process.stdout.write(`sdd-kit git check skipped: ${error.message}\n`);
    }
  } else {
    process.stdout.write(
      `sdd-kit core engine is vendored at ${PLUGIN_ROOT}. To upgrade core from an sdd-starter checkout, run:\n  node <path-to-sdd-starter>/.sdd/core/installer/init.mjs --dir "${workspaceDir}" --upgrade-core\n`,
    );
  }
}

function main() {
  const { command, args, flags } = parseCli(process.argv.slice(2));
  const workspaceDir = typeof flags.dir === "string" ? resolve(flags.dir) : process.cwd();

  if (command === "upgrade") {
    cmdUpgrade(workspaceDir);
    return;
  }

  const config = requireProjectConfig(workspaceDir);

  switch (command) {
    case "new":
      cmdNew(workspaceDir, config, args, flags);
      break;
    case "approve":
      cmdApprove(workspaceDir, config, flags);
      break;
    case "phase":
      cmdPhase(workspaceDir, config, args, flags);
      break;
    case "status":
      cmdStatus(workspaceDir, config, flags);
      break;
    case "audit":
      cmdAudit(workspaceDir, config, flags);
      break;
    case "pr-summary":
      cmdPrSummary(workspaceDir, config, flags);
      break;
    case "verify":
      cmdVerify(workspaceDir, config, flags);
      break;
    case "coverage":
      cmdCoverage(workspaceDir, config, flags);
      break;
    case "dashboard":
      cmdDashboard(workspaceDir, config, flags);
      break;
    default:
      throw new Error(
        `Unknown command "${command}". Available: new, approve, phase, status, audit, pr-summary, verify, coverage, dashboard, upgrade`,
      );
  }
}

main();
