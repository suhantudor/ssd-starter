import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

import { matchesPathPatterns } from "./glob.mjs";
import { resolveGroupedPrefix } from "./grouping.mjs";
import {
  listAllSpecs,
  loadBudgetConfig,
  resolveIdPrefix,
  upsertSpecBudget,
  writeJsonSafe,
} from "./sdd-utils.mjs";

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".sdd",
  "dist",
  "build",
  ".next",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  "vendor",
]);

export const DEFAULT_SURFACE_TEMPLATE_MAP = {
  api: { template: "backend/api.feature", filename: "api.feature" },
  ui: { template: "frontend/ui.feature", filename: "ui.feature" },
  flows: { template: "frontend/flows.feature", filename: "flows.feature" },
  webhooks: { template: "backend/webhooks.feature", filename: "webhooks.feature" },
  security: { template: "backend/security.feature", filename: "security.feature" },
  integrations: { template: "backend/integrations.feature", filename: "integrations.feature" },
  cli: { template: "backend/cli.feature", filename: "cli.feature" },
  a11y: { template: "frontend/a11y.feature", filename: "a11y.feature" },
  seo: { template: "frontend/seo.feature", filename: "seo.feature" },
  mobile: { template: "frontend/mobile.feature", filename: "mobile.feature" },
  performance: { template: "frontend/performance.feature", filename: "performance.feature" },
  responsive: { template: "frontend/responsive.feature", filename: "responsive.feature" },
  resilience: { template: "frontend/resilience.feature", filename: "resilience.feature" },
  theming: { template: "frontend/theming.feature", filename: "theming.feature" },
  i18n: { template: "frontend/i18n.feature", filename: "i18n.feature" },
  data: { template: "database/data.feature", filename: "data.feature" },
  infra: { template: "devops/infra.feature", filename: "infra.feature" },
  "ci-cd": { template: "devops/ci-cd.feature", filename: "ci-cd.feature" },
  environments: { template: "environments/environments.feature", filename: "environments.feature" },
  database: { template: "database/database.feature", filename: "database.feature" },
};

export const FOUNDATION_SPECS = [
  {
    order: 1,
    slug: "environments",
    title: "Environments & Runtime Config",
    surfaces: ["environments"],
    matchPatterns: [
      ".env.example",
      ".env.template",
      ".env.local.example",
      ".env.schema",
      "cloudflare-env.d.ts",
      "src/env.*",
      "src/lib/env.*",
      "src/config/env.*",
      "config/env.*",
    ],
  },
  {
    order: 2,
    slug: "devops",
    title: "DevOps, CI/CD & Infrastructure",
    surfaces: ["infra", "ci-cd"],
    matchPatterns: [
      ".github/workflows/**",
      ".gitlab-ci.yml",
      ".circleci/**",
      "Dockerfile*",
      "docker-compose*.yml",
      "docker-compose*.yaml",
      "wrangler.jsonc",
      "wrangler.toml",
      "open-next.config.*",
      "custom-worker.*",
      "biome.jsonc",
      "biome.json",
      "infra/**",
      "terraform/**",
      "k8s/**",
      "helm/**",
      "vercel.json",
      "fly.toml",
      "firebase.json",
      "apphosting.yaml",
      "render.yaml",
      "railway.json",
    ],
  },
  {
    order: 3,
    slug: "database",
    title: "Database Foundation",
    surfaces: ["database"],
    matchPatterns: [
      "drizzle.config.*",
      "prisma/schema.prisma",
      "alembic.ini",
      "knexfile.*",
      "typeorm.config.*",
      "src/db/index.*",
      "src/db/client.*",
      "src/db/cliClient.*",
      "src/db/transaction.*",
      "src/db/d1Rest.*",
      "src/db/seed.*",
      "db/index.*",
      "db/client.*",
      "db/seed.*",
    ],
  },
  {
    order: 4,
    slug: "backend",
    title: "Backend Core & Platform Shell",
    surfaces: ["api", "security"],
    matchPatterns: [
      "src/server.*",
      "src/app.*",
      "src/middleware.*",
      "middleware.*",
      "src/proxy.*",
      "proxy.*",
      "src/auth/**",
      "src/logger/**",
      "src/lib/auth.*",
      "src/auth.*",
      "app/main.py",
      "cmd/*/main.go",
      "internal/server/**",
    ],
    healthRoutePattern: /^\/(api\/)?(health|healthz|ready|readyz)(\/|$)/i,
  },
  {
    order: 5,
    slug: "frontend",
    title: "Frontend Core & App Shell",
    surfaces: ["ui", "a11y", "responsive", "resilience", "performance"],
    matchPatterns: [
      "next.config.*",
      "vite.config.*",
      "tailwind.config.*",
      "postcss.config.*",
      "src/app/layout.*",
      "app/layout.*",
      "src/app/globals.css",
      "app/globals.css",
      "src/app/global-error.*",
      "app/global-error.*",
      "src/app/loading.*",
      "app/loading.*",
      "src/styles/**",
      "src/App.*",
      "src/app/error.*",
      "src/app/not-found.*",
    ],
  },
];

