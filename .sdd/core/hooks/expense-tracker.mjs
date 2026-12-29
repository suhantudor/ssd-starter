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
  recordPeriodSpend,
  renderExpenseMarkdown,
  resolveAdhocBudget,
  resolveAdhocExpensePath,
  resolveConversationFocus,
  resolveModelRate,
  resolveSpec,
  resolveSpecBudget,
  resolveWorkspaceDir,
  roundUsd,
  upsertExpenseLedgerCsv,
  writeJsonSafe,
} from "../scripts/lib/sdd-utils.mjs";
import { normalizeTranscriptEntry } from "../scripts/lib/telemetry-adapters.mjs";

const SCRIPTS_DIR = resolve(import.meta.dirname, "..", "scripts");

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
    } else if (token === "--task" && argv[i + 1]) {
      args.task = argv[i + 1];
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

function createEmptyReport({
  specId,
  featureSlug,
  status,
  budgetUsd,
  softWarnPct,
  hardStopPct,
  scopeType = "spec",
}) {
  return {
    schemaVersion: "2.0.0",
    scopeType,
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
    byTask: [],
    byChange: [],
    byConversation: [],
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

const SUBAGENT_CREATED_MARKER = "Created the following subagent:";
const SUBAGENT_CONV_ID_RE = /"conversationId"\s*:\s*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|conv-[a-zA-Z0-9_-]+)"/g;

function discoverChildIdsFromEntries(entries, selfConvId, brainRoot) {
  if (!(brainRoot && existsSync(brainRoot))) {
    return [];
  }
  const found = new Set();
  const maybeAdd = (candidate) => {
    if (!candidate || candidate === selfConvId) {
      return;
    }
    const childTranscript = join(brainRoot, candidate, ".system_generated", "logs", "transcript.jsonl");
    if (existsSync(childTranscript)) {
      found.add(candidate);
    }
  };

  for (const entry of entries) {
    if (Array.isArray(entry.tool_calls)) {
      for (const tc of entry.tool_calls) {
        if (!(tc && typeof tc === "object")) {
          continue;
        }
        const name = String(tc.name || "");
        if (!name.includes("invoke_subagent")) {
          continue;
        }
        maybeAdd(tc.conversationId);
        maybeAdd(tc.result?.conversationId);
        maybeAdd(tc.output?.conversationId);
        const matches = JSON.stringify(tc).match(CHILD_ID_RE);
        if (matches) {
          for (const candidate of matches) {
            maybeAdd(candidate);
          }
        }
      }
    }

    if (typeof entry.content === "string") {
      const markerIdx = entry.content.indexOf(SUBAGENT_CREATED_MARKER);
      if (markerIdx !== -1) {
        const sub = entry.content.slice(markerIdx);
        for (const match of sub.matchAll(SUBAGENT_CONV_ID_RE)) {
          maybeAdd(match[1]);
        }
      }
    }
  }
  return Array.from(found);
}

function accumulateStepsIntoReport(
  report,
  entries,
  phase,
  taskId,
  changeId,
  pricing,
  conversationId,
  cursorState,
  isSubagent,
) {
  const phaseMap = new Map((report.byPhase || []).map((row) => [row.phase, { ...row }]));
  const taskMap = new Map((report.byTask || []).map((row) => [row.taskId, { ...row }]));
  const changeMap = new Map(
    (report.byChange || []).map((row) => [String(row.changeId || row.changeNumber || "").toUpperCase(), { ...row }]),
  );
  const conversationMap = new Map(
    (report.byConversation || []).map((row) => [String(row.conversationId || ""), { ...row }]),
  );
  const modelMap = new Map((report.byModel || []).map((row) => [row.model, { ...row }]));
  const subagentMap = new Map((report.subagents || []).map((row) => [row.conversationId, { ...row }]));
  const convSet = new Set(report.conversationIds || []);
  if (conversationId) {
    convSet.add(conversationId);
  }

  let lastTsMs = typeof cursorState.lastTsMs === "number" ? cursorState.lastTsMs : Number.NaN;
  let pendingRework = Boolean(cursorState.pendingRework);
  let periodDeltaUsd = 0;
  const effectiveTaskId = taskId || "UNASSIGNED";

  for (const entry of entries) {
    const norm = normalizeTranscriptEntry(entry);
    const stepTsMs = norm.createdAt ? Date.parse(norm.createdAt) : Number.NaN;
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

    const taskRow = taskMap.get(effectiveTaskId) || {
      taskId: effectiveTaskId,
      invocations: 0,
      toolCalls: 0,
      failedToolCalls: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    };

    const normalizedChangeId = changeId ? String(changeId).toUpperCase() : "";
    const changeRow = normalizedChangeId
      ? changeMap.get(normalizedChangeId) || {
          changeId: normalizedChangeId,
          changeNumber: Number(normalizedChangeId.replace(/^CHANGE[-_#]?/, "")) || null,
          invocations: 0,
          toolCalls: 0,
          failedToolCalls: 0,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          costUsd: 0,
        }
      : null;

    const conversationKey = String(conversationId || "");
    const conversationRow = conversationKey
      ? conversationMap.get(conversationKey) || {
          conversationId: conversationKey,
          scopeType: report.scopeType || "spec",
          invocations: 0,
          toolCalls: 0,
          failedToolCalls: 0,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          costUsd: 0,
        }
      : null;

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

    if (norm.failedToolCall) {
      report.totals.failedToolCalls += 1;
      phaseRow.failedToolCalls += 1;
      taskRow.failedToolCalls += 1;
      if (changeRow) {
        changeRow.failedToolCalls += 1;
      }
      if (conversationRow) {
        conversationRow.failedToolCalls += 1;
      }
      if (subRow) {
        subRow.failedToolCalls += 1;
      }
      pendingRework = true;
    }

    if (typeof norm.model === "string" && norm.model.length > 0) {
      const inputTokens = norm.inputTokens;
      const cacheReadTokens = norm.cacheReadTokens;
      const cacheWriteTokens = norm.cacheWriteTokens;
      const outputTokens = norm.outputTokens;
      const reasoningTokens = norm.reasoningTokens;
      const toolCalls = norm.toolCalls;

      const { rate, pricingSource } = resolveModelRate(norm.model, pricing);
      const stepCost = calculateTokenCost(inputTokens, cacheReadTokens, outputTokens, rate, {
        cacheWriteTokens,
        reasoningTokens,
      });

      report.totals.modelInvocations += 1;
      report.totals.toolCalls += toolCalls;
      report.totals.inputTokens += inputTokens;
      report.totals.cacheReadTokens += cacheReadTokens;
      if (cacheWriteTokens > 0) {
        report.totals.cacheWriteTokens = Number(report.totals.cacheWriteTokens || 0) + cacheWriteTokens;
      }
      report.totals.outputTokens += outputTokens;
      if (reasoningTokens > 0) {
        report.totals.reasoningTokens = Number(report.totals.reasoningTokens || 0) + reasoningTokens;
      }
      report.totals.costUsd = roundUsd(report.totals.costUsd + stepCost);
      periodDeltaUsd += stepCost;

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

      taskRow.invocations += 1;
      taskRow.toolCalls += toolCalls;
      taskRow.inputTokens += inputTokens;
      taskRow.cacheReadTokens += cacheReadTokens;
      taskRow.outputTokens += outputTokens;
      taskRow.costUsd = roundUsd(taskRow.costUsd + stepCost);

      if (changeRow) {
        changeRow.invocations += 1;
        changeRow.toolCalls += toolCalls;
        changeRow.inputTokens += inputTokens;
        changeRow.cacheReadTokens += cacheReadTokens;
        changeRow.outputTokens += outputTokens;
        changeRow.costUsd = roundUsd(changeRow.costUsd + stepCost);
      }

      if (conversationRow) {
        conversationRow.invocations += 1;
        conversationRow.toolCalls += toolCalls;
        conversationRow.inputTokens += inputTokens;
        conversationRow.cacheReadTokens += cacheReadTokens;
        conversationRow.outputTokens += outputTokens;
        conversationRow.costUsd = roundUsd(conversationRow.costUsd + stepCost);
      }

      const modelRow = modelMap.get(norm.model) || {
        model: norm.model,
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
      modelMap.set(norm.model, modelRow);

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
    taskMap.set(effectiveTaskId, taskRow);
    if (changeRow && normalizedChangeId) {
      changeMap.set(normalizedChangeId, changeRow);
    }
    if (conversationRow && conversationKey) {
      conversationMap.set(conversationKey, conversationRow);
    }
  }

  report.conversationIds = Array.from(convSet);
  report.byPhase = Array.from(phaseMap.values());
  report.byTask = Array.from(taskMap.values());
  report.byChange = Array.from(changeMap.values());
  report.byConversation = Array.from(conversationMap.values());
  report.byModel = Array.from(modelMap.values());
  report.subagents = Array.from(subagentMap.values());
  report.generatedAt = new Date().toISOString();

  const totalInput = report.totals.inputTokens + report.totals.cacheReadTokens;
  report.totals.cacheHitRatePct =
    totalInput > 0 ? Math.round((report.totals.cacheReadTokens / totalInput) * 10_000) / 100 : 0;

  return {
    lastTsMs: Number.isFinite(lastTsMs) ? lastTsMs : cursorState.lastTsMs ?? null,
    pendingRework,
    periodDeltaUsd,
  };
}

function processTranscriptRecursive({
  transcriptPath,
  conversationId,
  brainRoot,
  report,
  phase,
  taskId,
  changeId,
  pricing,
  cursors,
  isSubagent,
  visited,
}) {
  if (!(transcriptPath && existsSync(transcriptPath)) || visited.has(conversationId)) {
    return false;
  }
  visited.add(conversationId);

  const convCursor = cursors[conversationId] || {
    lastStepIndex: -1,
    lastEntryCount: 0,
    lastTsMs: null,
    pendingRework: false,
  };
  const allEntries = readTranscriptEntries(transcriptPath);
  const newEntries =
    typeof convCursor.lastEntryCount === "number"
      ? allEntries.slice(allEntries.length >= convCursor.lastEntryCount ? convCursor.lastEntryCount : 0)
      : allEntries.filter(
          (entry) => typeof entry.step_index === "number" && entry.step_index > convCursor.lastStepIndex,
        );

  let changed = false;
  if (newEntries.length > 0) {
    const nextCursor = accumulateStepsIntoReport(
      report,
      newEntries,
      phase,
      taskId,
      changeId,
      pricing,
      conversationId,
      convCursor,
      isSubagent,
    );
    const numericSteps = newEntries
      .map((entry) => entry.step_index)
      .filter((step) => typeof step === "number");
    const maxStepIndex =
      numericSteps.length > 0 ? Math.max(convCursor.lastStepIndex ?? -1, ...numericSteps) : convCursor.lastStepIndex ?? -1;
    cursors[conversationId] = {
      lastStepIndex: maxStepIndex,
      lastEntryCount: allEntries.length,
      lastTsMs: nextCursor.lastTsMs,
      pendingRework: nextCursor.pendingRework,
    };
    changed = true;
  } else if (typeof convCursor.lastEntryCount !== "number") {
    cursors[conversationId] = {
      ...convCursor,
      lastEntryCount: allEntries.length,
    };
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
      taskId,
      changeId,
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

function resolveActiveChangeId(state) {
  if (!state || state.approved === true) {
    return null;
  }
  const history = Array.isArray(state.changeHistory) ? state.changeHistory : [];
  const last = history[history.length - 1];
  if (last && (last.number != null || last.changeNumber != null)) {
    return `CHANGE-${last.number ?? last.changeNumber}`;
  }
  return null;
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

  if (specDir && report.scopeType === "spec") {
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
  const candidate = resolve(dirname(transcriptPath), "..", "..", "..");
  return existsSync(candidate) ? candidate : "";
}

function runCli(cliArgs) {
  const workspaceDir = cliArgs.workspace ? resolve(cliArgs.workspace) : process.cwd();
  const projectConfig = loadProjectConfig(workspaceDir);
  const pricing = loadPricing(SCRIPTS_DIR, projectConfig, workspaceDir);
  const resolvedSpec = cliArgs.spec
    ? resolveSpec(workspaceDir, projectConfig, cliArgs.spec)
    : findActiveSpec(workspaceDir, projectConfig);
  const specDir = resolvedSpec?.specDir || (cliArgs.spec ? resolve(workspaceDir, cliArgs.spec) : "");

  if (!(specDir && existsSync(specDir))) {
    throw new Error("Could not resolve spec directory. Pass --spec <ID-or-path> or focus/activate a spec.");
  }

  const state = readJsonSafe(join(specDir, "state.json"), {});
  const transcriptPath = resolve(workspaceDir, cliArgs.transcript);
  const brainRoot = resolveBrainRootFromTranscript(transcriptPath);

  const resolvedBudget = resolveSpecBudget(workspaceDir, projectConfig, state.specId, state);
  const report = createEmptyReport({
    specId: state.specId || basename(specDir),
    featureSlug: state.featureSlug || basename(specDir),
    status: state.phase || "SPEC",
    budgetUsd: resolvedBudget.budgetUsd,
    softWarnPct: resolvedBudget.softWarnPct,
    hardStopPct: resolvedBudget.hardStopPct,
    scopeType: "spec",
  });

  const cursors = {};
  processTranscriptRecursive({
    transcriptPath,
    conversationId: "cli-root",
    brainRoot,
    report,
    phase: state.phase || "SPEC",
    taskId: cliArgs.task || state.activeTask || "UNASSIGNED",
    changeId: resolveActiveChangeId(state),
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
  const pricing = loadPricing(SCRIPTS_DIR, projectConfig, workspaceDir);
  const brainRoot = resolveBrainRootFromTranscript(transcriptPath);

  const cursorPath = artifactDir ? join(artifactDir, "scratch", ".expense_cursor.json") : "";
  const cursors = cursorPath ? readJsonSafe(cursorPath, {}) : {};

  const focus = resolveConversationFocus(workspaceDir, projectConfig, { conversationId, artifactDir });

  if (focus.mode === "spec" && focus.spec) {
    const { specDir, state } = focus.spec;
    const targetReportPath = join(specDir, "expense-report.json");
    const resolvedBudget = resolveSpecBudget(workspaceDir, projectConfig, state.specId, state);
    const report =
      readJsonSafe(targetReportPath, null) ||
      createEmptyReport({
        specId: state.specId,
        featureSlug: state.featureSlug,
        status: state.phase || "SPEC",
        budgetUsd: resolvedBudget.budgetUsd,
        softWarnPct: resolvedBudget.softWarnPct,
        hardStopPct: resolvedBudget.hardStopPct,
        scopeType: "spec",
      });

    report.scopeType = "spec";
    report.status = state.phase || report.status;
    report.budget.limitUsd = resolvedBudget.budgetUsd;
    report.budget.softWarnPct = resolvedBudget.softWarnPct;
    report.budget.hardStopPct = resolvedBudget.hardStopPct;

    const prevCost = Number(report.totals.costUsd || 0);
    const changed = processTranscriptRecursive({
      transcriptPath,
      conversationId,
      brainRoot,
      report,
      phase: state.phase || "SPEC",
      taskId: focus.taskId || state.activeTask || "UNASSIGNED",
      changeId: resolveActiveChangeId(state),
      pricing,
      cursors,
      isSubagent: false,
      visited: new Set(),
    });
    const deltaCost = Number(report.totals.costUsd || 0) - prevCost;
    if (deltaCost > 0) {
      recordPeriodSpend(workspaceDir, deltaCost);
    }

    if (changed || (hookEventName === "Stop" && existsSync(targetReportPath))) {
      finalizeDerivedMetrics(report, specDir, workspaceDir, projectConfig, pricing);
      writeJsonSafe(targetReportPath, report);
      writeFileSync(join(specDir, "expense-report.md"), renderExpenseMarkdown(report), "utf8");
      upsertExpenseLedgerCsv(workspaceDir, projectConfig.ledgerFile, report);
      if (cursorPath) {
        writeJsonSafe(cursorPath, cursors);
      }
    }
  } else {
    const adhocBudget = resolveAdhocBudget(workspaceDir, projectConfig);
    if (adhocBudget.trackSpend !== false) {
      const adhocPath = resolveAdhocExpensePath(workspaceDir);
      const adhocReport =
        readJsonSafe(adhocPath, null) ||
        createEmptyReport({
          specId: "ADHOC",
          featureSlug: "free-form-sessions",
          status: "ADHOC",
          budgetUsd: adhocBudget.warnAtUsd,
          softWarnPct: 75,
          hardStopPct: 100,
          scopeType: "adhoc",
        });
      adhocReport.budget.limitUsd = adhocBudget.warnAtUsd;
      adhocReport.scopeType = "adhoc";

      const prevAdhocCost = Number(adhocReport.totals.costUsd || 0);
      const changed = processTranscriptRecursive({
        transcriptPath,
        conversationId,
        brainRoot,
        report: adhocReport,
        phase: "ADHOC",
        taskId: "FREE_FORM",
        changeId: null,
        pricing,
        cursors,
        isSubagent: false,
        visited: new Set(),
      });
      const deltaAdhocCost = Number(adhocReport.totals.costUsd || 0) - prevAdhocCost;
      if (deltaAdhocCost > 0) {
        recordPeriodSpend(workspaceDir, deltaAdhocCost);
      }

      if (changed) {
        finalizeDerivedMetrics(adhocReport, null, workspaceDir, projectConfig, pricing);
        writeJsonSafe(adhocPath, adhocReport);
        upsertExpenseLedgerCsv(workspaceDir, projectConfig.ledgerFile, adhocReport);
        if (cursorPath) {
          writeJsonSafe(cursorPath, cursors);
        }
      }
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
