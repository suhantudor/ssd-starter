import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";

import { getEffectiveAllowedScopes } from "./grouping.mjs";
import {
  checkSpecDrift,
  computePeriodSpend,
  formatCurrency,
  inspectFeatureFiles,
  listAllSpecs,
  loadBudgetConfig,
  loadProjectConfig,
  parseTasksFile,
  readJsonSafe,
  resolveAdhocExpensePath,
  resolvePeriodSpendPath,
  resolveProjectConfigPath,
  resolveSpec,
  resolveSpecBudget,
  writeJsonSafe,
} from "./sdd-utils.mjs";

const DEV_STATUS_VALUES = ["not-started", "in-progress", "in-review", "blocked", "done"];
const PROJECT_LIFECYCLE_VALUES = ["planning", "in-development", "in-testing", "released", "maintenance", "archived"];

function normalizeDevStatus(raw, fallback = null) {
  const key = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return DEV_STATUS_VALUES.includes(key) ? key : fallback;
}

function normalizeProjectLifecycle(raw, fallback = null) {
  const key = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return PROJECT_LIFECYCLE_VALUES.includes(key) ? key : fallback;
}

function defaultSpecDevStatus(summary) {
  if (String(summary.phase || "").toUpperCase() === "SPEC" && !summary.approved) {
    return "not-started";
  }
  return "in-progress";
}

function resolveBranding(projectConfig, workspaceDir) {
  const name = String(projectConfig?.projectName || workspaceDir).trim() || String(workspaceDir);
  const rawLogo = typeof projectConfig?.dashboard?.logo === "string" ? projectConfig.dashboard.logo.trim() : "";
  let logoSrc = "";
  let logoText = "";
  if (rawLogo) {
    if (/^(https?:\/\/|data:)/i.test(rawLogo)) {
      logoSrc = rawLogo;
    } else if (/\.(png|jpe?g|svg|webp|gif|ico)(\?.*)?$/i.test(rawLogo)) {
      logoSrc = "/api/logo";
    } else {
      logoText = rawLogo.slice(0, 4);
    }
  }
  return { name, logo: rawLogo, logoSrc, logoText };
}

export function updateProjectLifecycle(workspaceDir, value) {
  const lifecycle = normalizeProjectLifecycle(value, null);
  if (!lifecycle) {
    throw new Error(`Invalid project lifecycle "${value}". Valid values: ${PROJECT_LIFECYCLE_VALUES.join(", ")}`);
  }
  const configPath = resolveProjectConfigPath(workspaceDir);
  const raw = readJsonSafe(configPath, null);
  if (!raw || typeof raw !== "object") {
    throw new Error("Project config.json not found.");
  }
  raw.lifecycleStatus = lifecycle;
  writeJsonSafe(configPath, raw);
  return lifecycle;
}

export function updateSpecDevStatus(workspaceDir, projectConfig, specId, statusRaw) {
  const status = normalizeDevStatus(statusRaw, null);
  if (!status) {
    throw new Error(`Invalid spec status "${statusRaw}". Valid values: ${DEV_STATUS_VALUES.join(", ")}`);
  }
  const target = resolveSpec(workspaceDir, projectConfig, String(specId), { includeArchived: true });
  if (!target) {
    const error = new Error(`Spec "${specId}" not found.`);
    error.statusCode = 404;
    throw error;
  }
  const statePath = target.statePath || join(target.specDir, "state.json");
  const state = readJsonSafe(statePath, null) || { ...target.state };
  state.devStatus = status;
  writeJsonSafe(statePath, state);
  return status;
}

export function updateDashboardConfig(workspaceDir, payload = {}) {
  const configPath = resolveProjectConfigPath(workspaceDir);
  const raw = readJsonSafe(configPath, null);
  if (!raw || typeof raw !== "object") {
    throw new Error("Project config.json not found.");
  }
  if (payload.name !== undefined) {
    const name = String(payload.name).trim();
    if (!name) {
      throw new Error("Dashboard name is required.");
    }
    if (name.length > 80) {
      throw new Error("Dashboard name must be 80 characters or fewer.");
    }
    raw.projectName = name;
  }
  if (payload.logo !== undefined) {
    const logo = String(payload.logo).trim();
    if (logo.length > 500) {
      throw new Error("Logo value must be 500 characters or fewer.");
    }
    if (!raw.dashboard || typeof raw.dashboard !== "object") {
      raw.dashboard = {};
    }
    if (logo) {
      raw.dashboard.logo = logo;
    } else {
      delete raw.dashboard.logo;
    }
    if (Object.keys(raw.dashboard).length === 0) {
      delete raw.dashboard;
    }
  }
  writeJsonSafe(configPath, raw);
}