export const FOUNDATION_SLUGS = FOUNDATION_SPECS.map((f) => f.slug);

function normalizeCustomFoundations(customFoundations = []) {
  if (!Array.isArray(customFoundations)) {
    return [];
  }
  const builtInSlugs = new Set(FOUNDATION_SLUGS);
  const out = [];
  let nextOrder = FOUNDATION_SPECS.length + 1;
  for (const item of customFoundations) {
    if (!item || typeof item !== "object" || typeof item.slug !== "string") {
      continue;
    }
    const slug = item.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-");
    if (!slug || builtInSlugs.has(slug) || out.some((f) => f.slug === slug)) {
      continue;
    }
    out.push({
      order: nextOrder,
      slug,
      title: typeof item.title === "string" && item.title.trim() ? item.title.trim() : slug,
      surfaces: Array.isArray(item.surfaces) && item.surfaces.length > 0 ? item.surfaces : ["infra"],
      matchPatterns: Array.isArray(item.matchPatterns) ? item.matchPatterns : [],
    });
    nextOrder += 1;
  }
  return out;
}

export function getAllFoundationDefs(customFoundations = []) {
  return [...FOUNDATION_SPECS, ...normalizeCustomFoundations(customFoundations)];
}

export function parseFoundationsFlag(raw, customFoundations = []) {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return null;
  }
  const allDefs = getAllFoundationDefs(customFoundations);
  const validSlugs = allDefs.map((f) => f.slug);
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "all" || trimmed === "auto") {
    return validSlugs;
  }
  const requested = Array.from(
    new Set(
      trimmed
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  if (requested.length === 0) {
    return null;
  }
  const invalid = requested.filter((slug) => !validSlugs.includes(slug));
  if (invalid.length > 0) {
    throw new Error(
      `Unsupported foundation(s): ${invalid.join(", ")}. Valid values: ${validSlugs.join(", ")}, all.`,
    );
  }
  return requested;
}

export function resolveFoundationDefs(projectConfig, requestedOverride = undefined) {
  const custom = projectConfig?.discovery?.customFoundations || [];
  const allDefs = getAllFoundationDefs(custom);
  const bySlug = new Map(allDefs.map((f) => [f.slug, f]));

  if (requestedOverride === false) {
    return [];
  }
  if (Array.isArray(requestedOverride)) {
    return requestedOverride
      .map((s) => bySlug.get(String(s).trim().toLowerCase()))
      .filter(Boolean);
  }

  const cfgFoundations = projectConfig?.discovery?.foundations;
  if (cfgFoundations === false) {
    return [];
  }
  if (Array.isArray(cfgFoundations)) {
    return cfgFoundations
      .map((s) => bySlug.get(String(s).trim().toLowerCase()))
      .filter(Boolean);
  }
  return allDefs;
}

export function isFoundationSpec(specOrState) {
  const state = specOrState?.state && typeof specOrState.state === "object" ? specOrState.state : specOrState;
  if (!state || typeof state !== "object") {
    return false;
  }
  return String(state.type || "").toLowerCase() === "foundation" || String(state.domain || "").toLowerCase() === "foundation";
}

function walkWorkspaceFiles(workspaceDir, dirPath = workspaceDir, out = []) {
  if (!existsSync(dirPath)) {
    return out;
  }
  let entries;
  try {
    entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return out;
  }
  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      walkWorkspaceFiles(workspaceDir, fullPath, out);
    } else if (entry.isFile()) {
      const rel = relative(workspaceDir, fullPath).replaceAll("\\", "/");
      out.push(rel);
    }
  }
  return out;
}

