import { existsSync, unlinkSync } from "node:fs";
import { basename, join } from "node:path";

import {
  findActiveSpec,
  listAllSpecs,
  loadProjectConfig,
  readJsonSafe,
  readStdinJson,
  resolveBudgetFilePath,
  resolveGlobalBudget,
  resolveSpecBudget,
  resolveWorkspaceDir,
  writeJsonSafe,
} from "./lib/sdd-utils.mjs";

function formatAdvisoryMessage(advisory) {
  if (advisory.reason === "spec_drift") {
    return `SDD Kit Spec Drift Advisory (${advisory.specId}): spec.md or scenarios/*.feature changed after approval while editing "${advisory.targetPath}". Review changes and re-run "sdd approve" (advisory mode — continuing).`;
  }
  return `SDD Kit Advisory: "${advisory.targetPath}" was edited while spec state is ${advisory.specId} (${advisory.phase}). For feature work, draft & approve .sdd/project/specs/<ID>-<slug>/spec.md + Gherkin scenarios first (advisory mode — continuing).`;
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

  const activeSpec = findActiveSpec(workspaceDir, projectConfig);
  const budgetFileRel = projectConfig.budgetFile || ".sdd/project/budget.json";
  if (activeSpec) {
    const { specDir, state } = activeSpec;
    const reportPath = join(specDir, "expense-report.json");
    const report = readJsonSafe(reportPath, null);

    const { budgetUsd, softWarnPct, hardStopPct, hardCapBypass } = resolveSpecBudget(
      workspaceDir,
      projectConfig,
      state.specId,
      state,
    );
    const spentUsd = Number(report?.totals?.costUsd ?? 0);
    const utilizationPct = budgetUsd > 0 ? (spentUsd / budgetUsd) * 100 : 0;
    const specsRelDir = projectConfig.specsDir || ".sdd/project/specs";

    if (utilizationPct >= hardStopPct && !hardCapBypass) {
      terminationBehavior = "terminate";
      injectSteps.push({
        errorMessage: {
          userMessage: `SDD Kit budget cap reached for ${state.specId} ($${spentUsd.toFixed(4)} / $${budgetUsd.toFixed(2)}). Increase stories.${state.specId}.budgetUsd (or defaults.budgetUsd / hardCapBypass: true) in ${budgetFileRel} or update ${specsRelDir}/${basename(specDir)}/state.json to continue.`,
        },
      });
    } else if (utilizationPct >= softWarnPct) {
      const warnKey = `budget_warn:${state.specId}:${softWarnPct}`;
      if (!convState[warnKey]) {
        convState[warnKey] = new Date().toISOString();
        injectSteps.push({
          systemMessage: {
            systemMessage: `SDD Kit Budget Warning (${state.specId}): ${utilizationPct.toFixed(1)}% of budget used ($${spentUsd.toFixed(4)} / $${budgetUsd.toFixed(2)}). Consider tightening scope or switching to a lighter model before the ${hardStopPct}% hard cap.`,
          },
        });
      }
    }
  }

  const globalBudget = resolveGlobalBudget(workspaceDir, projectConfig);
  if (globalBudget.enforce && globalBudget.maxTotalUsd > 0 && terminationBehavior !== "terminate") {
    let totalSpentUsd = 0;
    for (const spec of listAllSpecs(workspaceDir, projectConfig)) {
      const specReport = readJsonSafe(join(spec.specDir, "expense-report.json"), null);
      totalSpentUsd += Number(specReport?.totals?.costUsd ?? 0);
    }
    const globalUtilPct = (totalSpentUsd / globalBudget.maxTotalUsd) * 100;
    if (globalUtilPct >= globalBudget.hardStopPct) {
      terminationBehavior = "terminate";
      injectSteps.push({
        errorMessage: {
          userMessage: `SDD Kit global budget cap reached ($${totalSpentUsd.toFixed(4)} / $${globalBudget.maxTotalUsd.toFixed(2)}). Increase global.maxTotalUsd or set global.enforce: false in ${budgetFileRel} (resolved: ${resolveBudgetFilePath(workspaceDir, projectConfig)}).`,
        },
      });
    } else if (globalUtilPct >= globalBudget.softWarnPct) {
      const globalWarnKey = `global_budget_warn:${globalBudget.softWarnPct}`;
      if (!convState[globalWarnKey]) {
        convState[globalWarnKey] = new Date().toISOString();
        injectSteps.push({
          systemMessage: {
            systemMessage: `SDD Kit Global Budget Warning: ${globalUtilPct.toFixed(1)}% of total budget used ($${totalSpentUsd.toFixed(4)} / $${globalBudget.maxTotalUsd.toFixed(2)}).`,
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
