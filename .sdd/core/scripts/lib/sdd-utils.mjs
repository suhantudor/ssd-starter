import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";

import { formatLanguagesLabel, resolveLanguageExtensions } from "./presets.mjs";

export const DEFAULT_PROJECT_CONFIG = {
  schemaVersion: 2,
  enabled: true,
  idPrefix: "",
  specsDir: ".sdd/project/specs",
  budgetFile: ".sdd/project/budget.json",
  ledgerFile: ".sdd/project/ledger.csv",
  languages: [],
  focus: {
    requireConfirmation: true,
  },
  guard: {
    mode: "advisory",
    protectedPaths: ["src/"],
    strictPaths: [],
  },
  routing: {
    SPEC: "pro",
    SCENARIOS: "pro",
    TESTS: "fast",
    BUILD: "fast",
    VERIFY: "fast",
    REVIEW: "pro",
  },
  budget: {
    defaultUsd: 20.0,
    softWarnPct: 75,
    hardStopPct: 100,
  },
  bdd: {
    adapter: "none",
    scopes: ["@web"],
  },
  conventions: {
    architectureDocs: [],
    implementationSkills: [],
    errorCodePattern: "",
    verifyCommands: [],
  },
};

export const CURRENT_CONFIG_SCHEMA_VERSION = 2;

export const VALID_PHASES = ["SPEC", "SCENARIOS", "TESTS", "BUILD", "VERIFY", "DONE"];

export const LEDGER_HEADERS = [
  "spec_id",
  "feature_slug",
  "status",
  "generated_at",
  "budget_usd",
  "spent_usd",
  "utilization_pct",
  "invocations",
  "tool_calls",
  "failed_tool_calls",
  "input_tokens",
  "cache_read_tokens",
  "output_tokens",
  "cache_hit_rate_pct",
  "wall_clock_seconds",
  "scenarios_total",
  "passed_scenarios",
  "failed_scenarios",
  "cost_per_scenario_usd",
  "cost_per_passing_scenario_usd",
  "rework_cost_usd",
  "subagent_cost_usd",
  "scope_type",
];

const SCENARIO_LINE_RE = /^\s*Scenario(?:\s+Outline)?:\s*(.+)$/;
const FEATURE_LINE_RE = /^\s*Feature:/;
const RULE_LINE_RE = /^\s*Rule:/;
const TAG_TOKEN_RE = /@[A-Za-z0-9_.:-]+/g;
const NEGATIVE_CONTRACT_TAGS = ["@validation", "@auth", "@not-found", "@conflict", "@security"];