export function scanFoundationFiles(workspaceDir, projectConfig, defsOverride = null, options = {}) {
  const defs = Array.isArray(defsOverride) ? defsOverride : resolveFoundationDefs(projectConfig);
  const basePrefix = resolveIdPrefix(projectConfig);
  const groupedInfo = resolveGroupedPrefix(projectConfig, {
    basePrefix,
    isFoundation: true,
    forceGrouped: Boolean(options.grouped),
  });
  const idPrefix = groupedInfo.prefix;
  const claimedFiles = new Set();

  if (defs.length === 0) {
    return { foundations: [], claimedFiles };
  }

  const allFiles = walkWorkspaceFiles(workspaceDir);
  const detectedBySlug = new Map(defs.map((d) => [d.slug, []]));

  for (const relFile of allFiles) {
    for (const def of defs) {
      if (Array.isArray(def.matchPatterns) && def.matchPatterns.length > 0 && matchesPathPatterns(relFile, def.matchPatterns)) {
        detectedBySlug.get(def.slug).push(relFile);
        claimedFiles.add(relFile);
        break;
      }
    }
  }

  // Collision-safe ID allocation for brownfield repos
  const existingSpecs = listAllSpecs(workspaceDir, projectConfig, { includeArchived: true });
  const idRe = new RegExp(`^${idPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)$`, "i");
  const usedIds = new Set();
  let maxNum = 0;
  for (const spec of existingSpecs) {
    const id = String(spec.state?.specId || "").trim().toUpperCase();
    if (!id) continue;
    usedIds.add(id);
    const match = id.match(idRe);
    if (match) {
      maxNum = Math.max(maxNum, Number(match[1]));
    }
  }

  const foundations = defs.map((def, idx) => {
    const order = Number.isInteger(def.order) && def.order > 0 ? def.order : idx + 1;
    const detectedFiles = detectedBySlug.get(def.slug) || [];
    const existingFoundation = existingSpecs.find(
      (s) => isFoundationSpec(s) && String(s.state?.featureSlug || "").toLowerCase() === def.slug,
    );

    let specId;
    if (existingFoundation?.state?.specId) {
      specId = String(existingFoundation.state.specId).trim().toUpperCase();
    } else {
      const preferredId = `${idPrefix}-${String(order).padStart(3, "0")}`;
      if (!usedIds.has(preferredId)) {
        specId = preferredId;
        maxNum = Math.max(maxNum, order);
      } else {
        maxNum += 1;
        specId = `${idPrefix}-${String(maxNum).padStart(3, "0")}`;
      }
    }
    usedIds.add(specId);

    return {
      order,
      slug: def.slug,
      title: def.title,
      specId,
      type: "foundation",
      domain: "foundation",
      group: "foundation",
      ...(groupedInfo.groupCode ? { groupCode: groupedInfo.groupCode } : {}),
      surfaces: [...def.surfaces],
      matchPatterns: [...(def.matchPatterns || [])],
      detectedFiles,
      ownedPaths: [...detectedFiles],
      routes: [],
      schemas: [],
      services: [],
      repositories: [],
      integrations: [],
      hasWebhooks: false,
      hasAuth: false,
    };
  });

  return { foundations, claimedFiles };
}

