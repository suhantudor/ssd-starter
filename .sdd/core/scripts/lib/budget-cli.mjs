import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import {
  calculateTokenCost,
  computePeriodSpend,
  formatCurrency,
  listAllSpecs,
  loadBudgetConfig,
  loadPricing,
  readJsonSafe,
  recordPeriodSpend,
  removeExpenseLedgerCsvRow,
  renderExpenseMarkdown,
  resolveAdhocExpensePath,
  resolveGlobalBudget,
  resolveModelRate,
  resolveSpec,
  resolveSpecBudget,
  roundUsd,
  setBudgetBypass,
  setBudgetEntry,
  upsertExpenseLedgerCsv,
  writeJsonSafe,
} from "./sdd-utils.mjs";

const SCRIPTS_DIR = resolve(dirname(import.meta.filename), "..");

function progressBar(spent, limit, width = 12) {
  const ratio = limit > 0 ? Math.min(1, Math.max(0, spent / limit)) : 0;
  const filled = Math.round(ratio * width);
  return `[${"#".repeat(filled)}${"-".repeat(width - filled)}]`;
}

function showBudgets(workspaceDir, config, flags) {
  const budgetConfig = loadBudgetConfig(workspaceDir, config);
  const currency = budgetConfig.currency || "USD";
  const globalBudget = resolveGlobalBudget(workspaceDir, config);
  const allSpecs = listAllSpecs(workspaceDir, config);
  const adhocReport = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
  const adhocSpent = Number(adhocReport?.totals?.costUsd ?? 0);
  const periodSpend = computePeriodSpend(workspaceDir);

  const specItems = allSpecs.map((spec) => {
    const rep = readJsonSafe(join(spec.specDir, "expense-report.json"), null);
    const info = resolveSpecBudget(workspaceDir, config, spec.state.specId, spec.state);
    return {
      specId: spec.state.specId,
      slug: spec.state.featureSlug,
      phase: spec.state.phase,
      spentUsd: Number(rep?.totals?.costUsd ?? 0),
      budgetUsd: info.budgetUsd,
      hardCapBypass: info.hardCapBypass,
      tasks: Array.isArray(rep?.byTask) ? rep.byTask : [],
    };
  });

  const totalSpecsSpent = specItems.reduce((sum, s) => sum + s.spentUsd, 0);
  const globalSpent = totalSpecsSpent + adhocSpent;

  if (flags.json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          currency,
          global: { ...globalBudget, spentUsd: globalSpent },
          adhoc: { ...budgetConfig.adhoc, spentUsd: adhocSpent },
          periods: { ...budgetConfig.periods, spend: periodSpend },
          limits: budgetConfig.limits,
          defaults: budgetConfig.defaults,
          specs: specItems,
        },
        null,
        2,
      )}\n`,
    );
    return;
  }

  const lines = [
    `SDD Budget Overview (${currency})`,
    `Global:  ${progressBar(globalSpent, globalBudget.maxTotalUsd)} ${formatCurrency(globalSpent, currency)} / ${formatCurrency(globalBudget.maxTotalUsd, currency, 2)} (enforce: ${globalBudget.enforce})`,
    `Ad-hoc:  ${progressBar(adhocSpent, budgetConfig.adhoc.warnAtUsd)} ${formatCurrency(adhocSpent, currency)} / ${formatCurrency(budgetConfig.adhoc.warnAtUsd, currency, 2)} notice (enforce: ${budgetConfig.adhoc.enforce})`,
    `Default: Spec ${formatCurrency(budgetConfig.defaults.budgetUsd, currency, 2)} | Task warn ${formatCurrency(budgetConfig.defaults.taskSoftWarnUsd, currency, 2)}`,
  ];

  const pCfg = budgetConfig.periods;
  if (pCfg && (pCfg.dailyUsd || pCfg.weeklyUsd || pCfg.monthlyUsd)) {
    const parts = [];
    if (pCfg.dailyUsd) parts.push(`Day ${formatCurrency(periodSpend.dailyUsd, currency)}/${formatCurrency(pCfg.dailyUsd, currency, 2)}`);
    if (pCfg.weeklyUsd) parts.push(`Week ${formatCurrency(periodSpend.weeklyUsd, currency)}/${formatCurrency(pCfg.weeklyUsd, currency, 2)}`);
    if (pCfg.monthlyUsd) parts.push(`Month ${formatCurrency(periodSpend.monthlyUsd, currency)}/${formatCurrency(pCfg.monthlyUsd, currency, 2)}`);
    lines.push(`Periods: ${parts.join(" | ")} (enforce: ${pCfg.enforce})`);
  }

  const lCfg = budgetConfig.limits;
  if (lCfg && (lCfg.maxTokensPerSpec || lCfg.maxInvocationsPerSpec || lCfg.maxFailedToolCalls || lCfg.maxWallClockMinutes)) {
    const parts = [];
    if (lCfg.maxTokensPerSpec) parts.push(`tokens<=${lCfg.maxTokensPerSpec}`);
    if (lCfg.maxInvocationsPerSpec) parts.push(`inv<=${lCfg.maxInvocationsPerSpec}`);
    if (lCfg.maxFailedToolCalls) parts.push(`fails<=${lCfg.maxFailedToolCalls}`);
    if (lCfg.maxWallClockMinutes) parts.push(`min<=${lCfg.maxWallClockMinutes}`);
    lines.push(`Limits:  ${parts.join(", ")} (enforce: ${lCfg.enforce})`);
  }

  lines.push("", "Specs:");
  for (const s of specItems) {
    const pct = s.budgetUsd > 0 ? (s.spentUsd / s.budgetUsd) * 100 : 0;
    lines.push(
      `  ${s.specId} (${s.slug}, ${s.phase}) ${progressBar(s.spentUsd, s.budgetUsd)} ${formatCurrency(s.spentUsd, currency)} / ${formatCurrency(s.budgetUsd, currency, 2)} (${pct.toFixed(1)}%)${s.hardCapBypass ? " [bypass]" : ""}`,
    );
  }

  process.stdout.write(`${lines.join("\n")}\n`);
}

function recordBudget(workspaceDir, config, flags) {
  const targetRef = typeof flags.spec === "string" ? flags.spec.trim() : "adhoc";
  const model = typeof flags.model === "string" && flags.model.trim() ? flags.model.trim() : "manual";
  const inputTokens = Number(flags.input || 0);
  const cacheReadTokens = Number(flags["cache-read"] || 0);
  const cacheWriteTokens = Number(flags["cache-write"] || 0);
  const outputTokens = Number(flags.output || 0);
  const reasoningTokens = Number(flags.reasoning || 0);
  const toolCalls = Number(flags.tools || 0);
  const failedToolCalls = Number(flags["failed-tools"] || 0);

  const pricing = loadPricing(SCRIPTS_DIR, config, workspaceDir);
  const { rate, pricingSource } = resolveModelRate(model, pricing);
  const cost =
    flags.cost !== undefined && flags.cost !== true
      ? roundUsd(Number(flags.cost))
      : calculateTokenCost(inputTokens, cacheReadTokens, outputTokens, rate, {
          cacheWriteTokens,
          reasoningTokens,
        });

  const isAdhoc = !targetRef || targetRef.toLowerCase() === "adhoc";
  const spec = isAdhoc ? null : resolveSpec(workspaceDir, config, targetRef);
  if (!isAdhoc && !spec) {
    throw new Error(`No spec found matching "${targetRef}". Use --spec adhoc or a valid spec ID.`);
  }

  const budgetCfg = loadBudgetConfig(workspaceDir, config);
  const reportPath = isAdhoc ? resolveAdhocExpensePath(workspaceDir) : join(spec.specDir, "expense-report.json");
  const specBudget = isAdhoc
    ? { budgetUsd: budgetCfg.adhoc.warnAtUsd, softWarnPct: 75, hardStopPct: 100 }
    : resolveSpecBudget(workspaceDir, config, spec.state.specId, spec.state);

  const report = readJsonSafe(reportPath, {
    schemaVersion: "2.0.0",
    scopeType: isAdhoc ? "adhoc" : "spec",
    specId: isAdhoc ? "ADHOC" : spec.state.specId,
    featureSlug: isAdhoc ? "free-form-sessions" : spec.state.featureSlug,
    status: isAdhoc ? "ADHOC" : spec.state.phase || "SPEC",
    conversationIds: [],
    generatedAt: new Date().toISOString(),
    currency: budgetCfg.currency || "USD",
    budget: {
      limitUsd: specBudget.budgetUsd,
      softWarnPct: specBudget.softWarnPct,
      hardStopPct: specBudget.hardStopPct,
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
    byModel: [],
    subagents: [],
    scenarioMetrics: { totalScenarios: 0, executedScenarios: 0 },
    efficiencyHints: [],
  });

  const phase = String(flags.phase || (isAdhoc ? "ADHOC" : spec.state.phase || "SPEC")).toUpperCase();
  const taskId = String(flags.task || (isAdhoc ? "FREE_FORM" : spec.state.activeTask || "UNASSIGNED")).toUpperCase();

  report.totals.modelInvocations = Number(report.totals.modelInvocations || 0) + 1;
  report.totals.toolCalls = Number(report.totals.toolCalls || 0) + toolCalls;
  report.totals.failedToolCalls = Number(report.totals.failedToolCalls || 0) + failedToolCalls;
  report.totals.inputTokens = Number(report.totals.inputTokens || 0) + inputTokens;
  report.totals.cacheReadTokens = Number(report.totals.cacheReadTokens || 0) + cacheReadTokens;
  if (cacheWriteTokens > 0) {
    report.totals.cacheWriteTokens = Number(report.totals.cacheWriteTokens || 0) + cacheWriteTokens;
  }
  report.totals.outputTokens = Number(report.totals.outputTokens || 0) + outputTokens;
  if (reasoningTokens > 0) {
    report.totals.reasoningTokens = Number(report.totals.reasoningTokens || 0) + reasoningTokens;
  }
  report.totals.costUsd = roundUsd(Number(report.totals.costUsd || 0) + cost);

  const upsertRow = (arr, keyField, keyVal, defaults) => {
    const existing = arr.find((r) => String(r[keyField]).toUpperCase() === String(keyVal).toUpperCase());
    if (existing) return existing;
    const row = { [keyField]: keyVal, ...defaults };
    arr.push(row);
    return row;
  };

  report.byPhase = Array.isArray(report.byPhase) ? report.byPhase : [];
  const pRow = upsertRow(report.byPhase, "phase", phase, {
    invocations: 0,
    toolCalls: 0,
    failedToolCalls: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    durationSeconds: 0,
    costUsd: 0,
  });
  pRow.invocations += 1;
  pRow.toolCalls += toolCalls;
  pRow.failedToolCalls += failedToolCalls;
  pRow.inputTokens += inputTokens;
  pRow.cacheReadTokens += cacheReadTokens;
  pRow.outputTokens += outputTokens;
  pRow.costUsd = roundUsd(Number(pRow.costUsd || 0) + cost);

  report.byTask = Array.isArray(report.byTask) ? report.byTask : [];
  const tRow = upsertRow(report.byTask, "taskId", taskId, {
    invocations: 0,
    toolCalls: 0,
    failedToolCalls: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    costUsd: 0,
  });
  tRow.invocations += 1;
  tRow.toolCalls += toolCalls;
  tRow.failedToolCalls += failedToolCalls;
  tRow.inputTokens += inputTokens;
  tRow.cacheReadTokens += cacheReadTokens;
  tRow.outputTokens += outputTokens;
  tRow.costUsd = roundUsd(Number(tRow.costUsd || 0) + cost);

  report.byModel = Array.isArray(report.byModel) ? report.byModel : [];
  const mRow = upsertRow(report.byModel, "model", model, {
    pricingSource: flags.cost !== undefined ? "manual_override" : pricingSource,
    invocations: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    costUsd: 0,
  });
  mRow.invocations += 1;
  mRow.inputTokens += inputTokens;
  mRow.cacheReadTokens += cacheReadTokens;
  mRow.outputTokens += outputTokens;
  mRow.costUsd = roundUsd(Number(mRow.costUsd || 0) + cost);

  const totalInput = report.totals.inputTokens + report.totals.cacheReadTokens;
  report.totals.cacheHitRatePct =
    totalInput > 0 ? Math.round((report.totals.cacheReadTokens / totalInput) * 10_000) / 100 : 0;
  report.budget.limitUsd = specBudget.budgetUsd;
  report.budget.spentUsd = report.totals.costUsd;
  report.budget.utilizationPct =
    specBudget.budgetUsd > 0 ? Math.round((report.totals.costUsd / specBudget.budgetUsd) * 10_000) / 100 : 0;
  report.generatedAt = new Date().toISOString();

  writeJsonSafe(reportPath, report);
  if (!isAdhoc) {
    writeFileSync(join(spec.specDir, "expense-report.md"), renderExpenseMarkdown(report), "utf8");
  }
  upsertExpenseLedgerCsv(workspaceDir, config.ledgerFile, report);
  if (cost > 0) {
    recordPeriodSpend(workspaceDir, cost);
  }

  if (flags.json) {
    process.stdout.write(`${JSON.stringify({ target: report.specId, model, costUsd: cost, totalCostUsd: report.totals.costUsd }, null, 2)}\n`);
    return;
  }
  process.stdout.write(
    `Recorded ${formatCurrency(cost, budgetCfg.currency)} on ${report.specId} (${phase}/${taskId}, model=${model}). Total: ${formatCurrency(report.totals.costUsd, budgetCfg.currency)}\n`,
  );
}

function reportBudget(workspaceDir, config, target, flags) {
  let report = null;
  let label = "";

  if (!target || target.toLowerCase() === "adhoc") {
    report = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
    label = "ADHOC (Free-Form sessions)";
  } else {
    const spec = resolveSpec(workspaceDir, config, target);
    if (!spec) {
      throw new Error(`No spec found matching "${target}".`);
    }
    report = readJsonSafe(join(spec.specDir, "expense-report.json"), null);
    label = `${spec.state.specId} (${spec.state.featureSlug})`;
  }

  if (!report) {
    process.stdout.write(`No expense report recorded yet for ${label}.\n`);
    return;
  }

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  const currency = report.currency || loadBudgetConfig(workspaceDir, config).currency || "USD";
  const lines = [
    `Budget Report — ${label}`,
    `Spend: ${formatCurrency(report.totals?.costUsd ?? 0, currency)} / ${formatCurrency(report.budget?.limitUsd ?? 0, currency, 2)} (${Number(report.budget?.utilizationPct ?? 0).toFixed(1)}%)`,
    `Cache Hit: ${Number(report.totals?.cacheHitRatePct ?? 0).toFixed(1)}% | Rework: ${formatCurrency(report.totals?.reworkCostUsd ?? 0, currency)} | Subagents: ${formatCurrency(report.totals?.subagentCostUsd ?? 0, currency)}`,
  ];

  if (Array.isArray(report.byPhase) && report.byPhase.length > 0) {
    lines.push("", "By Phase:");
    for (const p of report.byPhase) {
      lines.push(`  - ${p.phase}: ${p.invocations} inv, ${formatCurrency(p.costUsd || 0, currency)}`);
    }
  }
  if (Array.isArray(report.byTask) && report.byTask.length > 0) {
    lines.push("", "By Task:");
    for (const t of report.byTask) {
      lines.push(`  - ${t.taskId}: ${t.invocations} inv, ${formatCurrency(t.costUsd || 0, currency)}`);
    }
  }
  if (Array.isArray(report.byModel) && report.byModel.length > 0) {
    lines.push("", "By Model:");
    for (const m of report.byModel) {
      lines.push(`  - ${m.model}: ${m.invocations} inv, ${formatCurrency(m.costUsd || 0, currency)}`);
    }
  }
  if (Array.isArray(report.efficiencyHints) && report.efficiencyHints.length > 0) {
    lines.push("", "Efficiency Hints:");
    for (const h of report.efficiencyHints) {
      lines.push(`  - ${h}`);
    }
  }

  process.stdout.write(`${lines.join("\n")}\n`);
}

export function runBudget(workspaceDir, config, args, flags) {
  const sub = String(args[0] || "show").toLowerCase();

  if (sub === "show") {
    showBudgets(workspaceDir, config, flags);
    return;
  }

  if (sub === "set") {
    const target = args[1];
    const amount = args[2];
    if (!(target && amount !== undefined)) {
      throw new Error("Usage: sdd budget set <global|default|adhoc|SPEC-ID> <usd>");
    }
    const updated = setBudgetEntry(workspaceDir, config, target, amount);
    const currency = loadBudgetConfig(workspaceDir, config).currency || "USD";
    process.stdout.write(`Updated ${updated.target} -> ${formatCurrency(updated.budgetUsd, currency, 2)}\n`);
    return;
  }

  if (sub === "bypass") {
    const target = args[1];
    const rawState = String(args[2] || "").toLowerCase();
    if (!target || !["on", "off", "true", "false"].includes(rawState)) {
      throw new Error("Usage: sdd budget bypass <SPEC-ID> <on|off>");
    }
    const enabled = rawState === "on" || rawState === "true";
    const updated = setBudgetBypass(workspaceDir, config, target, enabled);
    process.stdout.write(`Set hardCapBypass for ${updated.target} -> ${updated.hardCapBypass}\n`);
    return;
  }

  if (sub === "report") {
    reportBudget(workspaceDir, config, args[1], flags);
    return;
  }

  if (sub === "record") {
    recordBudget(workspaceDir, config, flags);
    return;
  }

  if (sub === "reset-adhoc") {
    const adhocPath = resolveAdhocExpensePath(workspaceDir);
    if (existsSync(adhocPath)) {
      unlinkSync(adhocPath);
    }
    removeExpenseLedgerCsvRow(workspaceDir, config.ledgerFile, "ADHOC");
    process.stdout.write("Reset ad-hoc spend tracker.\n");
    return;
  }

  throw new Error(`Unknown budget subcommand "${sub}". Available: show, set, report, record, bypass, reset-adhoc`);
}