export function readStdinJson() {
  try {
    const raw = readFileSync(0, "utf8").trim();
    if (!raw) {
      return {};
    }
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function readJsonSafe(filePath, fallback) {
  try {
    if (!existsSync(filePath)) {
      return fallback;
    }
    const raw = readFileSync(filePath, "utf8").trim();
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeJsonSafe(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

export function resolveWorkspaceDir(input) {
  if (typeof input?.cwd === "string" && input.cwd.length > 0) {
    return resolve(input.cwd);
  }
  if (Array.isArray(input?.workspacePaths) && typeof input.workspacePaths[0] === "string") {
    return resolve(input.workspacePaths[0]);
  }
  return process.cwd();
}

export function resolveProjectConfigPath(workspaceDir) {
  const projectConfigPath = join(workspaceDir, ".sdd", "project", "config.json");
  if (existsSync(projectConfigPath)) {
    return projectConfigPath;
  }
  const legacyConfigPath = join(workspaceDir, ".sdd", "config.json");
  if (existsSync(legacyConfigPath)) {
    return legacyConfigPath;
  }
  return projectConfigPath;
}

export function loadProjectConfig(workspaceDir) {
  const configPath = resolveProjectConfigPath(workspaceDir);
  if (!existsSync(configPath)) {
    return null;
  }
  const config = readJsonSafe(configPath, null);
  if (!config || config.enabled === false) {
    return null;
  }

  return {
    ...DEFAULT_PROJECT_CONFIG,
    ...config,
    idPrefix: typeof config.idPrefix === "string" ? config.idPrefix.trim().toUpperCase() : "",
    specsDir: config.specsDir || DEFAULT_PROJECT_CONFIG.specsDir,
    ledgerFile: config.ledgerFile || DEFAULT_PROJECT_CONFIG.ledgerFile,
    languages: Array.isArray(config.languages) ? config.languages : [],
    focus: {
      ...DEFAULT_PROJECT_CONFIG.focus,
      ...(config.focus || {}),
    },
    guard: {
      ...DEFAULT_PROJECT_CONFIG.guard,
      ...(config.guard || {}),
    },
    routing: {
      ...DEFAULT_PROJECT_CONFIG.routing,
      ...(config.routing || {}),
    },
    budget: {
      ...DEFAULT_PROJECT_CONFIG.budget,
      ...(config.budget || {}),
    },
    bdd: {
      ...DEFAULT_PROJECT_CONFIG.bdd,
      ...(config.bdd || {}),
    },
    conventions: {
      ...DEFAULT_PROJECT_CONFIG.conventions,
      ...(config.conventions || {}),
    },
  };
}

export function deriveIdPrefix(projectName = "") {
  const cleaned = String(projectName || "")
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .trim();
  const words = cleaned
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w.length > 0)
    .filter((w) => !["platform", "app", "web", "service", "repo", "api"].includes(w.toLowerCase()));
  const pool = words.length > 0 ? words : cleaned.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (pool.length === 0) {
    return "SDD";
  }
  if (pool.length >= 2) {
    return pool
      .slice(0, 4)
      .map((w) => w[0].toUpperCase())
      .join("");
  }
  return pool[0].slice(0, 3).toUpperCase() || "SDD";
}

export function resolveIdPrefix(projectConfig) {
  if (typeof projectConfig?.idPrefix === "string" && projectConfig.idPrefix.trim().length > 0) {
    return projectConfig.idPrefix.trim().toUpperCase();
  }
  return deriveIdPrefix(projectConfig?.projectName || "SDD");
}

export function listAllSpecs(workspaceDir, projectConfig) {
  const specsRelDir = projectConfig?.specsDir || ".sdd/project/specs";
  const specsRoot = resolve(workspaceDir, specsRelDir);
  if (!existsSync(specsRoot)) {
    return [];
  }

  const entries = readdirSync(specsRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const results = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const specDir = join(specsRoot, entry.name);
    const statePath = join(specDir, "state.json");
    if (!existsSync(statePath)) {
      continue;
    }
    const state = readJsonSafe(statePath, null);
    if (state) {
      results.push({ specDir, statePath, state });
    }
  }

  return results.sort((a, b) =>
    String(a.state?.specId || basename(a.specDir)).localeCompare(String(b.state?.specId || basename(b.specDir))),
  );
}

export function nextSpecId(workspaceDir, projectConfig) {
  const prefix = resolveIdPrefix(projectConfig);
  const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)$`, "i");
  let maxNum = 0;
  for (const spec of listAllSpecs(workspaceDir, projectConfig)) {
    const match = String(spec.state?.specId || "").match(pattern);
    if (match) {
      maxNum = Math.max(maxNum, Number(match[1]));
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;
}

export function resolveSpec(workspaceDir, projectConfig, ref) {
  if (!ref || typeof ref !== "string") {
    return null;
  }
  const needle = ref.trim().toLowerCase();
  const absCandidate = resolve(workspaceDir, ref);
  return (
    listAllSpecs(workspaceDir, projectConfig).find((spec) => {
      if (resolve(spec.specDir) === absCandidate) {
        return true;
      }
      const id = String(spec.state?.specId || "").toLowerCase();
      const slug = String(spec.state?.featureSlug || "").toLowerCase();
      const folder = basename(spec.specDir).toLowerCase();
      return id === needle || slug === needle || folder === needle;
    }) || null
  );
}

export function resolveFocusFilePath(workspaceDir) {
  return join(workspaceDir, ".sdd", ".cache", "focus.json");
}

export function readFocusRegistry(workspaceDir) {
  const raw = readJsonSafe(resolveFocusFilePath(workspaceDir), null);
  if (!raw || typeof raw !== "object") {
    return { cliDefault: null, byConversation: {} };
  }
  return {
    cliDefault: raw.cliDefault && typeof raw.cliDefault === "object" ? raw.cliDefault : null,
    byConversation:
      raw.byConversation && typeof raw.byConversation === "object" ? raw.byConversation : {},
  };
}

export function writeFocusRegistry(workspaceDir, registry) {
  writeJsonSafe(resolveFocusFilePath(workspaceDir), registry);
}

export function setConversationFocus(
  workspaceDir,
  { conversationId = "", artifactDir = "", mode, specId = null, taskId = null, setCliDefault = true },
) {
  const entry = {
    mode,
    specId: specId || null,
    taskId: taskId || null,
    updatedAt: new Date().toISOString(),
  };

  const registry = readFocusRegistry(workspaceDir);
  if (conversationId) {
    registry.byConversation[conversationId] = entry;
  }
  if (setCliDefault !== false) {
    registry.cliDefault = entry;
  }
  writeFocusRegistry(workspaceDir, registry);

  if (artifactDir) {
    writeJsonSafe(join(artifactDir, "scratch", ".sdd_focus.json"), {
      conversationId,
      ...entry,
    });
  }

  return entry;
}

export function clearConversationFocus(workspaceDir, { conversationId = "", artifactDir = "" } = {}) {
  const registry = readFocusRegistry(workspaceDir);
  if (conversationId && registry.byConversation[conversationId]) {
    delete registry.byConversation[conversationId];
  } else if (!conversationId) {
    registry.cliDefault = null;
  }
  writeFocusRegistry(workspaceDir, registry);

  if (artifactDir) {
    const focusPath = join(artifactDir, "scratch", ".sdd_focus.json");
    if (existsSync(focusPath)) {
      writeJsonSafe(focusPath, { mode: "unbound", clearedAt: new Date().toISOString() });
    }
  }
}

export function resolveConversationFocus(workspaceDir, projectConfig, { conversationId = "", artifactDir = "" } = {}) {
  let rawEntry = null;
  if (artifactDir) {
    const localFocus = readJsonSafe(join(artifactDir, "scratch", ".sdd_focus.json"), null);
    if (localFocus && typeof localFocus === "object" && localFocus.mode) {
      rawEntry = localFocus;
    }
  }
  if (!rawEntry && conversationId) {
    const registry = readFocusRegistry(workspaceDir);
    rawEntry = registry.byConversation[conversationId] || null;
  }

  if (!rawEntry || rawEntry.mode === "unbound") {
    return { mode: "unbound", spec: null, specId: null, taskId: null };
  }
  if (rawEntry.mode === "adhoc") {
    return { mode: "adhoc", spec: null, specId: null, taskId: null };
  }
  const targetId = rawEntry.specId || rawEntry.storyId;
  if (targetId) {
    const spec = resolveSpec(workspaceDir, projectConfig, targetId);
    if (spec) {
      return {
        mode: "spec",
        spec,
        specId: spec.state.specId,
        taskId: rawEntry.taskId || spec.state.activeTask || null,
      };
    }
  }
  return { mode: "unbound", spec: null, specId: null, taskId: null };
}

export function resolveCliTarget(workspaceDir, projectConfig, specFlag) {
  if (typeof specFlag === "string" && specFlag.trim().length > 0) {
    return resolveSpec(workspaceDir, projectConfig, specFlag);
  }
  const registry = readFocusRegistry(workspaceDir);
  const focusedId = registry.cliDefault?.specId || registry.cliDefault?.storyId;
  if (focusedId) {
    const focused = resolveSpec(workspaceDir, projectConfig, focusedId);
    if (focused) {
      return focused;
    }
  }
  const active = findActiveSpec(workspaceDir, projectConfig);
  if (active) {
    return active;
  }
  const all = listAllSpecs(workspaceDir, projectConfig);
  if (all.length === 1) {
    return all[0];
  }
  return null;
}

export function findActiveSpec(workspaceDir, projectConfig) {
  const specs = listAllSpecs(workspaceDir, projectConfig);
  return specs.find((item) => item.state?.active === true) || null;
}

export function resolveAdhocExpensePath(workspaceDir) {
  return join(workspaceDir, ".sdd", ".cache", "adhoc-expense.json");
}

export function computeSpecHash(specDir) {
  const hash = createHash("sha256");
  const specMdPath = join(specDir, "spec.md");
  if (existsSync(specMdPath)) {
    hash.update("file:spec.md\n");
    hash.update(readFileSync(specMdPath, "utf8"));
    hash.update("\n");
  }

  const scenariosDir = join(specDir, "scenarios");
  if (existsSync(scenariosDir)) {
    const featureFiles = readdirSync(scenariosDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".feature"))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));

    for (const fileName of featureFiles) {
      hash.update(`file:scenarios/${fileName}\n`);
      hash.update(readFileSync(join(scenariosDir, fileName), "utf8"));
      hash.update("\n");
    }
  }

  return hash.digest("hex");
}

export function checkSpecDrift(specDir, state) {
  const currentHash = computeSpecHash(specDir);
  if (!(state?.approved && state?.approvedHash)) {
    return { drifted: false, currentHash, approvedHash: state?.approvedHash || null };
  }
  return {
    drifted: currentHash !== state.approvedHash,
    currentHash,
    approvedHash: state.approvedHash,
  };
}

export function inspectFeatureFiles(specDir, allowedScopes = [], specId = "") {
  const scenariosDir = join(specDir, "scenarios");
  const summary = {
    totalScenarios: 0,
    scenarioTitles: [],
    missingScopeTags: [],
    missingSpecTags: [],
    hasHappyPath: false,
    negativeTagsFound: [],
    featureFiles: [],
  };

  if (!existsSync(scenariosDir)) {
    return summary;
  }

  const featureFiles = readdirSync(scenariosDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".feature"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  summary.featureFiles = featureFiles;
  const negativeSet = new Set();
  const expectedSpecTag = specId ? `@spec:${specId}` : "";

  for (const fileName of featureFiles) {
    const content = readFileSync(join(scenariosDir, fileName), "utf8");
    const lines = content.split(/\r?\n/);
    let featureTags = [];
    let ruleTags = [];
    let pendingTags = [];

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        continue;
      }

      if (trimmed.startsWith("@")) {
        const matched = trimmed.match(TAG_TOKEN_RE) || [];
        pendingTags.push(...matched);
        continue;
      }

      if (FEATURE_LINE_RE.test(trimmed)) {
        featureTags = pendingTags;
        ruleTags = [];
        pendingTags = [];
        continue;
      }

      if (RULE_LINE_RE.test(trimmed)) {
        ruleTags = pendingTags;
        pendingTags = [];
        continue;
      }

      const scenarioMatch = trimmed.match(SCENARIO_LINE_RE);
      if (scenarioMatch) {
        const title = scenarioMatch[1].trim();
        const combinedTags = Array.from(new Set([...featureTags, ...ruleTags, ...pendingTags]));
        pendingTags = [];

        summary.totalScenarios += 1;
        summary.scenarioTitles.push({ title, file: fileName, tags: combinedTags });

        if (allowedScopes.length > 0 && !combinedTags.some((tag) => allowedScopes.includes(tag))) {
          summary.missingScopeTags.push({ title, file: fileName });
        }

        const hasSpecTag = expectedSpecTag
          ? combinedTags.includes(expectedSpecTag)
          : combinedTags.some((tag) => tag.startsWith("@spec:"));
        if (!hasSpecTag) {
          summary.missingSpecTags.push({ title, file: fileName });
        }

        if (combinedTags.includes("@happy-path")) {
          summary.hasHappyPath = true;
        }

        for (const negTag of NEGATIVE_CONTRACT_TAGS) {
          if (combinedTags.includes(negTag)) {
            negativeSet.add(negTag);
          }
        }
        continue;
      }

      pendingTags = [];
    }
  }

  summary.negativeTagsFound = Array.from(negativeSet).sort();
  return summary;
}

function collectPlaywrightSpecs(suites, parentFile, parentTags, out) {
  if (!Array.isArray(suites)) {
    return;
  }

  for (const suite of suites) {
    const suiteFile = suite.file || parentFile || "";
    const suiteTags = Array.isArray(suite.tags) ? [...parentTags, ...suite.tags] : parentTags;

    if (Array.isArray(suite.specs)) {
      for (const spec of suite.specs) {
        const specTags = Array.from(new Set([...suiteTags, ...(Array.isArray(spec.tags) ? spec.tags : [])]));
        out.push({
          title: String(spec.title || ""),
          file: String(spec.file || suiteFile || ""),
          tags: specTags,
          ok: spec.ok,
          tests: Array.isArray(spec.tests) ? spec.tests : [],
        });
      }
    }

    if (Array.isArray(suite.suites)) {
      collectPlaywrightSpecs(suite.suites, suiteFile, suiteTags, out);
    }
  }
}

export function parseCucumberJsonResults(features, specId, specDir, empty) {
  if (!Array.isArray(features)) {
    return empty;
  }

  const specFolderName = specDir ? basename(specDir) : "";
  const specTag = specId ? `@spec:${specId}` : "";
  const matching = [];

  for (const feature of features) {
    if (!feature || typeof feature !== "object") {
      continue;
    }
    const uri = String(feature.uri || "");
    const featureTags = Array.isArray(feature.tags) ? feature.tags.map((t) => String(t?.name || "")) : [];
    const elements = Array.isArray(feature.elements) ? feature.elements : [];

    for (const el of elements) {
      if (!el || el.type === "background") {
        continue;
      }
      const elTags = Array.isArray(el.tags) ? el.tags.map((t) => String(t?.name || "")) : [];
      const combinedTags = [...featureTags, ...elTags];
      const isMatch =
        (specTag && combinedTags.includes(specTag)) || (specFolderName && uri.includes(specFolderName));
      if (!isMatch) {
        continue;
      }
      matching.push(el);
    }
  }

  if (matching.length === 0) {
    return empty;
  }

  let passedScenarios = 0;
  let failedScenarios = 0;
  let skippedScenarios = 0;
  const executedTitles = [];

  for (const el of matching) {
    executedTitles.push(String(el.name || ""));
    const steps = Array.isArray(el.steps) ? el.steps : [];
    const statuses = steps.map((s) => String(s?.result?.status || "").toLowerCase()).filter(Boolean);

    if (statuses.some((s) => s === "failed" || s === "undefined" || s === "ambiguous")) {
      failedScenarios += 1;
    } else if (statuses.length === 0 || statuses.every((s) => s === "skipped" || s === "pending")) {
      skippedScenarios += 1;
    } else {
      passedScenarios += 1;
    }
  }

  return {
    hasResults: true,
    executedScenarios: matching.length,
    passedScenarios,
    failedScenarios,
    skippedScenarios,
    executedTitles,
  };
}

function parsePlaywrightJsonSuites(data, specId, specDir, empty) {
  if (!data || !Array.isArray(data.suites)) {
    return empty;
  }

  const allSpecs = [];
  collectPlaywrightSpecs(data.suites, "", [], allSpecs);

  const specFolderName = specDir ? basename(specDir) : "";
  const specTag = specId ? `@spec:${specId}` : "";

  const matching = allSpecs.filter((item) => {
    if (specTag && (item.tags.includes(specTag) || item.title.includes(specTag))) {
      return true;
    }
    if (specFolderName && item.file.includes(specFolderName)) {
      return true;
    }
    return false;
  });

  if (matching.length === 0) {
    return empty;
  }

  let passedScenarios = 0;
  let failedScenarios = 0;
  let skippedScenarios = 0;
  const executedTitles = [];

  for (const item of matching) {
    executedTitles.push(item.title);
    const statuses = [];
    for (const testItem of item.tests) {
      const results = Array.isArray(testItem.results) ? testItem.results : [];
      const lastResult = results.at(-1);
      if (lastResult?.status) {
        statuses.push(String(lastResult.status));
      } else if (testItem.status) {
        statuses.push(String(testItem.status));
      }
    }

    if (statuses.some((s) => s === "failed" || s === "timedOut" || s === "interrupted")) {
      failedScenarios += 1;
    } else if (statuses.length > 0 && statuses.every((s) => s === "skipped")) {
      skippedScenarios += 1;
    } else if (statuses.some((s) => s === "passed" || s === "expected") || item.ok === true) {
      passedScenarios += 1;
    } else {
      skippedScenarios += 1;
    }
  }

  return {
    hasResults: true,
    executedScenarios: matching.length,
    passedScenarios,
    failedScenarios,
    skippedScenarios,
    executedTitles,
  };
}

export function parseTestResults(workspaceDir, projectConfig, specId, specDir) {
  const resultsRel = projectConfig?.bdd?.resultsFile || ".sdd/.cache/last-results.json";
  const resultsPath = resolve(workspaceDir, resultsRel);
  const empty = {
    hasResults: false,
    executedScenarios: 0,
    passedScenarios: null,
    failedScenarios: null,
    skippedScenarios: null,
    executedTitles: [],
  };

  if (!existsSync(resultsPath)) {
    return empty;
  }

  const data = readJsonSafe(resultsPath, null);
  if (!data) {
    return empty;
  }

  if (Array.isArray(data)) {
    return parseCucumberJsonResults(data, specId, specDir, empty);
  }

  return parsePlaywrightJsonSuites(data, specId, specDir, empty);
}

export const parsePlaywrightResults = parseTestResults;

export function resolveBudgetFilePath(workspaceDir, projectConfig) {
  return resolve(workspaceDir, projectConfig?.budgetFile || ".sdd/project/budget.json");
}

export function loadBudgetConfig(workspaceDir, projectConfig) {
  const fallbackDefaultUsd = Number(projectConfig?.budget?.defaultUsd ?? 20.0);
  const fallback = {
    schemaVersion: 2,
    currency: "USD",
    defaults: {
      budgetUsd: fallbackDefaultUsd,
      taskSoftWarnUsd: 5.0,
      softWarnPct: Number(projectConfig?.budget?.softWarnPct ?? 75),
      hardStopPct: Number(projectConfig?.budget?.hardStopPct ?? 100),
      hardCapBypass: false,
    },
    global: {
      maxTotalUsd: 500.0,
      softWarnPct: 75,
      hardStopPct: 100,
      enforce: false,
    },
    adhoc: {
      trackSpend: true,
      warnAtUsd: 10.0,
      enforce: false,
    },
    specs: {},
  };

  if (!workspaceDir) {
    return fallback;
  }

  const raw = readJsonSafe(resolveBudgetFilePath(workspaceDir, projectConfig), null);
  if (!raw || typeof raw !== "object") {
    return fallback;
  }

  const rawDefaults = raw.defaults && typeof raw.defaults === "object" ? raw.defaults : {};
  const rawGlobal = raw.global && typeof raw.global === "object" ? raw.global : {};
  const rawAdhoc = raw.adhoc && typeof raw.adhoc === "object" ? raw.adhoc : {};
  const rawSpecs = raw.specs && typeof raw.specs === "object" ? raw.specs : {};
  const rawStories = raw.stories && typeof raw.stories === "object" ? raw.stories : {};
  const defaultUsd = Number(rawDefaults.budgetUsd ?? rawDefaults.storyBudgetUsd ?? fallback.defaults.budgetUsd);

  return {
    schemaVersion: Number(raw.schemaVersion ?? 2),
    currency: typeof raw.currency === "string" ? raw.currency : fallback.currency,
    defaults: {
      budgetUsd: defaultUsd,
      taskSoftWarnUsd: Number(rawDefaults.taskSoftWarnUsd ?? fallback.defaults.taskSoftWarnUsd),
      softWarnPct: Number(rawDefaults.softWarnPct ?? fallback.defaults.softWarnPct),
      hardStopPct: Number(rawDefaults.hardStopPct ?? fallback.defaults.hardStopPct),
      hardCapBypass: Boolean(rawDefaults.hardCapBypass ?? fallback.defaults.hardCapBypass),
    },
    global: {
      maxTotalUsd: Number(rawGlobal.maxTotalUsd ?? fallback.global.maxTotalUsd),
      softWarnPct: Number(rawGlobal.softWarnPct ?? fallback.global.softWarnPct),
      hardStopPct: Number(rawGlobal.hardStopPct ?? fallback.global.hardStopPct),
      enforce: Boolean(rawGlobal.enforce ?? fallback.global.enforce),
    },
    adhoc: {
      trackSpend: rawAdhoc.trackSpend !== false,
      warnAtUsd: Number(rawAdhoc.warnAtUsd ?? fallback.adhoc.warnAtUsd),
      enforce: Boolean(rawAdhoc.enforce ?? fallback.adhoc.enforce),
    },
    specs: { ...rawStories, ...rawSpecs },
  };
}

export function resolveSpecBudget(workspaceDir, projectConfig, specId, state = null) {
  const budgetConfig = loadBudgetConfig(workspaceDir, projectConfig);
  const entry =
    specId && budgetConfig.specs && typeof budgetConfig.specs[specId] === "object"
      ? budgetConfig.specs[specId]
      : {};
  const defaults = budgetConfig.defaults;

  const budgetUsd = Number(
    entry.budgetUsd ?? defaults.budgetUsd ?? state?.budgetUsd ?? projectConfig?.budget?.defaultUsd ?? 20.0,
  );
  const softWarnPct = Number(
    entry.softWarnPct ?? defaults.softWarnPct ?? state?.softWarnPct ?? projectConfig?.budget?.softWarnPct ?? 75,
  );
  const hardStopPct = Number(
    entry.hardStopPct ?? defaults.hardStopPct ?? state?.hardStopPct ?? projectConfig?.budget?.hardStopPct ?? 100,
  );
  const hardCapBypass = Boolean(
    entry.hardCapBypass ?? state?.budgetHardCapBypass ?? defaults.hardCapBypass ?? false,
  );
  const taskSoftWarnUsd = Number(entry.taskSoftWarnUsd ?? defaults.taskSoftWarnUsd ?? 5.0);

  return { budgetUsd, softWarnPct, hardStopPct, hardCapBypass, taskSoftWarnUsd };
}

export function resolveAdhocBudget(workspaceDir, projectConfig) {
  return loadBudgetConfig(workspaceDir, projectConfig).adhoc;
}

export function resolveGlobalBudget(workspaceDir, projectConfig) {
  return loadBudgetConfig(workspaceDir, projectConfig).global;
}

function readRawBudgetFile(workspaceDir, projectConfig) {
  const budgetPath = resolveBudgetFilePath(workspaceDir, projectConfig);
  const existing = readJsonSafe(budgetPath, null);
  const normalized = loadBudgetConfig(workspaceDir, projectConfig);
  const base =
    existing && typeof existing === "object"
      ? { ...existing }
      : {
          schemaVersion: 2,
          currency: normalized.currency,
          note: "Single source of truth for SDD budgets. Edit global, adhoc, defaults, or specs here — all SDD hooks and CLI commands read this file.",
          defaults: normalized.defaults,
          global: normalized.global,
          adhoc: normalized.adhoc,
          specs: {},
        };
  if (!base.defaults || typeof base.defaults !== "object") {
    base.defaults = { ...normalized.defaults };
  }
  if (!base.global || typeof base.global !== "object") {
    base.global = { ...normalized.global };
  }
  if (!base.adhoc || typeof base.adhoc !== "object") {
    base.adhoc = { ...normalized.adhoc };
  }
  if (!base.specs || typeof base.specs !== "object") {
    base.specs = base.stories && typeof base.stories === "object" ? { ...base.stories } : {};
  }
  delete base.epics;
  delete base.stories;
  delete base.defaults.epicBudgetUsd;
  delete base.defaults.storyBudgetUsd;
  base.schemaVersion = 2;
  return { budgetPath, base };
}

export function upsertSpecBudget(workspaceDir, projectConfig, specId, budgetUsd) {
  const { budgetPath, base } = readRawBudgetFile(workspaceDir, projectConfig);
  const prev = base.specs[specId] && typeof base.specs[specId] === "object" ? base.specs[specId] : {};
  base.specs[specId] = { ...prev, budgetUsd: Number(budgetUsd) };
  writeJsonSafe(budgetPath, base);
}

export const upsertStoryBudget = upsertSpecBudget;

export function setBudgetEntry(workspaceDir, projectConfig, target, amountUsd) {
  const usd = Number(amountUsd);
  if (!Number.isFinite(usd) || usd < 0) {
    throw new Error(`Invalid budget amount "${amountUsd}". Must be a non-negative number.`);
  }
  const { budgetPath, base } = readRawBudgetFile(workspaceDir, projectConfig);
  const key = String(target || "").trim();
  const lower = key.toLowerCase();

  if (lower === "global") {
    base.global.maxTotalUsd = usd;
    writeJsonSafe(budgetPath, base);
    return { target: "global.maxTotalUsd", budgetUsd: usd };
  }
  if (lower === "default") {
    base.defaults.budgetUsd = usd;
    writeJsonSafe(budgetPath, base);
    return { target: "defaults.budgetUsd", budgetUsd: usd };
  }
  if (lower === "adhoc") {
    base.adhoc.warnAtUsd = usd;
    writeJsonSafe(budgetPath, base);
    return { target: "adhoc.warnAtUsd", budgetUsd: usd };
  }

  const spec = resolveSpec(workspaceDir, projectConfig, key);
  const specKey = spec ? spec.state.specId : key;
  const prev = base.specs[specKey] && typeof base.specs[specKey] === "object" ? base.specs[specKey] : {};
  base.specs[specKey] = { ...prev, budgetUsd: usd };
  writeJsonSafe(budgetPath, base);
  return { target: `specs.${specKey}`, budgetUsd: usd };
}

export function setBudgetBypass(workspaceDir, projectConfig, targetId, enabled) {
  const { budgetPath, base } = readRawBudgetFile(workspaceDir, projectConfig);
  const flag = Boolean(enabled);

  const spec = resolveSpec(workspaceDir, projectConfig, targetId);
  if (spec) {
    const prev =
      base.specs[spec.state.specId] && typeof base.specs[spec.state.specId] === "object"
        ? base.specs[spec.state.specId]
        : {};
    base.specs[spec.state.specId] = { ...prev, hardCapBypass: flag };
    writeJsonSafe(budgetPath, base);
    spec.state.budgetHardCapBypass = flag;
    writeJsonSafe(spec.statePath, spec.state);
    return { target: `specs.${spec.state.specId}`, hardCapBypass: flag };
  }

  throw new Error(`No spec found matching "${targetId}".`);
}

export function loadPricing(scriptsDir, projectConfig, workspaceDir = null) {
  const pricingPath = join(scriptsDir, "pricing.json");
  const basePricing = readJsonSafe(pricingPath, {
    currency: "USD",
    defaultBudgetUsd: 20.0,
    softWarnPct: 75,
    hardStopPct: 100,
    defaultRate: { inputPer1M: 2.0, cacheReadPer1M: 0.25, outputPer1M: 10.0 },
    models: {},
  });

  const budgetDefaults = workspaceDir ? loadBudgetConfig(workspaceDir, projectConfig).defaults : null;

  const projectModels = projectConfig?.pricing?.models;
  const mergedModels = {
    ...(basePricing.models || {}),
    ...(projectModels && typeof projectModels === "object" ? projectModels : {}),
  };

  return {
    ...basePricing,
    defaultBudgetUsd: Number(
      budgetDefaults?.budgetUsd ?? projectConfig?.budget?.defaultUsd ?? basePricing.defaultBudgetUsd ?? 20.0,
    ),
    softWarnPct: Number(budgetDefaults?.softWarnPct ?? projectConfig?.budget?.softWarnPct ?? basePricing.softWarnPct ?? 75),
    hardStopPct: Number(budgetDefaults?.hardStopPct ?? projectConfig?.budget?.hardStopPct ?? basePricing.hardStopPct ?? 100),
    defaultRate: projectConfig?.pricing?.defaultRate || basePricing.defaultRate,
    models: mergedModels,
  };
}

export function resolveModelRate(modelName, pricing) {
  const normalized = String(modelName || "").toLowerCase();
  const models = pricing?.models || {};

  if (normalized && models[normalized]) {
    return { rate: models[normalized], pricingSource: "pricing.json" };
  }

  let bestPrefix = "";
  for (const key of Object.keys(models)) {
    if (normalized.startsWith(key.toLowerCase()) && key.length > bestPrefix.length) {
      bestPrefix = key;
    }
  }

  if (bestPrefix) {
    return { rate: models[bestPrefix], pricingSource: "pricing.json" };
  }

  return {
    rate: pricing?.defaultRate || { inputPer1M: 2.0, cacheReadPer1M: 0.25, outputPer1M: 10.0 },
    pricingSource: "default_fallback",
  };
}

export function calculateTokenCost(inputTokens, cacheReadTokens, outputTokens, rate) {
  const uncachedCost = (Number(inputTokens || 0) / 1_000_000) * Number(rate?.inputPer1M || 0);
  const cachedCost = (Number(cacheReadTokens || 0) / 1_000_000) * Number(rate?.cacheReadPer1M || 0);
  const outputCost = (Number(outputTokens || 0) / 1_000_000) * Number(rate?.outputPer1M || 0);
  return roundUsd(uncachedCost + cachedCost + outputCost);
}

export function roundUsd(value) {
  return Math.round(Number(value || 0) * 1_000_000) / 1_000_000;
}

export function countScenariosInSpec(specDir) {
  return inspectFeatureFiles(specDir).totalScenarios;
}

export function buildEfficiencyHints(report, pricing) {
  const hints = [];
  const totals = report.totals || {};
  const totalInput = Number(totals.inputTokens || 0) + Number(totals.cacheReadTokens || 0);
  const totalSpend = Number(totals.costUsd || 0);
  const reworkCost = Number(totals.reworkCostUsd || 0);

  if (totalInput >= 20_000 && Number(totals.cacheHitRatePct || 0) < 50) {
    hints.push(
      `Low prompt cache hit rate (${Number(totals.cacheHitRatePct || 0).toFixed(1)}%). Keep context stable and avoid churning large system files mid-run.`,
    );
  }

  if (totalSpend > 0 && reworkCost > 0 && reworkCost / totalSpend >= 0.2) {
    const sharePct = ((reworkCost / totalSpend) * 100).toFixed(1);
    hints.push(
      `High retry/rework overhead ($${reworkCost.toFixed(4)}, ${sharePct}% of total spend) following failed tool commands. Run targeted checks earlier.`,
    );
  }

  const totalInvocations = Number(totals.modelInvocations || 0);
  const execPhaseInvocations = (report.byPhase || [])
    .filter((row) => row.phase === "BUILD" || row.phase === "VERIFY")
    .reduce((acc, row) => acc + Number(row.invocations || 0), 0);

  if (totalSpend > 0 && totalInvocations >= 6 && execPhaseInvocations / totalInvocations > 0.5) {
    for (const modelRow of report.byModel || []) {
      const { rate } = resolveModelRate(modelRow.model, pricing);
      if (Number(rate?.inputPer1M || 0) >= 2.0 && Number(modelRow.costUsd || 0) / totalSpend > 0.75) {
        hints.push(
          `Model "${modelRow.model}" accounts for ${((Number(modelRow.costUsd || 0) / totalSpend) * 100).toFixed(1)}% of spend across implementation/verification loops; consider delegating routine verification to a lighter model.`,
        );
        break;
      }
    }
  }

  return hints;
}

export function renderExpenseMarkdown(report) {
  const budget = report.budget || {};
  const totals = report.totals || {};
  const scenarios = report.scenarioMetrics || {};
  const subagents = Array.isArray(report.subagents) ? report.subagents : [];
  const hints = Array.isArray(report.efficiencyHints) ? report.efficiencyHints : [];

  const totalSpend = Number(totals.costUsd || 0);
  const budgetLimit = Number(budget.limitUsd || 0);
  const reworkCost = Number(totals.reworkCostUsd || 0);
  const reworkPct = totalSpend > 0 ? (reworkCost / totalSpend) * 100 : 0;
  const subagentCost = Number(totals.subagentCostUsd || 0);

  const costPerScenario =
    scenarios.costPerScenarioUsd !== null && scenarios.costPerScenarioUsd !== undefined
      ? `$${Number(scenarios.costPerScenarioUsd).toFixed(4)}`
      : "N/A";
  const costPerPassing =
    scenarios.costPerPassingScenarioUsd !== null && scenarios.costPerPassingScenarioUsd !== undefined
      ? `$${Number(scenarios.costPerPassingScenarioUsd).toFixed(4)}`
      : "N/A";

  const scenarioStatusText =
    scenarios.passedScenarios !== null && scenarios.passedScenarios !== undefined
      ? `${scenarios.totalScenarios ?? 0} defined (${scenarios.passedScenarios} passed, ${scenarios.failedScenarios ?? 0} failed, ${scenarios.skippedScenarios ?? 0} skipped)`
      : `${scenarios.totalScenarios ?? 0} defined (no test run telemetry yet)`;

  const lines = [
    `# Agent Execution Expense Report: ${report.specId} (${report.featureSlug})`,
    "",
    `- **Generated**: ${report.generatedAt}`,
    `- **Status**: \`${report.status || "ACTIVE"}\``,
    `- **Budget**: $${totalSpend.toFixed(4)} / $${budgetLimit.toFixed(2)} (${Number(budget.utilizationPct || 0).toFixed(1)}% — \`${budget.status || "within_budget"}\`)`,
    `- **Cache Hit Rate**: ${Number(totals.cacheHitRatePct || 0).toFixed(1)}%`,
    `- **Rework / Retry Overhead**: $${reworkCost.toFixed(4)} (${reworkPct.toFixed(1)}% across ${totals.reworkInvocations ?? 0} retry invocations)`,
    `- **Subagent Rollup**: $${subagentCost.toFixed(4)} across ${subagents.length} subagent conversation(s)`,
    `- **Scenarios**: ${scenarioStatusText} — Cost/Scenario: ${costPerScenario}, Cost/Passing: ${costPerPassing}`,
    "",
    "## Totals",
    "",
    "| Metric | Value |",
    "| :--- | ---: |",
    `| Model Invocations | ${totals.modelInvocations ?? 0} |`,
    `| Tool Calls | ${totals.toolCalls ?? 0} |`,
    `| Failed Tool Calls | ${totals.failedToolCalls ?? 0} |`,
    `| Uncached Input Tokens | ${Number(totals.inputTokens || 0).toLocaleString("en-US")} |`,
    `| Cache Read Tokens | ${Number(totals.cacheReadTokens || 0).toLocaleString("en-US")} |`,
    `| Output Tokens | ${Number(totals.outputTokens || 0).toLocaleString("en-US")} |`,
    `| Wall-Clock Duration (s) | ${Math.round(Number(totals.wallClockSeconds || 0))} |`,
    `| Rework Cost (USD) | $${reworkCost.toFixed(4)} |`,
    `| Subagent Cost (USD) | $${subagentCost.toFixed(4)} |`,
    `| Total Cost (USD) | $${totalSpend.toFixed(4)} |`,
    "",
    "## Breakdown by SDD Phase",
    "",
    "| Phase | Invocations | Tool Calls | Failed Tools | Uncached Input | Cache Read | Output | Duration (s) | Cost (USD) | Share |",
    "| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];

  for (const phase of report.byPhase || []) {
    const share = totalSpend > 0 ? (Number(phase.costUsd || 0) / totalSpend) * 100 : 0;
    const inputFmt = Number(phase.inputTokens).toLocaleString("en-US");
    const cacheFmt = Number(phase.cacheReadTokens).toLocaleString("en-US");
    const outputFmt = Number(phase.outputTokens).toLocaleString("en-US");
    const dur = Math.round(Number(phase.durationSeconds || 0));
    const cost = Number(phase.costUsd || 0).toFixed(4);
    lines.push(
      `| \`${phase.phase}\` | ${phase.invocations} | ${phase.toolCalls} | ${phase.failedToolCalls} | ${inputFmt} | ${cacheFmt} | ${outputFmt} | ${dur} | $${cost} | ${share.toFixed(1)}% |`,
    );
  }

  lines.push(
    "",
    "## Breakdown by Model",
    "",
    "| Model | Pricing Source | Invocations | Uncached Input | Cache Read | Output | Cost (USD) |",
    "| :--- | :--- | ---: | ---: | ---: | ---: | ---: |",
  );

  for (const modelRow of report.byModel || []) {
    const inputFmt = Number(modelRow.inputTokens).toLocaleString("en-US");
    const cacheFmt = Number(modelRow.cacheReadTokens).toLocaleString("en-US");
    const outputFmt = Number(modelRow.outputTokens).toLocaleString("en-US");
    const cost = Number(modelRow.costUsd || 0).toFixed(4);
    lines.push(
      `| \`${modelRow.model}\` | \`${modelRow.pricingSource}\` | ${modelRow.invocations} | ${inputFmt} | ${cacheFmt} | ${outputFmt} | $${cost} |`,
    );
  }

  if (Array.isArray(report.byTask) && report.byTask.length > 0) {
    lines.push(
      "",
      "## Breakdown by Task",
      "",
      "| Task | Invocations | Tool Calls | Failed Tools | Cost (USD) | Share |",
      "| :--- | ---: | ---: | ---: | ---: | ---: |",
    );
    for (const taskRow of report.byTask) {
      const share = totalSpend > 0 ? (Number(taskRow.costUsd || 0) / totalSpend) * 100 : 0;
      lines.push(
        `| \`${taskRow.taskId}\` | ${taskRow.invocations ?? 0} | ${taskRow.toolCalls ?? 0} | ${taskRow.failedToolCalls ?? 0} | $${Number(taskRow.costUsd || 0).toFixed(4)} | ${share.toFixed(1)}% |`,
      );
    }
  }

  if (subagents.length > 0) {
    lines.push(
      "",
      "## Subagent Rollup",
      "",
      "| Conversation ID | Invocations | Tool Calls | Failed Tools | Cost (USD) |",
      "| :--- | ---: | ---: | ---: | ---: |",
    );
    for (const sub of subagents) {
      lines.push(
        `| \`${sub.conversationId}\` | ${sub.invocations} | ${sub.toolCalls} | ${sub.failedToolCalls} | $${Number(sub.costUsd || 0).toFixed(4)} |`,
      );
    }
  }

  if (hints.length > 0) {
    lines.push("", "## Efficiency Insights", "");
    for (const hint of hints) {
      lines.push(`- ${hint}`);
    }
  }

  lines.push("");
  return lines.join("\n");
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function removeExpenseLedgerCsvRow(workspaceDir, ledgerRelPath, specId) {
  const ledgerPath = resolve(workspaceDir, ledgerRelPath || ".sdd/project/ledger.csv");
  if (!existsSync(ledgerPath)) {
    return false;
  }
  const existingLines = readFileSync(ledgerPath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (existingLines.length <= 1) {
    return false;
  }
  const headerLine = existingLines[0];
  const rows = existingLines.slice(1);
  const prefix = `${escapeCsvCell(specId)},`;
  const filteredRows = rows.filter((row) => !row.startsWith(prefix));
  if (filteredRows.length === rows.length) {
    return false;
  }
  writeFileSync(ledgerPath, `${[headerLine, ...filteredRows].join("\n")}\n`, "utf8");
  return true;
}

export function upsertExpenseLedgerCsv(workspaceDir, ledgerRelPath, report) {
  const ledgerPath = resolve(workspaceDir, ledgerRelPath || ".sdd/project/ledger.csv");
  mkdirSync(dirname(ledgerPath), { recursive: true });

  const headerLine = LEDGER_HEADERS.join(",");
  const existingLines = existsSync(ledgerPath)
    ? readFileSync(ledgerPath, "utf8")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
    : [];

  const rows = existingLines.length > 1 ? existingLines.slice(1) : [];
  const filteredRows = rows.filter((row) => !row.startsWith(`${escapeCsvCell(report.specId)},`));

  const budget = report.budget || {};
  const totals = report.totals || {};
  const scenarios = report.scenarioMetrics || {};

  const newRow = [
    report.specId,
    report.featureSlug,
    report.status || "ACTIVE",
    report.generatedAt,
    Number(budget.limitUsd || 0).toFixed(2),
    Number(totals.costUsd || 0).toFixed(6),
    Number(budget.utilizationPct || 0).toFixed(2),
    totals.modelInvocations ?? 0,
    totals.toolCalls ?? 0,
    totals.failedToolCalls ?? 0,
    totals.inputTokens ?? 0,
    totals.cacheReadTokens ?? 0,
    totals.outputTokens ?? 0,
    Number(totals.cacheHitRatePct || 0).toFixed(2),
    Math.round(Number(totals.wallClockSeconds || 0)),
    scenarios.totalScenarios ?? 0,
    scenarios.passedScenarios ?? "",
    scenarios.failedScenarios ?? "",
    scenarios.costPerScenarioUsd !== null && scenarios.costPerScenarioUsd !== undefined
      ? Number(scenarios.costPerScenarioUsd).toFixed(6)
      : "",
    scenarios.costPerPassingScenarioUsd !== null && scenarios.costPerPassingScenarioUsd !== undefined
      ? Number(scenarios.costPerPassingScenarioUsd).toFixed(6)
      : "",
    Number(totals.reworkCostUsd || 0).toFixed(6),
    Number(totals.subagentCostUsd || 0).toFixed(6),
    report.scopeType || "spec",
  ]
    .map(escapeCsvCell)
    .join(",");

  const content = [headerLine, ...filteredRows, newRow].join("\n");
  writeFileSync(ledgerPath, `${content}\n`, "utf8");
}

function normalizeRoutePath(rawPath) {
  if (!rawPath) {
    return "/";
  }
  const withoutQuery = String(rawPath).split(/[?#]/)[0].trim();
  const collapsed = withoutQuery.replace(/\/{2,}/g, "/");
  if (collapsed.length > 1 && collapsed.endsWith("/")) {
    return collapsed.slice(0, -1);
  }
  return collapsed || "/";
}

function extractStepPaths(line) {
  const found = [];
  const quotedRe = /["'](\/[^"'\s]*)["']/g;
  let match = quotedRe.exec(line);
  while (match !== null) {
    const candidate = normalizeRoutePath(match[1]);
    if (/^\/[A-Za-z0-9_.\[\]:/{}*-]*$/.test(candidate)) {
      found.push(candidate);
    }
    match = quotedRe.exec(line);
  }
  return found;
}

export function expandFeaturePaths(featureContent) {
  const paths = new Set();
  const lines = String(featureContent || "").split(/\r?\n/);
  const stepPrefixRe = /^(?:Given|When|Then|And|But|\*)\s+/;

  let mode = null;
  let inExamples = false;
  let outlineSteps = [];
  let exampleHeaders = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("@")) {
      continue;
    }

    if (FEATURE_LINE_RE.test(trimmed) || RULE_LINE_RE.test(trimmed)) {
      mode = null;
      inExamples = false;
      outlineSteps = [];
      exampleHeaders = null;
      continue;
    }

    if (/^Scenario\s+Outline:/i.test(trimmed)) {
      mode = "outline";
      inExamples = false;
      outlineSteps = [];
      exampleHeaders = null;
      continue;
    }

    if (/^Scenario:/i.test(trimmed)) {
      mode = "scenario";
      inExamples = false;
      outlineSteps = [];
      exampleHeaders = null;
      continue;
    }

    if (/^Examples:/i.test(trimmed)) {
      if (mode === "outline") {
        inExamples = true;
        exampleHeaders = null;
      }
      continue;
    }

    if (mode === "outline") {
      if (inExamples) {
        if (trimmed.startsWith("|")) {
          const cells = trimmed
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim());
          if (!exampleHeaders) {
            exampleHeaders = cells;
          } else {
            const row = {};
            for (let i = 0; i < exampleHeaders.length; i += 1) {
              row[exampleHeaders[i]] = cells[i] ?? "";
            }
            for (const stepLine of outlineSteps) {
              const expanded = stepLine.replace(/<([^>]+)>/g, (_, col) =>
                Object.hasOwn(row, col) ? row[col] : `<${col}>`,
              );
              for (const p of extractStepPaths(expanded)) {
                paths.add(p);
              }
            }
          }
          continue;
        }
        inExamples = false;
      }

      if (stepPrefixRe.test(trimmed)) {
        outlineSteps.push(trimmed);
        if (!/<[^>]+>/.test(trimmed)) {
          for (const p of extractStepPaths(trimmed)) {
            paths.add(p);
          }
        }
      }
      continue;
    }

    if (mode === "scenario" && stepPrefixRe.test(trimmed)) {
      for (const p of extractStepPaths(trimmed)) {
        paths.add(p);
      }
    }
  }

  return Array.from(paths).sort();
}

export function routeMatchesPath(routePattern, concretePath) {
  const pattern = normalizeRoutePath(routePattern);
  const candidate = normalizeRoutePath(concretePath);
  if (pattern === candidate) {
    return true;
  }

  let regexSrc = "^";
  let i = 0;
  while (i < pattern.length) {
    if (pattern.startsWith("/[[...", i)) {
      const closeIdx = pattern.indexOf("]]", i);
      if (closeIdx !== -1) {
        regexSrc += "(?:\\/.+)?";
        i = closeIdx + 2;
        continue;
      }
    }
    if (pattern.startsWith("[...", i)) {
      const closeIdx = pattern.indexOf("]", i);
      if (closeIdx !== -1) {
        regexSrc += ".+";
        i = closeIdx + 1;
        continue;
      }
    }
    if (pattern[i] === "[") {
      const closeIdx = pattern.indexOf("]", i);
      if (closeIdx !== -1) {
        regexSrc += "[^/]+";
        i = closeIdx + 1;
        continue;
      }
    }
    if (pattern[i] === ":") {
      let end = i + 1;
      while (end < pattern.length && /[A-Za-z0-9_]/.test(pattern[end])) {
        end += 1;
      }
      if (end > i + 1) {
        regexSrc += "[^/]+";
        i = end;
        continue;
      }
    }
    if (pattern[i] === "{") {
      const closeIdx = pattern.indexOf("}", i);
      if (closeIdx !== -1) {
        regexSrc += "[^/]+";
        i = closeIdx + 1;
        continue;
      }
    }
    if (pattern[i] === "*") {
      regexSrc += ".*";
      i += 1;
      continue;
    }

    regexSrc += pattern[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    i += 1;
  }
  regexSrc += "$";

  try {
    return new RegExp(regexSrc).test(candidate);
  } catch {
    return false;
  }
}

export function discoverProjectRoutes(workspaceDir, projectConfig, options = {}) {
  const ignorePatterns = Array.isArray(projectConfig?.coverage?.ignore) ? projectConfig.coverage.ignore : [];
  const includeDev = Boolean(options.includeDev);
  const routes = [];
  const seen = new Set();

  const isIgnored = (routePath) =>
    ignorePatterns.some((pattern) => pattern === routePath || routeMatchesPath(pattern, routePath));

  const nextAppCandidates = [join(workspaceDir, "src", "app"), join(workspaceDir, "app")];
  const nextAppDir = nextAppCandidates.find((dirPath) => existsSync(dirPath));

  if (nextAppDir) {
    const walkNext = (dirPath) => {
      const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        const fullPath = join(dirPath, entry.name);
        if (entry.isDirectory()) {
          if (!includeDev && entry.name === "(dev)") {
            continue;
          }
          walkNext(fullPath);
          continue;
        }
        if (!entry.isFile()) {
          continue;
        }
        const isRoute = /^route\.(ts|tsx|js|jsx|mjs)$/.test(entry.name);
        const isPage = /^page\.(ts|tsx|js|jsx|mjs)$/.test(entry.name);
        if (!(isRoute || isPage)) {
          continue;
        }

        const relDir = relative(nextAppDir, dirPath).replaceAll("\\", "/");
        const rawSegments = relDir && relDir !== "." ? relDir.split("/") : [];
        const cleanSegments = rawSegments.filter(
          (seg) => seg.length > 0 && !/^\([^)]+\)$/.test(seg) && !seg.startsWith("@"),
        );
        const routePath = cleanSegments.length > 0 ? `/${cleanSegments.join("/")}` : "/";
        const kind = isRoute ? "api" : "page";
        const key = `${kind}:${routePath}`;
        if (isIgnored(routePath) || seen.has(key)) {
          continue;
        }
        seen.add(key);
        routes.push({
          route: routePath,
          kind,
          file: relative(workspaceDir, fullPath).replaceAll("\\", "/"),
        });
      }
    };
    walkNext(nextAppDir);
    return routes.sort((a, b) => a.route.localeCompare(b.route) || a.kind.localeCompare(b.kind));
  }

  const rootCandidates = Array.isArray(projectConfig?.coverage?.roots)
    ? projectConfig.coverage.roots
    : Array.isArray(projectConfig?.guard?.protectedPaths) && projectConfig.guard.protectedPaths.length > 0
      ? projectConfig.guard.protectedPaths
      : ["src", "cmd", "internal", "pkg", "app"];

  const routeRegexes = [
    /(?:app|router|server|api|r|e)\.(?:get|post|put|patch|delete|all|GET|POST|PUT|PATCH|DELETE|HandleFunc|Handle)\(\s*["'](\/[^"']*)["']/g,
    /\.(?:HandleFunc|Handle)\(\s*["'](?:\w+\s+)?(\/[^"']*)["']/g,
    /@[A-Za-z0-9_]+\.(?:get|post|put|patch|delete|route)\(\s*["'](\/[^"']*)["']/g,
  ];

  const allowedExts = resolveLanguageExtensions(projectConfig?.languages);

  const walkGeneric = (dirPath) => {
    const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".sdd") {
        continue;
      }
      const fullPath = join(dirPath, entry.name);
      if (entry.isDirectory()) {
        walkGeneric(fullPath);
        continue;
      }
      if (!entry.isFile()) {
        continue;
      }
      const ext = extname(entry.name).toLowerCase();
      if (allowedExts) {
        if (!allowedExts.has(ext)) {
          continue;
        }
      } else if (!/\.(ts|tsx|js|jsx|mjs|go|py|rs|java|cs|rb)$/.test(entry.name)) {
        continue;
      }
      if (/(?:\.test\.|\.spec\.|_test\.go$|_test\.py$|^test_.*\.py$|_test\.rs$)/.test(entry.name)) {
        continue;
      }
      const content = readFileSync(fullPath, "utf8");
      for (const re of routeRegexes) {
        re.lastIndex = 0;
        let match = re.exec(content);
        while (match !== null) {
          const routePath = normalizeRoutePath(match[1]);
          const key = `api:${routePath}`;
          if (!isIgnored(routePath) && !seen.has(key)) {
            seen.add(key);
            routes.push({
              route: routePath,
              kind: "api",
              file: relative(workspaceDir, fullPath).replaceAll("\\", "/"),
            });
          }
          match = re.exec(content);
        }
      }
    }
  };

  for (const relRoot of rootCandidates) {
    const absRoot = resolve(workspaceDir, relRoot);
    if (existsSync(absRoot)) {
      walkGeneric(absRoot);
    }
  }

  return routes.sort((a, b) => a.route.localeCompare(b.route));
}

export function scanSurfaceCoverage(workspaceDir, projectConfig, options = {}) {
  const routes = discoverProjectRoutes(workspaceDir, projectConfig, options);
  const specs = listAllSpecs(workspaceDir, projectConfig);
  const specPaths = [];

  for (const { specDir, state } of specs) {
    const scenariosDir = join(specDir, "scenarios");
    const collected = new Set();

    if (existsSync(scenariosDir)) {
      const featureFiles = readdirSync(scenariosDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".feature"))
        .map((entry) => entry.name)
        .sort((a, b) => a.localeCompare(b));
      for (const fileName of featureFiles) {
        const content = readFileSync(join(scenariosDir, fileName), "utf8");
        for (const p of expandFeaturePaths(content)) {
          collected.add(p);
        }
      }
    }

    if (options.includeSpecMd) {
      const specMdPath = join(specDir, "spec.md");
      if (existsSync(specMdPath)) {
        const specContent = readFileSync(specMdPath, "utf8");
        const backtickRe = /`(\/[A-Za-z0-9_.\[\]:/{}*-]*)`/g;
        let m = backtickRe.exec(specContent);
        while (m !== null) {
          collected.add(normalizeRoutePath(m[1]));
          m = backtickRe.exec(specContent);
        }
      }
    }

    specPaths.push({
      specId: state.specId || basename(specDir),
      paths: Array.from(collected),
    });
  }

  const detailedRoutes = routes.map((entry) => {
    const coveredBy = [];
    for (const spec of specPaths) {
      const matched = spec.paths.some(
        (candidate) => routeMatchesPath(entry.route, candidate) || routeMatchesPath(candidate, entry.route),
      );
      if (matched) {
        coveredBy.push(spec.specId);
      }
    }
    return {
      ...entry,
      covered: coveredBy.length > 0,
      coveredBy: coveredBy.sort(),
    };
  });

  const summarize = (list) => {
    const total = list.length;
    const covered = list.filter((r) => r.covered).length;
    const uncovered = total - covered;
    const coveragePct = total > 0 ? Math.round((covered / total) * 1000) / 10 : 100;
    return { total, covered, uncovered, coveragePct };
  };

  const apiRoutes = detailedRoutes.filter((r) => r.kind === "api");
  const pageRoutes = detailedRoutes.filter((r) => r.kind === "page");

  return {
    ...summarize(detailedRoutes),
    api: summarize(apiRoutes),
    pages: summarize(pageRoutes),
    routes: detailedRoutes,
    uncoveredRoutes: detailedRoutes.filter((r) => !r.covered),
  };
}

export function getGitMetadata(workspaceDir) {
  const runGit = (args) =>
    execFileSync("git", args, {
      cwd: workspaceDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();

  try {
    const commit = runGit(["rev-parse", "HEAD"]);
    const shortCommit = runGit(["rev-parse", "--short", "HEAD"]);
    const branch = runGit(["rev-parse", "--abbrev-ref", "HEAD"]);
    const statusOut = runGit(["status", "--porcelain"]);
    return {
      commit,
      shortCommit,
      branch,
      dirty: statusOut.length > 0,
    };
  } catch {
    return {
      commit: null,
      shortCommit: null,
      branch: null,
      dirty: null,
    };
  }
}

export function buildVerificationSnapshot(workspaceDir, projectConfig, { specDir, state }, options = {}) {
  const allowedScopes = Array.isArray(projectConfig?.bdd?.scopes) ? projectConfig.bdd.scopes : [];
  const drift = checkSpecDrift(specDir, state);
  const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
  const testResults = parseTestResults(workspaceDir, projectConfig, state.specId, specDir);
  const report = readJsonSafe(join(specDir, "expense-report.json"), null);
  const git = getGitMetadata(workspaceDir);

  const configuredCommands = Array.isArray(projectConfig?.conventions?.verifyCommands)
    ? projectConfig.conventions.verifyCommands
    : [];
  const runChecks = Boolean(options.runChecks);
  const verifyCommands = [];

  for (const command of configuredCommands) {
    if (!runChecks) {
      verifyCommands.push({
        command,
        status: "not_run",
        exitCode: null,
        durationMs: null,
      });
      continue;
    }

    const startedAt = Date.now();
    try {
      execSync(command, { cwd: workspaceDir, stdio: "pipe", encoding: "utf8" });
      verifyCommands.push({
        command,
        status: "passed",
        exitCode: 0,
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      verifyCommands.push({
        command,
        status: "failed",
        exitCode: typeof error?.status === "number" ? error.status : 1,
        durationMs: Date.now() - startedAt,
      });
    }
  }

  const anyCommandFailed = verifyCommands.some((item) => item.status === "failed");
  const hasFailedScenario = (testResults.failedScenarios ?? 0) > 0;

  let verdict = "unverified";
  if (drift.drifted || hasFailedScenario || anyCommandFailed) {
    verdict = "failed";
  } else if (
    !drift.drifted &&
    state.approved === true &&
    testResults.hasResults &&
    (testResults.failedScenarios ?? 0) === 0 &&
    (testResults.passedScenarios ?? 0) > 0 &&
    !anyCommandFailed
  ) {
    verdict = "verified";
  }

  const snapshot = {
    schemaVersion: "1.2.0",
    specId: state.specId,
    featureSlug: state.featureSlug,
    phase: state.phase,
    verifiedAt: new Date().toISOString(),
    git,
    spec: {
      approved: Boolean(state.approved),
      approvedHash: state.approvedHash || null,
      currentHash: drift.currentHash,
      drifted: Boolean(drift.drifted),
    },
    scenarios: {
      defined: featureSummary.totalScenarios,
      hasResults: Boolean(testResults.hasResults),
      executed: testResults.executedScenarios,
      passed: testResults.passedScenarios,
      failed: testResults.failedScenarios,
      skipped: testResults.skippedScenarios,
      negativeTags: featureSummary.negativeTagsFound,
      featureFiles: featureSummary.featureFiles,
    },
    verifyCommands,
    expense: report
      ? {
          spentUsd: Number(report?.totals?.costUsd ?? 0),
          reworkCostUsd: Number(report?.totals?.reworkCostUsd ?? 0),
          subagentCostUsd: Number(report?.totals?.subagentCostUsd ?? 0),
          cacheHitRatePct: Number(report?.totals?.cacheHitRatePct ?? 0),
        }
      : null,
    verdict,
  };

  if (options.write !== false) {
    writeJsonSafe(join(specDir, "verification.json"), snapshot);
  }

  return snapshot;
}

export function renderDashboardMarkdown(workspaceDir, projectConfig) {
  const specs = listAllSpecs(workspaceDir, projectConfig);
  const allowedScopes = Array.isArray(projectConfig?.bdd?.scopes) ? projectConfig.bdd.scopes : [];
  const coverage = scanSurfaceCoverage(workspaceDir, projectConfig);
  const generatedAt = new Date().toISOString();
  const projectName = projectConfig?.projectName || basename(workspaceDir);

  let totalScenarios = 0;
  let driftedCount = 0;
  let approvedCount = 0;
  let totalSpend = 0;
  let totalRework = 0;
  let reportedSpecs = 0;
  let cacheRateSum = 0;
  const verdictCounts = { verified: 0, unverified: 0, failed: 0 };
  const phaseCounts = {};
  const allHints = new Set();
  const rows = [];

  for (const { specDir, state } of specs) {
    const phase = String(state.phase || "SPEC");
    phaseCounts[phase] = (phaseCounts[phase] || 0) + 1;
    if (state.approved) {
      approvedCount += 1;
    }

    const drift = checkSpecDrift(specDir, state);
    if (drift.drifted) {
      driftedCount += 1;
    }

    const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
    totalScenarios += featureSummary.totalScenarios;

    const verification = readJsonSafe(join(specDir, "verification.json"), null);
    const liveResults = verification ? null : parseTestResults(workspaceDir, projectConfig, state.specId, specDir);
    const verdict = verification?.verdict || (drift.drifted ? "failed" : "unverified");
    verdictCounts[verdict] = (verdictCounts[verdict] || 0) + 1;

    const scenarioText = verification
      ? verification.scenarios?.hasResults
        ? `${verification.scenarios.passed}/${verification.scenarios.defined}`
        : `${featureSummary.totalScenarios} def`
      : liveResults?.hasResults
        ? `${liveResults.passedScenarios}/${featureSummary.totalScenarios}`
        : `${featureSummary.totalScenarios} def`;

    const report = readJsonSafe(join(specDir, "expense-report.json"), null);
    const spent = report ? Number(report?.totals?.costUsd ?? 0) : null;
    const rework = report ? Number(report?.totals?.reworkCostUsd ?? 0) : null;
    const limit = resolveSpecBudget(workspaceDir, projectConfig, state.specId, state).budgetUsd;

    if (report) {
      reportedSpecs += 1;
      totalSpend += spent;
      totalRework += rework;
      cacheRateSum += Number(report?.totals?.cacheHitRatePct ?? 0);
      for (const hint of report.efficiencyHints || []) {
        allHints.add(hint);
      }
    }

    rows.push({
      specId: state.specId,
      featureSlug: state.featureSlug,
      phase,
      active: Boolean(state.active),
      approved: Boolean(state.approved),
      drifted: Boolean(drift.drifted),
      scenarioText,
      negativeTags: featureSummary.negativeTagsFound.join(", ") || "—",
      verdict,
      spent,
      limit,
      rework,
    });
  }

  const avgCacheHit = reportedSpecs > 0 ? cacheRateSum / reportedSpecs : 0;
  const avgSpend = reportedSpecs > 0 ? totalSpend / reportedSpecs : 0;
  const phaseSummary = Object.entries(phaseCounts)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");

  const adhocReport = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
  const adhocSpend = Number(adhocReport?.totals?.costUsd ?? 0);

  const lines = [
    `# SDD Dashboard — ${projectName}`,
    "",
    `- **Generated**: ${generatedAt}`,
    `- **Specs**: ${specs.length} total (${approvedCount} approved, ${driftedCount} drifted; ${phaseSummary || "none"})`,
    "",
    "## Executive Summary",
    "",
    "| Metric | Value |",
    "| :--- | :--- |",
    `| Total Specs | ${specs.length} |`,
    `| Total Gherkin Scenarios | ${totalScenarios} |`,
    `| Verification Snapshots | ${verdictCounts.verified} verified, ${verdictCounts.unverified} unverified, ${verdictCounts.failed} failed |`,
    `| Surface Coverage (All Routes) | ${coverage.covered}/${coverage.total} (${coverage.coveragePct.toFixed(1)}%) |`,
    `| API Route Coverage | ${coverage.api.covered}/${coverage.api.total} (${coverage.api.coveragePct.toFixed(1)}%) |`,
    `| UI Page Coverage | ${coverage.pages.covered}/${coverage.pages.total} (${coverage.pages.coveragePct.toFixed(1)}%) |`,
    `| Tracked Agent Spend (${reportedSpecs} specs) | $${totalSpend.toFixed(4)} (avg $${avgSpend.toFixed(4)}/spec) |`,
    `| Ad-hoc (Free-Form) Spend | $${adhocSpend.toFixed(4)} |`,
    `| Rework Overhead / Avg Cache Hit | $${totalRework.toFixed(4)} / ${avgCacheHit.toFixed(1)}% |`,
    "",
    "## Spec Status & Efficiency",
    "",
    "| Spec | Phase | Approved | Drift | Scenarios | Negative Tags | Verification | Spend / Budget | Rework |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];

  for (const row of rows) {
    const phaseCell = row.active ? `\`${row.phase}\` (active)` : `\`${row.phase}\``;
    const spendCell = row.spent !== null ? `$${row.spent.toFixed(4)} / $${row.limit.toFixed(2)}` : "—";
    const reworkCell = row.rework !== null ? `$${row.rework.toFixed(4)}` : "—";
    lines.push(
      `| \`${row.specId}\` (${row.featureSlug}) | ${phaseCell} | ${row.approved ? "Yes" : "No"} | ${row.drifted ? "DRIFT" : "Clean"} | ${row.scenarioText} | ${row.negativeTags} | \`${row.verdict}\` | ${spendCell} | ${reworkCell} |`,
    );
  }

  lines.push(
    "",
    "## Surface Coverage",
    "",
    `- **Discovered Routes**: ${coverage.total} (${coverage.api.total} API, ${coverage.pages.total} UI pages)`,
    `- **Covered by Specs**: ${coverage.covered} (${coverage.coveragePct.toFixed(1)}%)`,
  );

  if (coverage.uncoveredRoutes.length === 0) {
    lines.push("- **Uncovered Routes**: None (100% route coverage)");
  } else {
    lines.push(`- **Uncovered Routes (${coverage.uncoveredRoutes.length})**:`);
    for (const item of coverage.uncoveredRoutes.slice(0, 50)) {
      lines.push(`  - \`[${item.kind.toUpperCase()}] ${item.route}\` (${item.file})`);
    }
    if (coverage.uncoveredRoutes.length > 50) {
      lines.push(`  - ...and ${coverage.uncoveredRoutes.length - 50} more (run \`sdd coverage --json\` for full list)`);
    }
  }

  if (allHints.size > 0) {
    lines.push("", "## Cost & Efficiency Insights", "");
    for (const hint of allHints) {
      lines.push(`- ${hint}`);
    }
  }

  lines.push("");
  return { markdown: lines.join("\n"), coverage, summary: { specs: specs.length, totalScenarios, totalSpend, totalRework, verdictCounts } };
}

const CLARIFICATION_MARKER_RE = /\[NEEDS CLARIFICATION(?::[^\]]*)?\]/gi;
const TASK_CHECKBOX_RE = /^\s*[-*]\s+\[([ xX])\]\s+(.+)$/;

export function findUnresolvedClarifications(specDir) {
  const findings = [];
  const filesToScan = [];

  const specMdPath = join(specDir, "spec.md");
  if (existsSync(specMdPath)) {
    filesToScan.push({ label: "spec.md", path: specMdPath });
  }

  const scenariosDir = join(specDir, "scenarios");
  if (existsSync(scenariosDir)) {
    const featureFiles = readdirSync(scenariosDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".feature"))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));
    for (const fileName of featureFiles) {
      filesToScan.push({ label: `scenarios/${fileName}`, path: join(scenariosDir, fileName) });
    }
  }

  for (const fileInfo of filesToScan) {
    const lines = readFileSync(fileInfo.path, "utf8").split(/\r?\n/);
    let inFence = false;
    for (let i = 0; i < lines.length; i += 1) {
      const rawLine = lines[i];
      if (/^\s*```/.test(rawLine)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) {
        continue;
      }
      const withoutInlineCode = rawLine.replace(/`[^`]*`/g, "");
      CLARIFICATION_MARKER_RE.lastIndex = 0;
      if (CLARIFICATION_MARKER_RE.test(withoutInlineCode)) {
        findings.push({
          file: fileInfo.label,
          line: i + 1,
          text: rawLine.trim(),
        });
      }
    }
  }

  return findings;
}

export function parseTasksFile(specDir) {
  const tasksPath = join(specDir, "tasks.md");
  if (!existsSync(tasksPath)) {
    return { exists: false, total: 0, completed: 0, pending: 0, items: [], pendingItems: [] };
  }

  const lines = readFileSync(tasksPath, "utf8").split(/\r?\n/);
  const items = [];
  const pendingItems = [];
  let completed = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(TASK_CHECKBOX_RE);
    if (!match) {
      continue;
    }
    const done = match[1].toLowerCase() === "x";
    const text = match[2].trim();
    const idMatch = text.match(/^\*\*(T\d+)(?:\s*\[([^\]]+)\])?\*\*:\s*(.+)$/);
    const idx = items.length + 1;
    const item = {
      id: idMatch ? idMatch[1] : `T${idx}`,
      tag: idMatch?.[2]?.trim() || "",
      title: idMatch ? idMatch[3].trim() : text,
      done,
      line: i + 1,
      raw: text,
    };
    items.push(item);
    if (done) {
      completed += 1;
    } else {
      pendingItems.push({ line: i + 1, text });
    }
  }

  return {
    exists: true,
    total: items.length,
    completed,
    pending: items.length - completed,
    items,
    pendingItems,
  };
}

export function inspectTasksFile(specDir) {
  return parseTasksFile(specDir);
}

export function setTaskDone(specDir, taskId, done) {
  const tasksPath = join(specDir, "tasks.md");
  if (!existsSync(tasksPath)) {
    throw new Error(`No tasks.md found in ${specDir}`);
  }
  const parsed = parseTasksFile(specDir);
  const needle = String(taskId || "").trim().toUpperCase();
  const target = parsed.items.find((item) => item.id.toUpperCase() === needle);
  if (!target) {
    throw new Error(`Task "${taskId}" not found in ${tasksPath}`);
  }
  const lines = readFileSync(tasksPath, "utf8").split(/\r?\n/);
  const mark = done ? "x" : " ";
  lines[target.line - 1] = lines[target.line - 1].replace(/^(\s*[-*]\s+\[)[ xX](\])/, `$1${mark}$2`);
  writeFileSync(tasksPath, lines.join("\n"), "utf8");
  return { ...target, done: Boolean(done) };
}

export function appendTask(specDir, { tag = "", title }) {
  const tasksPath = join(specDir, "tasks.md");
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) {
    throw new Error("Task title is required.");
  }
  const parsed = parseTasksFile(specDir);
  let maxNum = 0;
  for (const item of parsed.items) {
    const m = String(item.id).match(/^T(\d+)$/i);
    if (m) {
      maxNum = Math.max(maxNum, Number(m[1]));
    }
  }
  const nextId = `T${maxNum + 1}`;
  const label = tag ? `**${nextId} [${tag.trim()}]**: ${cleanTitle}` : `**${nextId}**: ${cleanTitle}`;
  const line = `- [ ] ${label}`;
  const existing = existsSync(tasksPath) ? readFileSync(tasksPath, "utf8").trimEnd() : "# Tasks\n";
  writeFileSync(tasksPath, `${existing}\n${line}\n`, "utf8");
  return { id: nextId, tag: tag.trim(), title: cleanTitle, done: false };
}

function listFilesShallow(dirPath) {
  if (!existsSync(dirPath)) {
    return [];
  }
  return readdirSync(dirPath, { withFileTypes: true })
    .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
    .sort((a, b) => a.localeCompare(b));
}

function listFilesRecursive(dirPath, rootDir = dirPath) {
  if (!existsSync(dirPath)) {
    return [];
  }
  const results = [];
  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, rootDir));
    } else if (entry.isFile()) {
      results.push(relative(rootDir, full).replaceAll("\\", "/"));
    }
  }
  return results;
}