export function ensureScopeTag(featureContent, allowedScopes = [], defaultScope = "@web") {
  const scope = defaultScope || (Array.isArray(allowedScopes) && allowedScopes[0]) || "@web";
  let content = String(featureContent || "").replaceAll("@web", scope);
  if (!Array.isArray(allowedScopes) || allowedScopes.length === 0) {
    return content;
  }

  const lines = content.split(/\r?\n/);
  const tagLineIdx = lines.findIndex((line) => line.trim().startsWith("@"));
  if (tagLineIdx === -1) {
    return `${scope}\n${content}`;
  }
  const tokens = lines[tagLineIdx].trim().split(/\s+/);
  const hasAllowed = tokens.some((tok) => allowedScopes.includes(tok));
  if (!hasAllowed) {
    lines[tagLineIdx] = `${scope} ${lines[tagLineIdx].trim()}`;
    content = lines.join("\n");
  }
  return content;
}

export function resolveFoundationTemplateDir(workspaceDir, slug, coreDir = null) {
  const projectGrouped = join(workspaceDir, ".sdd", "project", "templates", slug);
  if (existsSync(join(projectGrouped, "spec.md"))) {
    return projectGrouped;
  }
  const projectLegacy = join(workspaceDir, ".sdd", "project", "templates", "foundations", slug);
  if (existsSync(join(projectLegacy, "spec.md"))) {
    return projectLegacy;
  }
  const effectiveCore = coreDir || resolve(import.meta.dirname, "..", "..");
  const coreGrouped = join(effectiveCore, "templates", slug);
  if (existsSync(join(coreGrouped, "spec.md"))) {
    return coreGrouped;
  }
  return null;
}

