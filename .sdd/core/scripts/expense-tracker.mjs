import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

import {
  buildEfficiencyHints,
  calculateTokenCost,
  findActiveSpec,
  inspectFeatureFiles,
  loadPricing,
  loadProjectConfig,
  parsePlaywrightResults,
  readJsonSafe,
  readStdinJson,
  renderExpenseMarkdown,
  resolveModelRate,
  resolveWorkspaceDir,
  roundUsd,
  upsertExpenseLedgerCsv,
  writeJsonSafe,
} from "./lib/sdd-utils.mjs";

const MAX_STEP_GAP_SECONDS = 300;
const CHILD_ID_RE = /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|conv-[a-zA-Z0-9_-]+)\b/g;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--transcript" && argv[i + 1]) {
      args.transcript = argv[i + 1];
      i += 1;
    } else if (token === "--spec" && argv[i + 1]) {
      args.spec = argv[i + 1];
      i += 1;
    } else if (token === "--workspace" && argv[i + 1]) {
      args.workspace = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function readTranscriptEntries(transcriptPath) {
  if (!(transcriptPath && existsSync(transcriptPath))) {
    return [];
  }
  const lines = readFileSync(transcriptPath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const entries = [];
  for (const line of lines) {
    try {
      entries.push(JSON.parse(line));
    } catch {
      // Skip malformed partial lines
    }
  }
  return entries;
}

function createEmptyReport({ specId, featureSlug, status, budgetUsd, softWarnPct, hardStopPct }) {
  return {
    schemaVersion: "1.1.0",
    specId,
    featureSlug,
    status,
    conversationIds: [],
    generatedAt: new Date().toISOString(),
    currency: "USD",
    budget: {
      limitUsd: budgetUsd,
      softWarnPct,
      hardStopPct,
      spentUsd: 0,
      utilizationPct: 0,
      status: "within_budget",
    },
    totals: {
      modelInvocations: 0,
      toolCalls: 0,
      failedToolCalls: 0,
      wallClockSeconds: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 0,
      cacheHitRatePct: 0,
      reworkInvocations: 0,
      reworkCostUsd: 0,
      subagentCostUsd: 0,
      costUsd: 0,
    },
    byPhase: [],
    byModel: [],
    subagents: [],
    scenarioMetrics: {
      totalScenarios: 0,
      executedScenarios: 0,
      passedScenarios: null,
      failedScenarios: null,
      skippedScenarios: null,
      unexecutedScenarios: null,
      costPerScenarioUsd: null,
      costPerPassingScenarioUsd: null,
      contractCoverage: null,
    },
    efficiencyHints: [],
  };
}

function discoverChildIdsFromEntries(entries, selfConvId, brainRoot) {
  if (!(brainRoot && existsSync(brainRoot))) {
    return [];
  }
  const found = new Set();
  for (const entry of entries) {
    const serialized = JSON.stringify(entry);
    const matches = serialized.match(CHILD_ID_RE);
    if (!matches) {
      continue;
    }
    for (const candidate of matches) {
      if (candidate === selfConvId) {
        continue;
      }
      const childTranscript = join(brainRoot, candidate, ".system_generated", "logs", "transcript.jsonl");
      if (existsSync(childTranscript)) {
        found.add(candidate);
      }
    }
  }
  return Array.from(found);
}

function accumulateStepsIntoReport(report, entries, phase, pricing, conversationId, cursorState, isSubagent) {
  const phaseMap = new Map((report.byPhase || []).map((row) => [row.phase, { ...row }]));
  const modelMap = new Map((report.byModel || []).map((row) => [row.model, { ...row }]));
  const subagentMap = new Map((report.subagents || []).map((row) => [row.conversationId, { ...row }]));
  const convSet = new Set(report.conversationIds || []);
  if (conversationId) {
    convSet.add(conversationId);
  }

  let lastTsMs = typeof cursorState.lastTsMs === "number" ? cursorState.lastTsMs : Number.NaN;
  let pendingRework = Boolean(cursorState.pendingRework);

  for (const entry of entries) {
    const stepTsMs = entry.created_at ? Date.parse(entry.created_at) : Number.NaN;
    let deltaSeconds = 0;
    if (Number.isFinite(stepTsMs)) {
      if (Number.isFinite(lastTsMs) && stepTsMs > lastTsMs) {
        deltaSeconds = Math.min((stepTsMs - lastTsMs) / 1000, MAX_STEP_GAP_SECONDS);
      }
      lastTsMs = stepTsMs;
    }

    const phaseRow = phaseMap.get(phase) || {
      phase,
      invocations: 0,
      toolCalls: 0,
      failedToolCalls: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 0,
      durationSeconds: 0,
      costUsd: 0,
    };
    phaseRow.durationSeconds += deltaSeconds;
    report.totals.wallClockSeconds += deltaSeconds;

    let subRow = null;
    if (isSubagent && conversationId) {
      subRow = subagentMap.get(conversationId) || {
        conversationId,
        invocations: 0,
        toolCalls: 0,
        failedToolCalls: 0,
        inputTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        costUsd: 0,
      };
    }

    if (typeof entry.exit_code === "number" && entry.exit_code !== 0) {
      report.totals.failedToolCalls += 1;
      phaseRow.failedToolCalls += 1;
      if (subRow) {
        subRow.failedToolCalls += 1;
      }
      pendingRework = true;
    }

    if (typeof entry.model === "string" && entry.model.length > 0) {
      const inputTokens = Number(entry.input_tokens || 0);
      const cacheReadTokens = Number(entry.cache_read_tokens || 0);
      const outputTokens = Number(entry.output_tokens || 0);
      const toolCalls = Array.isArray(entry.tool_calls) ? entry.tool_calls.length : 0;

      const { rate, pricingSource } = resolveModelRate(entry.model, pricing);
      const stepCost = calculateTokenCost(inputTokens, cacheReadTokens, outputTokens, rate);

      report.totals.modelInvocations += 1;
      report.totals.toolCalls += toolCalls;
      report.totals.inputTokens += inputTokens;
      report.totals.cacheReadTokens += cacheReadTokens;
      report.totals.outputTokens += outputTokens;
      report.totals.costUsd = roundUsd(report.totals.costUsd + stepCost);

      if (pendingRework) {
        report.totals.reworkInvocations = Number(report.totals.reworkInvocations || 0) + 1;
        report.totals.reworkCostUsd = roundUsd(Number(report.totals.reworkCostUsd || 0) + stepCost);
        pendingRework = false;
      }

      if (isSubagent) {
        report.totals.subagentCostUsd = roundUsd(Number(report.totals.subagentCostUsd || 0) + stepCost);
      }

      phaseRow.invocations += 1;
      phaseRow.toolCalls += toolCalls;
      phaseRow.inputTokens += inputTokens;
      phaseRow.cacheReadTokens += cacheReadTokens;
      phaseRow.outputTokens += outputTokens;
      phaseRow.costUsd = roundUsd(phaseRow.costUsd + stepCost);

      const modelRow = modelMap.get(entry.model) || {
        model: entry.model,
        pricingSource,
        invocations: 0,
        inputTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        costUsd: 0,
      };
      modelRow.invocations += 1;
      modelRow.inputTokens += inputTokens;
      modelRow.cacheReadTokens += cacheReadTokens;
      modelRow.outputTokens += outputTokens;
      modelRow.costUsd = roundUsd(modelRow.costUsd + stepCost);
      modelMap.set(entry.model, modelRow);

      if (subRow) {
        subRow.invocations += 1;
        subRow.toolCalls += toolCalls;
        subRow.inputTokens += inputTokens;
        subRow.cacheReadTokens += cacheReadTokens;
        subRow.outputTokens += outputTokens;
        subRow.costUsd = roundUsd(subRow.costUsd + stepCost);
      }
    }

    if (subRow && conversationId) {
      subagentMap.set(conversationId, subRow);
    }
    phaseMap.set(phase, phaseRow);
  }

  report.conversationIds = Array.from(convSet);
  report.byPhase = Array.from(phaseMap.values());
  report.byModel = Array.from(modelMap.values());
  report.subagents = Array.from(subagentMap.values());
  report.generatedAt = new Date().toISOString();

  const totalInput = report.totals.inputTokens + report.totals.cacheReadTokens;
  report.totals.cacheHitRatePct =
    totalInput > 0 ? Math.round((report.totals.cacheReadTokens / totalInput) * 10_000) / 100 : 0;

  return {
    lastTsMs: Number.isFinite(lastTsMs) ? lastTsMs : cursorState.lastTsMs ?? null,
    pendingRework,
  };
}

function processTranscriptRecursive({
  transcriptPath,
  conversationId,
  brainRoot,
  report,
  phase,
  pricing,
  cursors,
  isSubagent,
  visited,
}) {
  if (!(transcriptPath && existsSync(transcriptPath)) || visited.has(conversationId)) {
    return false;
  }
  visited.add(conversationId);

  const convCursor = cursors[conversationId] || { lastStepIndex: -1, lastTsMs: null, pendingRework: false };
  const allEntries = readTranscriptEntries(transcriptPath);
  const newEntries = allEntries.filter(
    (entry) => typeof entry.step_index === "number" && entry.step_index > convCursor.lastStepIndex,
  );

  let changed = false;
  if (newEntries.length > 0) {
    const nextCursor = accumulateStepsIntoReport(
      report,
      newEntries,
      phase,
      pricing,
      conversationId,
      convCursor,
      isSubagent,
    );
    const maxStepIndex = Math.max(...newEntries.map((entry) => entry.step_index));
    cursors[conversationId] = {
      lastStepIndex: maxStepIndex,
      lastTsMs: nextCursor.lastTsMs,
      pendingRework: nextCursor.pendingRework,
    };
    changed = true;
  }

  const childIds = discoverChildIdsFromEntries(allEntries, conversationId, brainRoot);
  for (const childId of childIds) {
    const childTranscriptPath = join(brainRoot, childId, ".system_generated", "logs", "transcript.jsonl");
    const childChanged = processTranscriptRecursive({
      transcriptPath: childTranscriptPath,
      conversationId: childId,
      brainRoot,
      report,
      phase,
      pricing,
      cursors,
      isSubagent: true,
      visited,
    });
    if (childChanged) {
      changed = true;
    }
  }

  return changed;
}

function finalizeDerivedMetrics(report, specDir, workspaceDir, projectConfig, pricing) {
  const limitUsd = Number(report.budget.limitUsd || 0);
  const spentUsd = Number(report.totals.costUsd || 0);
  const utilizationPct = limitUsd > 0 ? Math.round((spentUsd / limitUsd) * 10_000) / 100 : 0;

  report.budget.spentUsd = spentUsd;
  report.budget.utilizationPct = utilizationPct;
  if (utilizationPct >= Number(report.budget.hardStopPct || 100)) {
    report.budget.status = "exceeded";
  } else if (utilizationPct >= Number(report.budget.softWarnPct || 75)) {
    report.budget.status = "warning";
  } else {
    report.budget.status = "within_budget";
  }

  if (specDir) {
    const allowedScopes = Array.isArray(projectConfig?.bdd?.scopes) ? projectConfig.bdd.scopes : [];
    const featureSummary = inspectFeatureFiles(specDir, allowedScopes, report.specId);
    const pwResults = parsePlaywrightResults(workspaceDir, projectConfig, report.specId, specDir);

    const totalScenarios = featureSummary.totalScenarios;
    const passedScenarios = pwResults.hasResults ? pwResults.passedScenarios : null;
    const failedScenarios = pwResults.hasResults ? pwResults.failedScenarios : null;
    const skippedScenarios = pwResults.hasResults ? pwResults.skippedScenarios : null;
    const unexecutedScenarios = pwResults.hasResults
      ? Math.max(0, totalScenarios - pwResults.executedScenarios)
      : null;

    report.scenarioMetrics = {
      totalScenarios,
      executedScenarios: pwResults.executedScenarios,
      passedScenarios,
      failedScenarios,
      skippedScenarios,
      unexecutedScenarios,
      costPerScenarioUsd: totalScenarios > 0 ? roundUsd(spentUsd / totalScenarios) : null,
      costPerPassingScenarioUsd:
        passedScenarios !== null && passedScenarios > 0 ? roundUsd(spentUsd / passedScenarios) : null,
      contractCoverage: {
        hasHappyPath: featureSummary.hasHappyPath,
        negativeTagsFound: featureSummary.negativeTagsFound,
        missingScopeTags: featureSummary.missingScopeTags.length,
        missingSpecTags: featureSummary.missingSpecTags.length,
      },
    };
  }

  report.efficiencyHints = buildEfficiencyHints(report, pricing);
}

function resolveBrainRootFromTranscript(transcriptPath) {
  if (!transcriptPath) {
    return "";
  }
  // Expected shape: <brainRoot>/<conversationId>/.system_generated/logs/transcript.jsonl
  const candidate = resolve(dirname(transcriptPath), "..", "..", "..");
  return existsSync(candidate) ? candidate : "";
}

function runCli(cliArgs) {
  const workspaceDir = cliArgs.workspace ? resolve(cliArgs.workspace) : process.cwd();
  const projectConfig = loadProjectConfig(workspaceDir);
  const pricing = loadPricing(import.meta.dirname, projectConfig);
  const specDir = cliArgs.spec
    ? resolve(workspaceDir, cliArgs.spec)
    : findActiveSpec(workspaceDir, projectConfig)?.specDir;

  if (!(specDir && existsSync(specDir))) {
    throw new Error("Could not resolve spec directory. Pass --spec .sdd/project/specs/<ID>-<slug> or activate a spec.");
  }

  const state = readJsonSafe(join(specDir, "state.json"), {});
  const transcriptPath = resolve(workspaceDir, cliArgs.transcript);
  const brainRoot = resolveBrainRootFromTranscript(transcriptPath);

  const report = createEmptyReport({
    specId: state.specId || basename(specDir),
    featureSlug: state.featureSlug || basename(specDir),
    status: state.phase || "SPEC",
    budgetUsd: Number(state.budgetUsd ?? pricing.defaultBudgetUsd ?? 5.0),
    softWarnPct: Number(state.softWarnPct ?? pricing.softWarnPct ?? 75),
    hardStopPct: Number(state.hardStopPct ?? pricing.hardStopPct ?? 100),
  });

  const cursors = {};
  processTranscriptRecursive({
    transcriptPath,
    conversationId: "cli-root",
    brainRoot,
    report,
    phase: state.phase || "SPEC",
    pricing,
    cursors,
    isSubagent: false,
    visited: new Set(),
  });
  finalizeDerivedMetrics(report, specDir, workspaceDir, projectConfig, pricing);

  writeJsonSafe(join(specDir, "expense-report.json"), report);
  const mdPath = join(specDir, "expense-report.md");
  writeFileSync(mdPath, renderExpenseMarkdown(report), "utf8");
  upsertExpenseLedgerCsv(workspaceDir, projectConfig?.ledgerFile, report);

  process.stdout.write(
    `Updated ${mdPath} (spend: $${report.totals.costUsd.toFixed(4)}, invocations: ${report.totals.modelInvocations})\n`,
  );
}

function runHook() {
  const input = readStdinJson();
  const hookEventName = String(input.hookEventName || "");
  const stopOutput = hookEventName === "Stop" ? JSON.stringify({ decision: "stop" }) : "{}";

  const workspaceDir = resolveWorkspaceDir(input);
  const projectConfig = loadProjectConfig(workspaceDir);
  if (!projectConfig) {
    process.stdout.write(`${stopOutput}\n`);
    return;
  }

  const transcriptPath = typeof input.transcriptPath === "string" ? input.transcriptPath : "";
  if (!(transcriptPath && existsSync(transcriptPath))) {
    process.stdout.write(`${stopOutput}\n`);
    return;
  }

  const artifactDir = typeof input.artifactDirectoryPath === "string" ? input.artifactDirectoryPath : "";
  const conversationId = String(input.conversationId || "default");
  const pricing = loadPricing(import.meta.dirname, projectConfig);
  const brainRoot = resolveBrainRootFromTranscript(transcriptPath);

  const cursorPath = artifactDir ? join(artifactDir, "scratch", ".expense_cursor.json") : "";
  const cursors = cursorPath ? readJsonSafe(cursorPath, {}) : {};

  const activeSpec = findActiveSpec(workspaceDir, projectConfig);
  let targetReportPath = "";
  if (activeSpec) {
    targetReportPath = join(activeSpec.specDir, "expense-report.json");
  } else if (artifactDir) {
    targetReportPath = join(artifactDir, "scratch", "expense-report.json");
  }

  if (!targetReportPath) {
    process.stdout.write(`${stopOutput}\n`);
    return;
  }

  const state = activeSpec?.state || {};
  const existingReport = readJsonSafe(targetReportPath, null);
  const report =
    existingReport ||
    createEmptyReport({
      specId: state.specId || "UNASSIGNED",
      featureSlug: state.featureSlug || "session",
      status: state.phase || "UNASSIGNED",
      budgetUsd: Number(state.budgetUsd ?? pricing.defaultBudgetUsd ?? 5.0),
      softWarnPct: Number(state.softWarnPct ?? pricing.softWarnPct ?? 75),
      hardStopPct: Number(state.hardStopPct ?? pricing.hardStopPct ?? 100),
    });

  report.status = state.phase || report.status;
  report.budget.limitUsd = Number(state.budgetUsd ?? report.budget.limitUsd ?? 5.0);
  report.budget.softWarnPct = Number(state.softWarnPct ?? report.budget.softWarnPct ?? 75);
  report.budget.hardStopPct = Number(state.hardStopPct ?? report.budget.hardStopPct ?? 100);

  const changed = processTranscriptRecursive({
    transcriptPath,
    conversationId,
    brainRoot,
    report,
    phase: state.phase || "UNASSIGNED",
    pricing,
    cursors,
    isSubagent: false,
    visited: new Set(),
  });

  if (changed || (activeSpec && hookEventName === "Stop" && existsSync(targetReportPath))) {
    finalizeDerivedMetrics(report, activeSpec?.specDir || null, workspaceDir, projectConfig, pricing);
    writeJsonSafe(targetReportPath, report);

    if (activeSpec) {
      writeFileSync(join(activeSpec.specDir, "expense-report.md"), renderExpenseMarkdown(report), "utf8");
      upsertExpenseLedgerCsv(workspaceDir, projectConfig.ledgerFile, report);
    }

    if (cursorPath) {
      writeJsonSafe(cursorPath, cursors);
    }
  }

  process.stdout.write(`${stopOutput}\n`);
}

const cliArgs = parseArgs(process.argv.slice(2));
if (cliArgs.transcript) {
  runCli(cliArgs);
} else {
  runHook();
}