export function buildContextMap(workspaceDir, projectConfig) {
  const coverage = scanSurfaceCoverage(workspaceDir, projectConfig);
  const specs = listAllSpecs(workspaceDir, projectConfig);
  const allowedScopes = Array.isArray(projectConfig?.bdd?.scopes) ? projectConfig.bdd.scopes : [];
  const constitutionPath = join(workspaceDir, ".sdd", "project", "constitution.md");

  const routeOwners = new Map();
  for (const r of coverage.routes) {
    for (const owner of r.coveredBy) {
      routeOwners.set(owner, (routeOwners.get(owner) || 0) + 1);
    }
  }

  const specSummaries = specs.map(({ specDir, state }) => {
    const id = state.specId || basename(specDir);
    const featureSummary = inspectFeatureFiles(specDir, allowedScopes, id);
    const tasksSummary = inspectTasksFile(specDir);
    return {
      specId: id,
      featureSlug: state.featureSlug || basename(specDir),
      phase: String(state.phase || "SPEC"),
      scenarios: featureSummary.totalScenarios,
      ownedRoutes: routeOwners.get(id) || 0,
      hasChangesLog: existsSync(join(specDir, "changes.md")),
      tasks: tasksSummary,
    };
  });

  const dbSchemas = listFilesShallow(join(workspaceDir, "src", "db", "schemas")).filter(
    (name) => !name.endsWith("/"),
  );
  const services = listFilesShallow(join(workspaceDir, "src", "services")).filter((name) => !name.endsWith("/"));
  const repositories = listFilesShallow(join(workspaceDir, "src", "repositories")).filter(
    (name) => !name.endsWith("/"),
  );
  const integrations = listFilesShallow(join(workspaceDir, "src", "integrations"));

  return {
    generatedAt: new Date().toISOString(),
    projectName: projectConfig?.projectName || basename(workspaceDir),
    languages: Array.isArray(projectConfig?.languages) ? projectConfig.languages : [],
    constitutionExists: existsSync(constitutionPath),
    coverage,
    specs: specSummaries,
    inventory: {
      dbSchemas,
      services,
      repositories,
      integrations,
    },
  };
}

