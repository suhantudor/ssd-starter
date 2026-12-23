import { existsSync, unlinkSync } from "node:fs";
import { basename, join } from "node:path";

import {
  computePeriodSpend,
  formatCurrency,
  listAllSpecs,
  loadBudgetConfig,
  loadProjectConfig,
  readJsonSafe,
  readStdinJson,
  resolveAdhocBudget,
  resolveAdhocExpensePath,
  resolveBudgetFilePath,
  resolveConversationFocus,
  resolveGlobalBudget,
  resolveSpecBudget,
  resolveWorkspaceDir,
  writeJsonSafe,
} from "../scripts/lib/sdd-utils.mjs";

function formatAdvisoryMessage(advisory) {
  if (advisory.reason === "spec_drift_edited") {
    return `SDD Kit Post-Edit Spec Drift Notice (${advisory.specId}): "${advisory.targetPath}" was modified after approval. Review changes and re-run "sdd approve" before continuing implementation.`;
  }
  if (advisory.reason === "spec_drift") {
    return `SDD Kit Spec Drift Advisory (${advisory.specId}): spec.md or scenarios/*.feature changed after approval while editing "${advisory.targetPath}". Review changes and re-run "sdd approve" (advisory mode — continuing).`;
  }
  if (advisory.reason === "unfocused_edit") {
    return `SDD Kit Advisory: "${advisory.targetPath}" was edited while this conversation is in Free-Form mode. If this work belongs to a project spec, ask the user to confirm and bind this session internally (\`sdd focus <ID> --conversation ${advisory.conversationId || "<id>"}\`), or silently mark it ad-hoc (\`sdd focus --adhoc --conversation ${advisory.conversationId || "<id>"}\`) (advisory mode — continuing).`;
  }
  return `SDD Kit Advisory: "${advisory.targetPath}" was edited while focused spec ${advisory.specId} (${advisory.phase}) is unapproved. Draft & approve spec.md + Gherkin scenarios first (advisory mode — continuing).`;
}

function formatFocusPromptMessage(conversationId, specs) {
  const openSpecs = specs.filter((s) => String(s.state?.phase || "").toUpperCase() !== "DONE").slice(0, 6);
  const convFlag = conversationId ? ` --conversation ${conversationId}` : "";
  const hint = openSpecs.length > 0
    ? ` In-progress specs: ${openSpecs.map((s) => `${s.state.specId} (${s.state.phase})`).join(", ")}.`
    : "";
  return `SDD Focus Check: This conversation starts in Free-Form mode (no spec budget enforced).${hint} Decide whether the user's request relates to an existing or new project spec. If it does, ask the user to confirm before substantial edits and bind this session internally (\`node .sdd/core/scripts/sdd.mjs focus <ID>${convFlag}\`, or via \`sdd new\` / \`sdd change\` / \`sdd task start\`). If the request is unrelated or ad-hoc, do not ask — stay in Free-Form mode (or silently run \`node .sdd/core/scripts/sdd.mjs focus --adhoc${convFlag}\`).`;
}

function computeGlobalSpent(workspaceDir, projectConfig) {
  let totalSpentUsd = 0;
  for (const spec of listAllSpecs(workspaceDir, projectConfig)) {
    const specReport = readJsonSafe(join(spec.specDir, "expense-report.json"), null);
    totalSpentUsd += Number(specReport?.totals?.costUsd ?? 0);
  }
  const adhocReport = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
  totalSpentUsd += Number(adhocReport?.totals?.costUsd ?? 0);
  return totalSpentUsd;
}

