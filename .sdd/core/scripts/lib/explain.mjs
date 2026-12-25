import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { matchesPathPatterns } from "./glob.mjs";
import { getEffectiveAllowedScopes, normalizeGroupsConfig } from "./grouping.mjs";
import { resolveWorkspaceForPath } from "./profiles.mjs";
import {
  checkSpecDrift,
  expandFeaturePaths,
  formatCurrency,
  inspectFeatureFiles,
  listAllSpecs,
  loadBudgetConfig,
  parseTasksFile,
  readFocusRegistry,
  readJsonSafe,
  resolveAdhocExpensePath,
  resolveGlobalBudget,
  resolveIdPrefix,
  resolveSpec,
  resolveSpecBudget,
  routeMatchesPath,
  scanSurfaceCoverage,
} from "./sdd-utils.mjs";

function extractSummaryBlock(filePath) {
  if (!existsSync(filePath)) {
    return "";
  }
  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  const kept = [];
  for (const line of lines) {
    if (/^##\s+/.test(line) && kept.length > 0) {
      break;
    }
    if (line.trim().length > 0 && !line.startsWith("#")) {
      kept.push(line.trim());
    }
    if (kept.length >= 4) {
      break;
    }
  }
  return kept.join(" ");
}

function explainProject(workspaceDir, config, json) {
  const specs = listAllSpecs(workspaceDir, config);
  const coverage = scanSurfaceCoverage(workspaceDir, config);
  const globalBudget = resolveGlobalBudget(workspaceDir, config);
  const focusRegistry = readFocusRegistry(workspaceDir);
  const adhocReport = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
  const adhocSpend = Number(adhocReport?.totals?.costUsd ?? 0);

  let specSpend = 0;
  const phaseCounts = {};
  for (const s of specs) {
    const ph = String(s.state?.phase || "SPEC");
    phaseCounts[ph] = (phaseCounts[ph] || 0) + 1;
    const rep = readJsonSafe(join(s.specDir, "expense-report.json"), null);
    specSpend += Number(rep?.totals?.costUsd ?? 0);
  }
  const totalSpend = specSpend + adhocSpend;

  const currency = loadBudgetConfig(workspaceDir, config).currency || "USD";
  const fmt = (v, d = 4) => formatCurrency(v, currency, d);

  const { groups: configuredGroups } = normalizeGroupsConfig(config);
  const groupsSummary = Array.from(configuredGroups.values()).map((g) => ({
    group: g.key,
    code: g.code,
    label: g.label,
  }));

  const data = {
    kind: "project",
    projectName: config.projectName || basename(workspaceDir),
    idPrefix: resolveIdPrefix(config),
    profile: config.profile || "standard",
    languages: config.languages || [],
    groups: groupsSummary,
    workspaces: Object.keys(config.workspaces || {}),
    adapter: config.bdd?.adapter || "none",
    guardMode: config.guard?.mode || "advisory",
    specs: specs.length,
    phaseCounts,
    coveragePct: coverage.coveragePct,
    coveredRoutes: coverage.covered,
    totalRoutes: coverage.total,
    currency,
    spend: {
      totalUsd: totalSpend,
      specsUsd: specSpend,
      adhocUsd: adhocSpend,
      globalLimitUsd: globalBudget.maxTotalUsd,
    },
    cliFocus: focusRegistry.cliDefault,
  };

  if (json) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  const phases = Object.entries(phaseCounts)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
  const focusText = focusRegistry.cliDefault
    ? `${focusRegistry.cliDefault.mode}${focusRegistry.cliDefault.specId ? ` (${focusRegistry.cliDefault.specId})` : ""}`
    : "unbound (Free-Form)";

  const lines = [
    `Project: ${data.projectName} (prefix: ${data.idPrefix}, profile: ${data.profile})`,
    `Stack:   ${data.languages.join(", ") || "unspecified"} | Adapter: ${data.adapter} | Guard: ${data.guardMode}${data.workspaces.length > 0 ? ` | Workspaces: ${data.workspaces.join(", ")}` : ""}`,
    ...(data.groups.length > 0 ? [`Groups:  ${data.groups.map((g) => `${g.group}(${g.code})`).join(", ")}`] : []),
    `Focus:   ${focusText}`,
    `Specs:   ${data.specs}${phases ? ` (${phases})` : ""}`,
    `Routes:  ${data.coveredRoutes}/${data.totalRoutes} covered (${data.coveragePct.toFixed(1)}%)`,
    `Budget:  ${fmt(totalSpend)} / ${fmt(globalBudget.maxTotalUsd, 2)} (specs: ${fmt(specSpend)}, ad-hoc: ${fmt(adhocSpend)})`,
    "",
    "Try: `sdd tree --budget`, `sdd budget`, `sdd explain <ID|/route|file>`, or `sdd discover --diff`",
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
}

function explainSpec(workspaceDir, config, spec, json) {
  const { specDir, state } = spec;
  const drift = checkSpecDrift(specDir, state);
  const features = inspectFeatureFiles(specDir, getEffectiveAllowedScopes(config), state.specId);
  const tasks = parseTasksFile(specDir);
  const report = readJsonSafe(join(specDir, "expense-report.json"), null);
  const budget = resolveSpecBudget(workspaceDir, config, state.specId, state);
  const verification = readJsonSafe(join(specDir, "verification.json"), null);
  const summary = extractSummaryBlock(join(specDir, "spec.md"));

  const currency = loadBudgetConfig(workspaceDir, config).currency || "USD";
  const fmt = (v, d = 4) => formatCurrency(v, currency, d);

  const data = {
    kind: "spec",
    specId: state.specId,
    slug: state.featureSlug,
    type: state.type || "feature",
    group: state.group || null,
    groupCode: state.groupCode || null,
    domain: state.domain || null,
    workspace: state.workspace || null,
    tags: Array.isArray(state.tags) ? state.tags : [],
    ownedPaths: Array.isArray(state.ownedPaths) ? state.ownedPaths : [],
    phase: state.phase,
    approved: Boolean(state.approved),
    drifted: drift.drifted,
    activeTask: state.activeTask || null,
    summary,
    tasks: { completed: tasks.completed, total: tasks.total, items: tasks.items },
    scenarios: features.totalScenarios,
    negativeTags: features.negativeTagsFound,
    verificationVerdict: verification?.verdict || null,
    currency,
    spentUsd: Number(report?.totals?.costUsd ?? 0),
    budgetUsd: budget.budgetUsd,
  };

  if (json) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  const metaParts = [data.type];
  if (data.group) metaParts.push(`group=${data.group}${data.groupCode ? `(${data.groupCode})` : ""}`);
  if (data.domain) metaParts.push(`domain=${data.domain}`);
  if (data.workspace) metaParts.push(`workspace=${data.workspace}`);
  if (data.tags.length > 0) metaParts.push(`tags=${data.tags.join(",")}`);

  const lines = [
    `Spec:    ${data.specId} (${data.slug}) [${metaParts.join(", ")}]`,
    `Phase:   ${data.phase} | Approved: ${data.approved ? "Yes" : "No"}${data.drifted ? " [DRIFT]" : ""}`,
    `Tasks:   ${data.tasks.completed}/${data.tasks.total}${data.activeTask ? ` (active: ${data.activeTask})` : ""}`,
    `Tests:   ${data.scenarios} scenario(s) | Negative: ${data.negativeTags.join(", ") || "none"}${data.verificationVerdict ? ` | Verdict: ${data.verificationVerdict}` : ""}`,
    `Budget:  ${fmt(data.spentUsd)} / ${fmt(data.budgetUsd, 2)}`,
  ];
  if (data.ownedPaths.length > 0) {
    lines.push(`Owned:   ${data.ownedPaths.join(", ")}`);
  }
  if (summary) {
    lines.push("", summary);
  }
  if (tasks.items.length > 0) {
    lines.push("", "Task Checklist:");
    for (const item of tasks.items) {
      lines.push(`  [${item.done ? "x" : " "}] ${item.id}${item.tag ? ` [${item.tag}]` : ""}: ${item.title}`);
    }
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

function explainRouteOrFile(workspaceDir, config, target, json) {
  const cleanTarget = target.trim().replaceAll("\\", "/");
  const isRoute = cleanTarget.startsWith("/");
  const specs = listAllSpecs(workspaceDir, config);
  const matchingOwners = [];

  for (const spec of specs) {
    const scenariosDir = join(spec.specDir, "scenarios");
    let matched = false;
    const matchedFiles = [];
    if (!isRoute) {
      const owned = Array.isArray(spec.state?.ownedPaths) ? spec.state.ownedPaths : [];
      if (owned.length > 0 && matchesPathPatterns(cleanTarget, owned)) {
        matched = true;
        matchedFiles.push("ownedPaths");
      }
    }
    if (existsSync(scenariosDir)) {
      const files = readdirSync(scenariosDir).filter((f) => f.endsWith(".feature"));
      for (const f of files) {
        const content = readFileSync(join(scenariosDir, f), "utf8");
        if (isRoute) {
          const paths = expandFeaturePaths(content);
          if (paths.some((p) => routeMatchesPath(cleanTarget, p) || routeMatchesPath(p, cleanTarget))) {
            matched = true;
            matchedFiles.push(`scenarios/${f}`);
          }
        } else if (content.includes(cleanTarget) || content.includes(basename(cleanTarget))) {
          matched = true;
          matchedFiles.push(`scenarios/${f}`);
        }
      }
    }
    if (!isRoute && !matched) {
      const specMd = join(spec.specDir, "spec.md");
      if (existsSync(specMd) && readFileSync(specMd, "utf8").includes(cleanTarget)) {
        matched = true;
        matchedFiles.push("spec.md");
      }
    }
    if (matched) {
      matchingOwners.push({
        id: spec.state.specId,
        slug: spec.state.featureSlug,
        phase: spec.state.phase,
        files: matchedFiles,
      });
    }
  }

  const protectedPaths = Array.isArray(config.guard?.protectedPaths) ? config.guard.protectedPaths : [];
  const strictPaths = Array.isArray(config.guard?.strictPaths) ? config.guard.strictPaths : [];
  const ws = resolveWorkspaceForPath(config, cleanTarget);
  const wsProtected = Array.isArray(ws?.config?.protectedPaths) ? ws.config.protectedPaths : [];
  const wsStrict = Array.isArray(ws?.config?.strictPaths) ? ws.config.strictPaths : [];
  const isProtected =
    matchesPathPatterns(cleanTarget, protectedPaths) || matchesPathPatterns(cleanTarget, wsProtected);
  const isStrict =
    matchesPathPatterns(cleanTarget, strictPaths) ||
    matchesPathPatterns(cleanTarget, wsStrict) ||
    (isProtected && ws?.config?.mode === "strict");

  const data = {
    kind: isRoute ? "route" : "file",
    target: cleanTarget,
    protected: isProtected,
    strict: isStrict,
    owners: matchingOwners,
  };

  if (json) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  const lines = [
    `${isRoute ? "Route" : "File"}: ${cleanTarget}`,
    !isRoute
      ? `Guard: ${isStrict ? "strict" : isProtected ? `protected (${config.guard?.mode || "advisory"})` : "unprotected"}`
      : "",
    matchingOwners.length === 0
      ? "Owners: None found (uncovered — consider adding scenarios to a spec)."
      : `Owners (${matchingOwners.length}):`,
  ].filter((l) => l !== "");

  for (const owner of matchingOwners) {
    lines.push(`  - ${owner.id} (${owner.slug}, ${owner.phase}) — matched: ${owner.files.join(", ")}`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

export function runExplain(workspaceDir, config, args, flags) {
  const target = args[0];
  const json = Boolean(flags.json);
  if (!target) {
    explainProject(workspaceDir, config, json);
    return;
  }

  const spec = resolveSpec(workspaceDir, config, target);
  if (spec) {
    explainSpec(workspaceDir, config, spec, json);
    return;
  }

  explainRouteOrFile(workspaceDir, config, target, json);
}