export function renderContextMapMarkdown(contextMap) {
  const { coverage, specs, inventory } = contextMap;
  const lines = [
    `# Brownfield Context Map — ${contextMap.projectName}`,
    "",
    `- **Generated**: ${contextMap.generatedAt}`,
    ...(contextMap.languages?.length > 0 ? [`- **Languages**: ${formatLanguagesLabel(contextMap.languages)}`] : []),
    `- **Constitution**: ${contextMap.constitutionExists ? "`.sdd/project/constitution.md` (present)" : "Missing"}`,
    `- **Route Coverage**: ${coverage.covered}/${coverage.total} (${coverage.coveragePct.toFixed(1)}%) — ${coverage.api.total} API routes, ${coverage.pages.total} UI pages`,
    `- **Specs**: ${specs.length} | **Schemas**: ${inventory.dbSchemas.length} | **Services**: ${inventory.services.length} | **Repositories**: ${inventory.repositories.length} | **Integrations**: ${inventory.integrations.length}`,
    "",
    "## Spec Ownership Directory",
    "",
    "| Spec | Slug | Phase | Scenarios | Routes Owned | Changes Log |",
    "| :--- | :--- | :--- | ---: | ---: | :--- |",
  ];

  for (const s of specs) {
    lines.push(
      `| \`${s.specId}\` | ${s.featureSlug} | \`${s.phase}\` | ${s.scenarios} | ${s.ownedRoutes} | ${s.hasChangesLog ? "`changes.md`" : "—"} |`,
    );
  }

  const apiRoutes = coverage.routes.filter((r) => r.kind === "api");
  const pageRoutes = coverage.routes.filter((r) => r.kind === "page");

  if (apiRoutes.length > 0) {
    lines.push("", "## API Routes -> Owning Spec", "", "| Route | Spec(s) | Source File |", "| :--- | :--- | :--- |");
    for (const r of apiRoutes) {
      const owners = r.coveredBy.length > 0 ? r.coveredBy.map((id) => `\`${id}\``).join(", ") : "**UNCOVERED**";
      lines.push(`| \`${r.route}\` | ${owners} | \`${r.file}\` |`);
    }
  }

  if (pageRoutes.length > 0) {
    lines.push("", "## UI Pages -> Owning Spec", "", "| Route | Spec(s) | Source File |", "| :--- | :--- | :--- |");
    for (const r of pageRoutes) {
      const owners = r.coveredBy.length > 0 ? r.coveredBy.map((id) => `\`${id}\``).join(", ") : "**UNCOVERED**";
      lines.push(`| \`${r.route}\` | ${owners} | \`${r.file}\` |`);
    }
  }

  const appendListSection = (title, items) => {
    lines.push("", `## ${title}`, "");
    if (items.length === 0) {
      lines.push("- None");
      return;
    }
    for (const item of items) {
      lines.push(`- \`${item}\``);
    }
  };

  appendListSection("Database Schemas (`src/db/schemas`)", inventory.dbSchemas);
  appendListSection("Domain Services (`src/services`)", inventory.services);
  appendListSection("Repositories (`src/repositories`)", inventory.repositories);
  appendListSection("Integrations (`src/integrations`)", inventory.integrations);

  lines.push("");
  return lines.join("\n");
}