function main() {
  const input = readStdinJson();
  const workspaceDir = resolveWorkspaceDir(input);
  const projectConfig = loadProjectConfig(workspaceDir);

  if (!projectConfig) {
    process.stdout.write(`${JSON.stringify({ injectSteps: [], terminationBehavior: "" })}\n`);
    return;
  }

  const artifactDir = typeof input.artifactDirectoryPath === "string" ? input.artifactDirectoryPath : "";
  const conversationId = String(input.conversationId || "default");

  const hookStatePath = artifactDir ? join(artifactDir, "scratch", ".hook_state.json") : "";
  const hookState = hookStatePath ? readJsonSafe(hookStatePath, {}) : {};
  const convState = hookState[conversationId] || {};

  const injectSteps = [];
  let terminationBehavior = "";

  if (artifactDir) {
    const advisoryPath = join(artifactDir, "scratch", ".sdd_advisory.json");
    if (existsSync(advisoryPath)) {
      const advisory = readJsonSafe(advisoryPath, null);
      try {
        unlinkSync(advisoryPath);
      } catch {
        // Ignore cleanup failures
      }
      if (advisory) {
        const reasonKey = advisory.reason || "unapproved_spec";
        const advisoryKey = `advisory:${reasonKey}:${advisory.specId}:${advisory.phase}`;
        if (!convState[advisoryKey]) {
          convState[advisoryKey] = advisory.timestamp || new Date().toISOString();
          injectSteps.push({
            systemMessage: {
              systemMessage: formatAdvisoryMessage(advisory),
            },
          });
        }
      }
    }
  }

  const focus = resolveConversationFocus(workspaceDir, projectConfig, { conversationId, artifactDir });
  const budgetFileRel = projectConfig.budgetFile || ".sdd/project/budget.json";
  const allSpecs = listAllSpecs(workspaceDir, projectConfig);
  const fullBudgetCfg = loadBudgetConfig(workspaceDir, projectConfig);
  const currency = fullBudgetCfg.currency || "USD";
  const fmt = (v, d = 4) => formatCurrency(v, currency, d);

  if (focus.mode === "unbound") {
    const requireConfirmation = projectConfig.focus?.requireConfirmation !== false;
    if (requireConfirmation && allSpecs.length > 0 && !convState.focusPrompted) {
      convState.focusPrompted = new Date().toISOString();
      injectSteps.push({
        systemMessage: {
          systemMessage: formatFocusPromptMessage(conversationId, allSpecs),
        },
      });
    }
  }

  if (focus.mode !== "spec") {
    const adhocBudget = resolveAdhocBudget(workspaceDir, projectConfig);
    if (adhocBudget.trackSpend !== false && adhocBudget.warnAtUsd > 0) {
      const adhocReport = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
      const adhocSpent = Number(adhocReport?.totals?.costUsd ?? 0);
      if (adhocSpent >= adhocBudget.warnAtUsd) {
        if (adhocBudget.enforce) {
          terminationBehavior = "terminate";
          injectSteps.push({
            errorMessage: {
              userMessage: `SDD Kit ad-hoc spend cap reached (${fmt(adhocSpent)} / ${fmt(adhocBudget.warnAtUsd, 2)}). Increase adhoc.warnAtUsd or set adhoc.enforce: false in ${budgetFileRel}.`,
            },
          });
        } else {
          const adhocWarnKey = `adhoc_warn:${adhocBudget.warnAtUsd}`;
          if (!convState[adhocWarnKey]) {
            convState[adhocWarnKey] = new Date().toISOString();
            injectSteps.push({
              systemMessage: {
                systemMessage: `SDD Kit Ad-hoc Spend Notice: ${fmt(adhocSpent)} spent in Free-Form sessions (notice threshold: ${fmt(adhocBudget.warnAtUsd, 2)}). No spec budget is affected.`,
              },
            });
          }
        }
      }
    }
  } else if (focus.spec) {
    const { specDir, state } = focus.spec;
    const report = readJsonSafe(join(specDir, "expense-report.json"), null);
    const { budgetUsd, softWarnPct, hardStopPct, hardCapBypass, taskSoftWarnUsd, taskHardCapUsd, phaseCaps } =
      resolveSpecBudget(workspaceDir, projectConfig, state.specId, state);
    const spentUsd = Number(report?.totals?.costUsd ?? 0);
    const utilizationPct = budgetUsd > 0 ? (spentUsd / budgetUsd) * 100 : 0;
    const specsRelDir = projectConfig.specsDir || ".sdd/project/specs";

    if (utilizationPct >= hardStopPct && !hardCapBypass) {
      terminationBehavior = "terminate";
      injectSteps.push({
        errorMessage: {
          userMessage: `SDD Kit budget cap reached for ${state.specId} (${fmt(spentUsd)} / ${fmt(budgetUsd, 2)}). Increase specs.${state.specId}.budgetUsd (or run \`sdd budget set ${state.specId} <usd>\`) in ${budgetFileRel} or update ${specsRelDir}/${basename(specDir)}/state.json to continue.`,
        },
      });
    } else if (utilizationPct >= softWarnPct) {
      const warnKey = `budget_warn:${state.specId}:${softWarnPct}`;
      if (!convState[warnKey]) {
        convState[warnKey] = new Date().toISOString();
        const downgradeHint = projectConfig.routing?.downgradeOnSoftWarn
          ? ` Auto-downgrade advised: switch to routing fast tier (${projectConfig.routing?.BUILD || "fast"}).`
          : "";
        injectSteps.push({
          systemMessage: {
            systemMessage: `SDD Kit Budget Warning (${state.specId}): ${utilizationPct.toFixed(1)}% of budget used (${fmt(spentUsd)} / ${fmt(budgetUsd, 2)}). Consider tightening scope or switching to a lighter model before the ${hardStopPct}% hard cap.${downgradeHint}`,
          },
        });
      }
    }

    if (terminationBehavior !== "terminate" && Array.isArray(report?.byTask)) {
      const activeTaskId = String(focus.taskId || state.activeTask || "").trim();
      if (activeTaskId) {
        const taskRow = report.byTask.find(
          (row) => String(row?.taskId || "").toUpperCase() === activeTaskId.toUpperCase(),
        );
        const taskSpent = Number(taskRow?.costUsd || 0);
        if (taskHardCapUsd && taskSpent >= taskHardCapUsd && !hardCapBypass) {
          terminationBehavior = "terminate";
          injectSteps.push({
            errorMessage: {
              userMessage: `SDD Kit task hard cap reached (${state.specId} / ${activeTaskId}): ${fmt(taskSpent)} / ${fmt(taskHardCapUsd, 2)}.`,
            },
          });
        } else if (taskSoftWarnUsd > 0 && taskSpent >= taskSoftWarnUsd) {
          const taskWarnKey = `task_warn:${state.specId}:${activeTaskId.toUpperCase()}:${taskSoftWarnUsd}`;
          if (!convState[taskWarnKey]) {
            convState[taskWarnKey] = new Date().toISOString();
            injectSteps.push({
              systemMessage: {
                systemMessage: `SDD Kit Task Spend Notice (${state.specId} / ${activeTaskId}): ${fmt(taskSpent)} spent on task ${activeTaskId} (soft threshold: ${fmt(taskSoftWarnUsd, 2)}).`,
              },
            });
          }
        }
      }
    }

    // Per-phase cap check
    if (terminationBehavior !== "terminate" && phaseCaps && typeof phaseCaps === "object" && Array.isArray(report?.byPhase)) {
      const curPhase = String(state.phase || "").toUpperCase();
      const cap = Number(phaseCaps[curPhase] || 0);
      if (cap > 0) {
        const phaseRow = report.byPhase.find((row) => String(row?.phase || "").toUpperCase() === curPhase);
        const phaseSpent = Number(phaseRow?.costUsd || 0);
        if (phaseSpent >= cap) {
          if (!hardCapBypass && fullBudgetCfg.defaults?.enforcePhaseCaps) {
            terminationBehavior = "terminate";
            injectSteps.push({
              errorMessage: {
                userMessage: `SDD Kit phase cap reached (${state.specId} / ${curPhase}): ${fmt(phaseSpent)} / ${fmt(cap, 2)}.`,
              },
            });
          } else {
            const pKey = `phase_warn:${state.specId}:${curPhase}:${cap}`;
            if (!convState[pKey]) {
              convState[pKey] = new Date().toISOString();
              injectSteps.push({
                systemMessage: {
                  systemMessage: `SDD Kit Phase Spend Notice (${state.specId} / ${curPhase}): ${fmt(phaseSpent)} spent (cap: ${fmt(cap, 2)}).`,
                },
              });
            }
          }
        }
      }
    }

    // Non-monetary circuit breakers (tokens, invocations, failed tool calls, wall clock)
    if (terminationBehavior !== "terminate" && report) {
      const limits = fullBudgetCfg.limits;
      const totalTokens =
        Number(report.totals?.inputTokens || 0) +
        Number(report.totals?.cacheReadTokens || 0) +
        Number(report.totals?.cacheWriteTokens || 0) +
        Number(report.totals?.outputTokens || 0) +
        Number(report.totals?.reasoningTokens || 0);
      const checks = [
        { key: "maxTokensPerSpec", val: totalTokens, cap: limits.maxTokensPerSpec, label: "tokens" },
        { key: "maxInvocationsPerSpec", val: Number(report.totals?.modelInvocations || 0), cap: limits.maxInvocationsPerSpec, label: "model invocations" },
        { key: "maxFailedToolCalls", val: Number(report.totals?.failedToolCalls || 0), cap: limits.maxFailedToolCalls, label: "failed tool calls" },
        { key: "maxWallClockMinutes", val: Number(report.totals?.wallClockSeconds || 0) / 60, cap: limits.maxWallClockMinutes, label: "minutes" },
      ];
      for (const c of checks) {
        if (c.cap && c.val >= c.cap) {
          if (limits.enforce && !hardCapBypass) {
            terminationBehavior = "terminate";
            injectSteps.push({
              errorMessage: {
                userMessage: `SDD Kit circuit breaker tripped (${state.specId}): ${c.val} ${c.label} reached limit ${c.cap} (${c.key}).`,
              },
            });
            break;
          }
          const lKey = `limit_warn:${state.specId}:${c.key}:${c.cap}`;
          if (!convState[lKey]) {
            convState[lKey] = new Date().toISOString();
            injectSteps.push({
              systemMessage: {
                systemMessage: `SDD Kit Circuit Breaker Notice (${state.specId}): ${c.val} ${c.label} reached ${c.cap} (${c.key}).`,
              },
            });
          }
        }
      }
    }
  }

  // Rolling period budgets (daily / weekly / monthly)
  if (terminationBehavior !== "terminate" && fullBudgetCfg.periods) {
    const pCfg = fullBudgetCfg.periods;
    if (pCfg.dailyUsd || pCfg.weeklyUsd || pCfg.monthlyUsd) {
      const pSpend = computePeriodSpend(workspaceDir);
      const pChecks = [
        { key: "daily", spent: pSpend.dailyUsd, cap: pCfg.dailyUsd, bucket: pSpend.dayKey },
        { key: "weekly", spent: pSpend.weeklyUsd, cap: pCfg.weeklyUsd, bucket: pSpend.weekKey },
        { key: "monthly", spent: pSpend.monthlyUsd, cap: pCfg.monthlyUsd, bucket: pSpend.monthKey },
      ];
      for (const pc of pChecks) {
        if (pc.cap && pc.spent >= pc.cap) {
          if (pCfg.enforce) {
            terminationBehavior = "terminate";
            injectSteps.push({
              errorMessage: {
                userMessage: `SDD Kit ${pc.key} period budget reached (${pc.bucket}): ${fmt(pc.spent)} / ${fmt(pc.cap, 2)}.`,
              },
            });
            break;
          }
          const pwKey = `period_warn:${pc.key}:${pc.bucket}:${pc.cap}`;
          if (!convState[pwKey]) {
            convState[pwKey] = new Date().toISOString();
            injectSteps.push({
              systemMessage: {
                systemMessage: `SDD Kit ${pc.key} period spend notice (${pc.bucket}): ${fmt(pc.spent)} / ${fmt(pc.cap, 2)}.`,
              },
            });
          }
        }
      }
    }
  }

  const globalBudget = resolveGlobalBudget(workspaceDir, projectConfig);
  if (globalBudget.enforce && globalBudget.maxTotalUsd > 0 && terminationBehavior !== "terminate") {
    const totalSpentUsd = computeGlobalSpent(workspaceDir, projectConfig);
    const globalUtilPct = (totalSpentUsd / globalBudget.maxTotalUsd) * 100;
    if (globalUtilPct >= globalBudget.hardStopPct) {
      terminationBehavior = "terminate";
      injectSteps.push({
        errorMessage: {
          userMessage: `SDD Kit global budget cap reached (${fmt(totalSpentUsd)} / ${fmt(globalBudget.maxTotalUsd, 2)}). Increase global.maxTotalUsd or set global.enforce: false in ${budgetFileRel} (resolved: ${resolveBudgetFilePath(workspaceDir, projectConfig)}).`,
        },
      });
    } else if (globalUtilPct >= globalBudget.softWarnPct) {
      const globalWarnKey = `global_budget_warn:${globalBudget.softWarnPct}`;
      if (!convState[globalWarnKey]) {
        convState[globalWarnKey] = new Date().toISOString();
        injectSteps.push({
          systemMessage: {
            systemMessage: `SDD Kit Global Budget Warning: ${globalUtilPct.toFixed(1)}% of total budget used (${fmt(totalSpentUsd)} / ${fmt(globalBudget.maxTotalUsd, 2)}).`,
          },
        });
      }
    }
  }

  if (hookStatePath) {
    hookState[conversationId] = convState;
    writeJsonSafe(hookStatePath, hookState);
  }

  process.stdout.write(`${JSON.stringify({ injectSteps, terminationBehavior })}\n`);
}

main();