function escapeHtml(raw) {
  return String(raw ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderInline(raw) {
  return escapeHtml(raw)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|#[^)\s]*)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function renderMarkdown(raw) {
  const codeBlocks = [];
  let md = String(raw ?? "").replace(/\r\n/g, "\n");
  md = md.replace(/```([^\n]*)\n([\s\S]*?)```/g, (_match, _lang, code) => {
    const idx = codeBlocks.push(`<pre class="code"><code>${escapeHtml(code)}</code></pre>`) - 1;
    return `\n\u0000CODE${idx}\u0000\n`;
  });

  const lines = md.split("\n");
  const out = [];
  let paragraph = [];
  let listType = null;
  let listItems = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      out.push(`<p>${paragraph.map((line) => renderInline(line)).join("<br>")}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (listType) {
      out.push(`<${listType}>${listItems.map((item) => `<li>${item}</li>`).join("")}</${listType}>`);
      listType = null;
      listItems = [];
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    const codeToken = trimmed.match(/^\u0000CODE(\d+)\u0000$/);
    if (codeToken) {
      flushParagraph();
      flushList();
      out.push(codeBlocks[Number(codeToken[1])]);
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      flushParagraph();
      flushList();
      const level = Math.min(6, heading[1].length);
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(trimmed)) {
      flushParagraph();
      flushList();
      out.push("<hr>");
      continue;
    }

    if (trimmed.startsWith("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flushParagraph();
      flushList();
      const header = splitTableRow(trimmed);
      const rows = [];
      i += 1;
      let rowIndex = i + 1;
      while (rowIndex < lines.length && lines[rowIndex].includes("|") && lines[rowIndex].trim()) {
        rows.push(splitTableRow(lines[rowIndex]));
        rowIndex += 1;
      }
      i = rowIndex - 1;
      const headHtml = header.map((cell) => `<th>${renderInline(cell)}</th>`).join("");
      const bodyHtml = rows
        .map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell)}</td>`).join("")}</tr>`)
        .join("");
      out.push(`<div class="md-table"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`);
      continue;
    }

    const listMatch = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (listMatch) {
      flushParagraph();
      const nextType = /^\d/.test(listMatch[2]) ? "ol" : "ul";
      if (listType && listType !== nextType) {
        flushList();
      }
      listType = nextType;
      let itemText = listMatch[3];
      itemText = itemText.replace(/^\[( |x|X)\]\s+/, (_m, mark) => (mark.toLowerCase() === "x" ? "☑ " : "☐ "));
      const indent = Math.min(3, Math.floor(listMatch[1].length / 2));
      const content = renderInline(itemText).replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codeBlocks[Number(idx)]);
      listItems.push(`${indent > 0 ? '<span class="md-indent"></span>'.repeat(indent) : ""}${content}`);
      continue;
    }

    const quote = trimmed.match(/^>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      flushList();
      out.push(`<blockquote>${renderInline(quote[1])}</blockquote>`);
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();

  return out.join("\n").replace(/\u0000CODE(\d+)\u0000/g, (_match, idx) => codeBlocks[Number(idx)]);
}

function parseJsonLines(filePath) {
  if (!existsSync(filePath)) {
    return [];
  }
  const entries = [];
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    if (!line.trim()) {
      continue;
    }
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === "object") {
        entries.push(parsed);
      }
    } catch {
      // Skip malformed audit lines.
    }
  }
  return entries;
}

function collectGitCommits(workspaceDir) {
  try {
    const output = execFileSync("git", ["-C", workspaceDir, "log", "--format=%ad", "--date=short"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function readSpecTitle(specDir, fallback) {
  const specPath = join(specDir, "spec.md");
  if (!existsSync(specPath)) {
    return fallback;
  }
  const heading = readFileSync(specPath, "utf8")
    .split(/\r?\n/)
    .find((line) => /^#\s+/.test(line.trim()));
  if (!heading) {
    return fallback;
  }
  let title = heading.trim().replace(/^#\s+/, "");
  title = title.replace(/^Spec\s+`?[^:`]+`?\s*:\s*/i, "");
  title = title.replace(/^`|`$/g, "").trim();
  return title || fallback;
}

function totalTokensOf(row) {
  if (!row || typeof row !== "object") {
    return 0;
  }
  return ["inputTokens", "cacheReadTokens", "outputTokens", "cacheWriteTokens", "reasoningTokens"].reduce(
    (sum, key) => sum + (Number(row[key]) || 0),
    0,
  );
}

function changeKeyOf(value) {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/^CHANGE[-_#]?/, "");
}

function buildSpecSummary(workspaceDir, projectConfig, item, allowedScopes) {
  const { specDir, state } = item;
  const report = readJsonSafe(join(specDir, "expense-report.json"), null);
  const spentUsd = Number(report?.totals?.costUsd ?? 0);
  const budget = resolveSpecBudget(workspaceDir, projectConfig, state.specId, state);
  const drift = checkSpecDrift(specDir, state);
  const features = inspectFeatureFiles(specDir, allowedScopes, state.specId || "");
  const tasks = parseTasksFile(specDir);
  const verification = readJsonSafe(join(specDir, "verification.json"), null);
  const phase = String(state.phase || "SPEC");
  const devStatus =
    normalizeDevStatus(state.devStatus, null) || defaultSpecDevStatus({ phase, approved: Boolean(state.approved) });

  return {
    specId: state.specId,
    slug: state.featureSlug || "",
    title: readSpecTitle(specDir, state.featureSlug || state.specId),
    type: state.type || "feature",
    group: state.group || "",
    groupCode: state.groupCode || "",
    phase,
    devStatus,
    active: Boolean(state.active),
    approved: Boolean(state.approved),
    archived: item.archived === true || state.archived === true,
    drifted: Boolean(drift.drifted),
    tasksTotal: tasks.total,
    tasksCompleted: tasks.completed,
    scenarios: features.totalScenarios,
    featureFiles: features.featureFiles,
    verdict: verification?.verdict || (drift.drifted ? "failed" : "unverified"),
    spentUsd,
    budgetUsd: budget.budgetUsd,
    hardCapBypass: budget.hardCapBypass,
    changeCount: Array.isArray(state.changeHistory) ? state.changeHistory.length : 0,
  };
}

export function buildOverview(workspaceDir, projectConfig) {
  const budgetConfig = loadBudgetConfig(workspaceDir, projectConfig);
  const currency = budgetConfig.currency || "USD";
  const currencySymbol = formatCurrency(1, currency, 0).replace(/1$/, "");
  const allowedScopes = getEffectiveAllowedScopes(projectConfig);
  const specsRaw = listAllSpecs(workspaceDir, projectConfig, { includeArchived: true });
  const specs = specsRaw.map((item) => buildSpecSummary(workspaceDir, projectConfig, item, allowedScopes));
  const lifecycleStatus = normalizeProjectLifecycle(projectConfig?.lifecycleStatus, null) || "in-development";
  const branding = resolveBranding(projectConfig, workspaceDir);

  const adhocReport = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
  const adhocSpentUsd = Number(adhocReport?.totals?.costUsd ?? 0);
  const specsSpentUsd = specs.reduce((sum, s) => sum + s.spentUsd, 0);

  const periodData = readJsonSafe(resolvePeriodSpendPath(workspaceDir), { daily: {}, weekly: {}, monthly: {} });
  const toEntries = (obj) =>
    Object.entries(obj && typeof obj === "object" ? obj : {})
      .map(([key, value]) => ({ key, value: Number(value) || 0 }))
      .sort((a, b) => a.key.localeCompare(b.key));
  const dailySpend = toEntries(periodData?.daily);
  const weeklySpend = toEntries(periodData?.weekly);
  const monthlySpend = toEntries(periodData?.monthly);

  const auditEntries = parseJsonLines(join(workspaceDir, ".sdd", ".cache", "edit-audit.jsonl"));
  const editsByDay = new Map();
  for (const entry of auditEntries) {
    const day = typeof entry.timestamp === "string" ? entry.timestamp.slice(0, 10) : "";
    if (!day) {
      continue;
    }
    const bucket = editsByDay.get(day) || { count: 0, specs: new Set(), files: new Set() };
    bucket.count += 1;
    if (entry.specId) {
      bucket.specs.add(String(entry.specId));
    }
    if (entry.targetPath) {
      bucket.files.add(String(entry.targetPath));
    }
    editsByDay.set(day, bucket);
  }

  const commitsByDay = new Map();
  for (const day of collectGitCommits(workspaceDir)) {
    commitsByDay.set(day, (commitsByDay.get(day) || 0) + 1);
  }

  const editsByDayDetail = new Map();
  for (const entry of auditEntries) {
    const day = typeof entry.timestamp === "string" ? entry.timestamp.slice(0, 10) : "";
    if (!day) {
      continue;
    }
    const list = editsByDayDetail.get(day) || [];
    if (list.length < 200) {
      list.push({
        timestamp: entry.timestamp || "",
        tool: entry.tool || "",
        targetPath: entry.targetPath || "",
        specId: entry.specId || "",
        focusMode: entry.focusMode || "",
      });
    }
    editsByDayDetail.set(day, list);
  }

  const specChangesByDay = new Map();
  const specChangesByDayDetail = new Map();
  for (const item of specsRaw) {
    const history = Array.isArray(item.state?.changeHistory) ? item.state.changeHistory : [];
    for (const change of history) {
      const day = typeof change?.openedAt === "string" ? change.openedAt.slice(0, 10) : "";
      if (day) {
        specChangesByDay.set(day, (specChangesByDay.get(day) || 0) + 1);
        const list = specChangesByDayDetail.get(day) || [];
        list.push({
          specId: item.state.specId,
          number: change.number ?? null,
          title: change.title || "",
          reason: change.reason || "",
        });
        specChangesByDayDetail.set(day, list);
      }
    }
  }

  const dailySpendMap = new Map(dailySpend.map((entry) => [entry.key, entry.value]));
  const allDays = new Set([
    ...dailySpendMap.keys(),
    ...editsByDay.keys(),
    ...commitsByDay.keys(),
    ...specChangesByDay.keys(),
  ]);
  const daily = [...allDays].sort().map((date) => ({
    date,
    spendUsd: dailySpendMap.get(date) || 0,
    edits: editsByDay.get(date)?.count || 0,
    filesTouched: editsByDay.get(date)?.files.size || 0,
    specsTouched: editsByDay.get(date)?.specs.size || 0,
    commits: commitsByDay.get(date) || 0,
    specChanges: specChangesByDay.get(date) || 0,
    editList: editsByDayDetail.get(date) || [],
    specChangeList: specChangesByDayDetail.get(date) || [],
  }));

  const recentChanges = auditEntries
    .slice(-40)
    .reverse()
    .map((entry) => ({
      timestamp: entry.timestamp || "",
      tool: entry.tool || "",
      targetPath: entry.targetPath || "",
      specId: entry.specId || "",
      focusMode: entry.focusMode || "",
      conversationId: entry.conversationId || "",
      taskId: entry.taskId || "",
    }));

  const adhocBuckets = new Map();
  for (const entry of auditEntries) {
    if (entry.specId) {
      continue;
    }
    const timestamp = typeof entry.timestamp === "string" ? entry.timestamp : "";
    const day = timestamp.slice(0, 10);
    const conversationId = String(entry.conversationId || "");
    const key = conversationId || `day:${day || "unknown"}`;
    const bucket = adhocBuckets.get(key) || {
      id: key,
      conversationId,
      date: day,
      firstAt: timestamp,
      lastAt: timestamp,
      edits: 0,
      files: new Set(),
      tasks: new Set(),
      tools: new Set(),
    };
    bucket.edits += 1;
    if (timestamp && (!bucket.firstAt || timestamp < bucket.firstAt)) {
      bucket.firstAt = timestamp;
    }
    if (timestamp && timestamp > bucket.lastAt) {
      bucket.lastAt = timestamp;
      bucket.date = day;
    }
    if (entry.targetPath) {
      bucket.files.add(String(entry.targetPath));
    }
    if (entry.taskId) {
      bucket.tasks.add(String(entry.taskId));
    }
    if (entry.tool) {
      bucket.tools.add(String(entry.tool));
    }
    adhocBuckets.set(key, bucket);
  }
  const adhocConversationRows = new Map(
    (Array.isArray(adhocReport?.byConversation) ? adhocReport.byConversation : [])
      .filter((row) => row && row.conversationId)
      .map((row) => [String(row.conversationId), row]),
  );
  const adhocBucketList = [...adhocBuckets.values()].sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
  const adhocEditsTotal = adhocBucketList.reduce((sum, bucket) => sum + bucket.edits, 0) || 1;
  const adhocChanges = adhocBucketList.slice(0, 60).map((bucket) => {
    const row = bucket.conversationId ? adhocConversationRows.get(bucket.conversationId) : null;
    let tokens = 0;
    let costUsd = 0;
    let source = "untracked";
    if (row) {
      tokens = totalTokensOf(row);
      costUsd = Number(row.costUsd || 0);
      source = "conversation";
    } else if (adhocReport?.totals) {
      const share = bucket.edits / adhocEditsTotal;
      tokens = Math.round(totalTokensOf(adhocReport.totals) * share);
      costUsd = Number(((Number(adhocReport.totals.costUsd) || 0) * share).toFixed(6));
      source = "estimated";
    }
    return {
      id: bucket.id,
      conversationId: bucket.conversationId,
      date: bucket.date,
      firstAt: bucket.firstAt,
      lastAt: bucket.lastAt,
      edits: bucket.edits,
      files: [...bucket.files],
      tasks: [...bucket.tasks],
      tools: [...bucket.tools],
      tokens,
      costUsd,
      source,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    projectName: branding.name,
    branding,
    lifecycleStatus,
    currency,
    currencySymbol,
    global: {
      maxTotalUsd: Number(budgetConfig.global?.maxTotalUsd ?? 0),
      softWarnPct: Number(budgetConfig.global?.softWarnPct ?? 75),
      hardStopPct: Number(budgetConfig.global?.hardStopPct ?? 100),
      enforce: Boolean(budgetConfig.global?.enforce),
    },
    adhoc: {
      spentUsd: adhocSpentUsd,
      warnAtUsd: Number(budgetConfig.adhoc?.warnAtUsd ?? 0),
      enforce: Boolean(budgetConfig.adhoc?.enforce),
    },
    periods: {
      dailyUsd: budgetConfig.periods?.dailyUsd ?? null,
      weeklyUsd: budgetConfig.periods?.weeklyUsd ?? null,
      monthlyUsd: budgetConfig.periods?.monthlyUsd ?? null,
      enforce: Boolean(budgetConfig.periods?.enforce),
    },
    today: computePeriodSpend(workspaceDir),
    totals: {
      specs: specs.length,
      approved: specs.filter((s) => s.approved).length,
      drifted: specs.filter((s) => s.drifted).length,
      specsSpentUsd,
      adhocSpentUsd,
      totalSpentUsd: specsSpentUsd + adhocSpentUsd,
    },
    daily,
    dailySpend,
    weeklySpend,
    monthlySpend,
    specs,
    recentChanges,
    adhocChanges,
  };
}

export function buildSpecDetail(workspaceDir, projectConfig, ref) {
  const found = resolveSpec(workspaceDir, projectConfig, ref, { includeArchived: true });
  if (!found) {
    return null;
  }
  const allowedScopes = getEffectiveAllowedScopes(projectConfig);
  const summary = buildSpecSummary(workspaceDir, projectConfig, found, allowedScopes);
  const { specDir, state } = found;

  const readText = (name) => {
    const filePath = join(specDir, name);
    return existsSync(filePath) ? readFileSync(filePath, "utf8") : "";
  };

  const scenarioDir = join(specDir, "scenarios");
  const scenarios = existsSync(scenarioDir)
    ? readdirSync(scenarioDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".feature"))
        .map((entry) => ({ name: entry.name, content: readFileSync(join(scenarioDir, entry.name), "utf8") }))
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  const auditEntries = parseJsonLines(join(workspaceDir, ".sdd", ".cache", "edit-audit.jsonl"));
  const specKey = String(state.specId || "").toLowerCase();
  const allSpecEdits = auditEntries.filter(
    (entry) => String(entry.specId || "").toLowerCase() === specKey,
  );
  const specEdits = allSpecEdits
    .slice(-30)
    .reverse()
    .map((entry) => ({
      timestamp: entry.timestamp || "",
      tool: entry.tool || "",
      targetPath: entry.targetPath || "",
    }));

  const expense = readJsonSafe(join(specDir, "expense-report.json"), null);
  const byTask = new Map(
    (Array.isArray(expense?.byTask) ? expense.byTask : [])
      .filter((row) => row && row.taskId)
      .map((row) => [String(row.taskId).toUpperCase(), row]),
  );
  const byChange = new Map(
    (Array.isArray(expense?.byChange) ? expense.byChange : [])
      .filter((row) => row && (row.changeId != null || row.changeNumber != null))
      .map((row) => [changeKeyOf(row.changeNumber ?? row.changeId), row]),
  );
  const tasks = parseTasksFile(specDir);
  tasks.items = (tasks.items || []).map((task) => {
    const row = byTask.get(String(task.id || "").toUpperCase());
    return {
      ...task,
      tokens: totalTokensOf(row),
      costUsd: Number(row?.costUsd || 0),
      tracked: Boolean(row),
    };
  });
  const rawHistory = Array.isArray(state.changeHistory) ? state.changeHistory : [];
  const changeHistory = rawHistory.map((change, index) => {
    const number = change?.number ?? change?.changeNumber ?? index + 1;
    const row = byChange.get(changeKeyOf(number));
    const startMs = change?.openedAt ? Date.parse(change.openedAt) : Number.NaN;
    const nextStartMs = rawHistory[index + 1]?.openedAt ? Date.parse(rawHistory[index + 1].openedAt) : Number.POSITIVE_INFINITY;
    const files = new Set();
    let edits = 0;
    for (const entry of allSpecEdits) {
      const ts = entry.timestamp ? Date.parse(entry.timestamp) : Number.NaN;
      if (Number.isFinite(startMs) && (!Number.isFinite(ts) || ts < startMs)) {
        continue;
      }
      if (Number.isFinite(nextStartMs) && Number.isFinite(ts) && ts >= nextStartMs) {
        continue;
      }
      edits += 1;
      if (entry.targetPath) {
        files.add(String(entry.targetPath));
      }
    }
    return {
      ...change,
      number,
      tokens: totalTokensOf(row),
      costUsd: Number(row?.costUsd || 0),
      tracked: Boolean(row),
      edits,
      files: [...files],
    };
  });

  return {
    spec: summary,
    state,
    specHtml: renderMarkdown(readText("spec.md")),
    tasksHtml: renderMarkdown(readText("tasks.md")),
    changesHtml: renderMarkdown(
      existsSync(join(specDir, "spec-changes.md"))
        ? readText("spec-changes.md")
        : existsSync(join(specDir, "changes.md"))
          ? readText("changes.md")
          : "",
    ),
    tasks,
    scenarios,
    expense,
    verification: readJsonSafe(join(specDir, "verification.json"), null),
    changeHistory,
    editCount: specEdits.length,
    recentEdits: specEdits,
  };
}

function sendResponse(res, status, contentType, body) {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function sendJson(res, status, data) {
  sendResponse(res, status, "application/json; charset=utf-8", `${JSON.stringify(data)}\n`);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 65536) {
        reject(new Error("Request body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

export function startUiServer(workspaceDir, projectConfig, flags = {}) {
  const port = Number(flags.port ?? process.env.SDD_UI_PORT ?? 4400);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port "${flags.port}". Use a number between 0 and 65535.`);
  }
  const host = typeof flags.host === "string" && flags.host.trim() ? flags.host.trim() : "127.0.0.1";
  const htmlPath = join(import.meta.dirname, "ui.html");
  if (!existsSync(htmlPath)) {
    throw new Error(`Missing UI assets: ${htmlPath}`);
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${host}`);
      const currentConfig = () => loadProjectConfig(workspaceDir) || projectConfig;

      if (req.method === "POST" && (url.pathname === "/api/status" || url.pathname === "/api/config")) {
        let payload = null;
        try {
          payload = await readJsonBody(req);
        } catch (error) {
          sendJson(res, 400, { error: error?.message || "Invalid request body." });
          return;
        }
        if (!payload || typeof payload !== "object") {
          sendJson(res, 400, { error: "Expected a JSON object body." });
          return;
        }
        try {
          if (url.pathname === "/api/status") {
            if (payload.projectLifecycle !== undefined) {
              updateProjectLifecycle(workspaceDir, payload.projectLifecycle);
            }
            if (payload.specId !== undefined) {
              updateSpecDevStatus(workspaceDir, currentConfig(), payload.specId, payload.status);
            }
          } else {
            updateDashboardConfig(workspaceDir, payload);
          }
        } catch (error) {
          const code = error?.statusCode === 404 ? 404 : 400;
          sendJson(res, code, { error: error?.message || "Could not save changes." });
          return;
        }
        sendJson(res, 200, buildOverview(workspaceDir, currentConfig()));
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }
      if (url.pathname === "/" || url.pathname === "/index.html") {
        sendResponse(res, 200, "text/html; charset=utf-8", readFileSync(htmlPath, "utf8"));
        return;
      }
      if (url.pathname === "/api/overview") {
        sendJson(res, 200, buildOverview(workspaceDir, currentConfig()));
        return;
      }
      if (url.pathname === "/api/logo") {
        const cfg = currentConfig();
        const rawLogo = typeof cfg?.dashboard?.logo === "string" ? cfg.dashboard.logo.trim() : "";
        if (!rawLogo || /^(https?:\/\/|data:)/i.test(rawLogo)) {
          sendJson(res, 404, { error: "No local logo configured." });
          return;
        }
        const root = resolve(workspaceDir);
        const filePath = resolve(root, rawLogo.replace(/^[/\\]+/, ""));
        if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
          sendJson(res, 403, { error: "Logo path is outside the workspace." });
          return;
        }
        if (!existsSync(filePath)) {
          sendJson(res, 404, { error: "Logo file not found." });
          return;
        }
        const stat = statSync(filePath);
        if (!stat.isFile() || stat.size > 2 * 1024 * 1024) {
          sendJson(res, 400, { error: "Logo must be an image file up to 2 MB." });
          return;
        }
        const mimeByExt = {
          ".png": "image/png",
          ".jpg": "image/jpeg",
          ".jpeg": "image/jpeg",
          ".svg": "image/svg+xml",
          ".webp": "image/webp",
          ".gif": "image/gif",
          ".ico": "image/x-icon",
        };
        const mime = mimeByExt[extname(filePath).toLowerCase()] || "application/octet-stream";
        sendResponse(res, 200, mime, readFileSync(filePath));
        return;
      }
      if (url.pathname.startsWith("/api/spec/")) {
        const ref = decodeURIComponent(url.pathname.slice("/api/spec/".length));
        const detail = buildSpecDetail(workspaceDir, currentConfig(), ref);
        if (!detail) {
          sendJson(res, 404, { error: `Spec "${ref}" not found.` });
          return;
        }
        sendJson(res, 200, detail);
        return;
      }
      sendJson(res, 404, { error: "Not found." });
    } catch (error) {
      sendJson(res, 500, { error: error?.message || "Unexpected error." });
    }
  });

  server.on("error", (error) => {
    const message =
      error?.code === "EADDRINUSE"
        ? `Port ${port} is already in use. Try another port with --port <n>.`
        : error?.message || "Server error.";
    process.stderr.write(`SDD UI error: ${message}\n`);
    process.exit(1);
  });

  server.listen(port, host, () => {
    const address = server.address();
    const actualPort = typeof address === "object" && address ? address.port : port;
    process.stdout.write(`SDD UI running at http://${host}:${actualPort}\nPress Ctrl+C to stop.\n`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  return server;
}
