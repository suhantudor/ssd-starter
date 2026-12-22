import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";

import {
  listAllSpecs,
  loadBudgetConfig,
  readJsonSafe,
  removeExpenseLedgerCsvRow,
  resolveAdhocExpensePath,
  resolveGlobalBudget,
  resolveSpec,
  resolveSpecBudget,
  setBudgetBypass,
  setBudgetEntry,
} from "./sdd-utils.mjs";

function progressBar(spent, limit, width = 12) {
  const ratio = limit > 0 ? Math.min(1, Math.max(0, spent / limit)) : 0;
  const filled = Math.round(ratio * width);
  return `[${"#".repeat(filled)}${"-".repeat(width - filled)}]`;
}

function showBudgets(workspaceDir, config, flags) {
  const budgetConfig = loadBudgetConfig(workspaceDir, config);
  const globalBudget = resolveGlobalBudget(workspaceDir, config);
  const allSpecs = listAllSpecs(workspaceDir, config);
  const adhocReport = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
  const adhocSpent = Number(adhocReport?.totals?.costUsd ?? 0);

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
          currency: budgetConfig.currency,
          global: { ...globalBudget, spentUsd: globalSpent },
          adhoc: { ...budgetConfig.adhoc, spentUsd: adhocSpent },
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
    `SDD Budget Overview (${budgetConfig.currency})`,
    `Global:  ${progressBar(globalSpent, globalBudget.maxTotalUsd)} $${globalSpent.toFixed(4)} / $${globalBudget.maxTotalUsd.toFixed(2)} (enforce: ${globalBudget.enforce})`,
    `Ad-hoc:  ${progressBar(adhocSpent, budgetConfig.adhoc.warnAtUsd)} $${adhocSpent.toFixed(4)} / $${budgetConfig.adhoc.warnAtUsd.toFixed(2)} notice (enforce: ${budgetConfig.adhoc.enforce})`,
    `Default: Spec $${budgetConfig.defaults.budgetUsd.toFixed(2)} | Task warn $${budgetConfig.defaults.taskSoftWarnUsd.toFixed(2)}`,
    "",
    "Specs:",
  ];

  for (const s of specItems) {
    const pct = s.budgetUsd > 0 ? (s.spentUsd / s.budgetUsd) * 100 : 0;
    lines.push(
      `  ${s.specId} (${s.slug}, ${s.phase}) ${progressBar(s.spentUsd, s.budgetUsd)} $${s.spentUsd.toFixed(4)} / $${s.budgetUsd.toFixed(2)} (${pct.toFixed(1)}%)${s.hardCapBypass ? " [bypass]" : ""}`,
    );
  }

  process.stdout.write(`${lines.join("\n")}\n`);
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

  const lines = [
    `Budget Report — ${label}`,
    `Spend: $${Number(report.totals?.costUsd ?? 0).toFixed(4)} / $${Number(report.budget?.limitUsd ?? 0).toFixed(2)} (${Number(report.budget?.utilizationPct ?? 0).toFixed(1)}%)`,
    `Cache Hit: ${Number(report.totals?.cacheHitRatePct ?? 0).toFixed(1)}% | Rework: $${Number(report.totals?.reworkCostUsd ?? 0).toFixed(4)} | Subagents: $${Number(report.totals?.subagentCostUsd ?? 0).toFixed(4)}`,
  ];

  if (Array.isArray(report.byPhase) && report.byPhase.length > 0) {
    lines.push("", "By Phase:");
    for (const p of report.byPhase) {
      lines.push(`  - ${p.phase}: ${p.invocations} inv, $${Number(p.costUsd || 0).toFixed(4)}`);
    }
  }
  if (Array.isArray(report.byTask) && report.byTask.length > 0) {
    lines.push("", "By Task:");
    for (const t of report.byTask) {
      lines.push(`  - ${t.taskId}: ${t.invocations} inv, $${Number(t.costUsd || 0).toFixed(4)}`);
    }
  }
  if (Array.isArray(report.byModel) && report.byModel.length > 0) {
    lines.push("", "By Model:");
    for (const m of report.byModel) {
      lines.push(`  - ${m.model}: ${m.invocations} inv, $${Number(m.costUsd || 0).toFixed(4)}`);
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
    process.stdout.write(`Updated ${updated.target} -> $${updated.budgetUsd.toFixed(2)}\n`);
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

  if (sub === "reset-adhoc") {
    const adhocPath = resolveAdhocExpensePath(workspaceDir);
    if (existsSync(adhocPath)) {
      unlinkSync(adhocPath);
    }
    removeExpenseLedgerCsvRow(workspaceDir, config.ledgerFile, "ADHOC");
    process.stdout.write("Reset ad-hoc spend tracker.\n");
    return;
  }

  throw new Error(`Unknown budget subcommand "${sub}". Available: show, set, report, bypass, reset-adhoc`);
}