export function resolveCoreTemplateFile(workspaceDir, fileName, coreDir = null) {
  const flatName = basename(fileName);
  const projectTemplatesRoot = join(workspaceDir, ".sdd", "project", "templates");
  const effectiveCore = coreDir || resolve(import.meta.dirname, "..", "..");
  const coreTemplatesRoot = join(effectiveCore, "templates");

  const candidates = [
    join(projectTemplatesRoot, fileName),
    ...(flatName !== fileName ? [join(projectTemplatesRoot, flatName)] : []),
    ...(fileName === "backend/api.feature" ? [join(projectTemplatesRoot, "feature.feature")] : []),
    join(coreTemplatesRoot, fileName),
    ...(flatName !== fileName ? [join(coreTemplatesRoot, flatName)] : []),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return join(coreTemplatesRoot, fileName);
}

export function formatOwnedFilesMarkdown(ownedPaths = []) {
  if (!Array.isArray(ownedPaths) || ownedPaths.length === 0) {
    return "- None detected yet *(add paths to `state.json` `ownedPaths` as files are created)*";
  }
  return ownedPaths.map((p) => `- \`${p}\``).join("\n");
}

function buildSurfaceMap(projectConfig, surfaceTemplateMap) {
  if (surfaceTemplateMap && typeof surfaceTemplateMap === "object") {
    return surfaceTemplateMap;
  }
  const merged = { ...DEFAULT_SURFACE_TEMPLATE_MAP };
  if (projectConfig?.surfaces && typeof projectConfig.surfaces === "object") {
    for (const [key, def] of Object.entries(projectConfig.surfaces)) {
      if (def && typeof def === "object" && typeof def.template === "string") {
        const cleanKey = key.trim().toLowerCase();
        merged[cleanKey] = {
          template: def.template,
          filename: typeof def.filename === "string" ? def.filename : `${cleanKey}.feature`,
        };
      }
    }
  }
  return merged;
}

export function scaffoldFoundationSpecs(
  workspaceDir,
  projectConfig,
  { force = false, foundations = undefined, coreDir = null, surfaceTemplateMap = null, grouped = false } = {},
) {
  const defs = resolveFoundationDefs(projectConfig, foundations);
  const { foundations: candidates } = scanFoundationFiles(workspaceDir, projectConfig, defs, { grouped });
  const specsRoot = resolve(workspaceDir, projectConfig.specsDir || ".sdd/project/specs");
  const budgetConfig = loadBudgetConfig(workspaceDir, projectConfig);
  const allowedScopes = Array.isArray(projectConfig.bdd?.scopes) ? projectConfig.bdd.scopes : [];
  const defaultScope = allowedScopes[0] || "@web";
  const effectiveSurfaceMap = buildSurfaceMap(projectConfig, surfaceTemplateMap);
  const existingSpecs = listAllSpecs(workspaceDir, projectConfig, { includeArchived: true });

  mkdirSync(specsRoot, { recursive: true });
  const createdSpecs = [];
  const skippedSpecs = [];

  for (const candidate of candidates) {
    const specDir = join(specsRoot, `${candidate.specId}-${candidate.slug}`);
    const statePath = join(specDir, "state.json");
    const existingBySlug = existingSpecs.find(
      (s) => String(s.state?.featureSlug || "").toLowerCase() === candidate.slug && isFoundationSpec(s),
    );
    if ((existsSync(statePath) || existingBySlug) && !force) {
      skippedSpecs.push(existingBySlug?.state?.specId || candidate.specId);
      continue;
    }

    mkdirSync(join(specDir, "scenarios"), { recursive: true });
    writeJsonSafe(statePath, {
      specId: candidate.specId,
      featureSlug: candidate.slug,
      type: "foundation",
      domain: "foundation",
      group: "foundation",
      ...(candidate.groupCode ? { groupCode: candidate.groupCode } : {}),
      ownedPaths: candidate.detectedFiles,
      active: false,
      phase: "SPEC",
      approved: false,
      approvedAt: null,
      approvedHash: null,
      activeTask: null,
      budgetUsd: budgetConfig.defaults.budgetUsd,
      softWarnPct: budgetConfig.defaults.softWarnPct,
      hardStopPct: budgetConfig.defaults.hardStopPct,
      budgetHardCapBypass: budgetConfig.defaults.hardCapBypass,
    });

    const tplDir = resolveFoundationTemplateDir(workspaceDir, candidate.slug, coreDir);
    const specTplPath = tplDir ? join(tplDir, "spec.md") : resolveCoreTemplateFile(workspaceDir, "spec.md", coreDir);
    const specTemplate = readFileSync(specTplPath, "utf8");
    const specMd = specTemplate
      .replaceAll("<ID>", candidate.specId)
      .replaceAll("<Feature Title>", candidate.title)
      .replaceAll("<Owned Files>", formatOwnedFilesMarkdown(candidate.detectedFiles));
    writeFileSync(join(specDir, "spec.md"), specMd, "utf8");

    const tasksTplPath =
      tplDir && existsSync(join(tplDir, "tasks.md"))
        ? join(tplDir, "tasks.md")
        : resolveCoreTemplateFile(workspaceDir, "tasks.md", coreDir);
    if (existsSync(tasksTplPath)) {
      const tasksTemplate = readFileSync(tasksTplPath, "utf8");
      const tasksMd = tasksTemplate
        .replaceAll("<ID>", candidate.specId)
        .replaceAll("<Feature Title>", candidate.title);
      writeFileSync(join(specDir, "tasks.md"), tasksMd, "utf8");
    }

    for (const surface of candidate.surfaces) {
      const surfaceDef = effectiveSurfaceMap[surface];
      if (!surfaceDef) {
        continue;
      }
      const featureTplPath = resolveCoreTemplateFile(workspaceDir, surfaceDef.template, coreDir);
      if (!existsSync(featureTplPath)) {
        continue;
      }
      const rawFeature = readFileSync(featureTplPath, "utf8")
        .replaceAll("<ID>", candidate.specId)
        .replaceAll("<Feature Title>", candidate.title);
      const featureText = ensureScopeTag(rawFeature, allowedScopes, defaultScope);
      writeFileSync(join(specDir, "scenarios", surfaceDef.filename), featureText, "utf8");
    }

    upsertSpecBudget(workspaceDir, projectConfig, candidate.specId, budgetConfig.defaults.budgetUsd);
    createdSpecs.push(candidate.specId);
  }

  return { createdSpecs, skippedSpecs, foundations: candidates };
}
