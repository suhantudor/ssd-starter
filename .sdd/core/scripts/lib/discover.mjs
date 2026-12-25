import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

import { matchesPathPatterns } from "./glob.mjs";
import { classifyDiscoveredRoutes, matchFileToConfiguredGroup } from "./grouping.mjs";
import {
  isFoundationSpec,
  resolveFoundationDefs,
  scaffoldFoundationSpecs,
  scanFoundationFiles,
} from "./foundations.mjs";
import {
  buildContextMap,
  discoverProjectRoutes,
  listAllSpecs,
  loadBudgetConfig,
  readJsonSafe,
  renderContextMapMarkdown,
  resolveIdPrefix,
  scanSurfaceCoverage,
  upsertSpecBudget,
  writeJsonSafe,
} from "./sdd-utils.mjs";

const DOMAIN_STOP_WORDS = new Set(["api", "admin", "customer", "web", "v1", "v2", "internal", "public", "private", "app"]);

function toSlug(raw) {
  return (
    String(raw || "")
      .replace(/([a-z])([A-Z])/g, "$1-$2")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "general"
  );
}

function toTitle(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

function listFilesShallow(dirPath) {
  if (!existsSync(dirPath)) {
    return [];
  }
  return readdirSync(dirPath, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

function scanModelFiles(workspaceDir) {
  const models = [];
  const seen = new Set();
  const add = (name, file) => {
    const key = `${name}:${file}`;
    if (!seen.has(key)) {
      seen.add(key);
      models.push({ name, file });
    }
  };

  for (const file of [join(workspaceDir, "prisma", "schema.prisma"), join(workspaceDir, "schema.prisma")]) {
    if (!existsSync(file)) continue;
    const content = readFileSync(file, "utf8");
    const re = /^\s*model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/gm;
    let match = re.exec(content);
    while (match !== null) {
      add(match[1], relative(workspaceDir, file).replaceAll("\\", "/"));
      match = re.exec(content);
    }
  }

  for (const rel of ["app/models.py", "src/models.py", "models.py"]) {
    const file = join(workspaceDir, rel);
    if (!existsSync(file)) continue;
    const content = readFileSync(file, "utf8");
    const re = /^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*(?:Base|Model|SQLModel|Document)[^)]*\)/gm;
    let match = re.exec(content);
    while (match !== null) {
      add(match[1], rel);
      match = re.exec(content);
    }
  }

  return models;
}

function scanDirectoryModules(workspaceDir, relCandidates) {
  const found = [];
  const seen = new Set();
  for (const rel of relCandidates) {
    const abs = join(workspaceDir, rel);
    if (!existsSync(abs)) {
      continue;
    }
    for (const entry of listFilesShallow(abs)) {
      if (/^index\.(ts|js|mjs|py|go)$/.test(entry)) {
        continue;
      }
      const fileRel = `${rel}/${entry}`.replaceAll("\\", "/");
      if (!seen.has(fileRel)) {
        seen.add(fileRel);
        found.push({ name: entry.replace(/\.[^.]+$/, ""), file: fileRel });
      }
    }
  }
  return found;
}

function scanErrorCodes(workspaceDir, projectConfig) {
  const hits = new Set();
  const candidates = [
    join(workspaceDir, "src", "models"),
    join(workspaceDir, "src", "errors"),
    join(workspaceDir, "app", "errors"),
    join(workspaceDir, "internal", "errors"),
    join(workspaceDir, "pkg", "errors"),
  ];
  let customRe = null;
  if (typeof projectConfig?.conventions?.errorCodePattern === "string" && projectConfig.conventions.errorCodePattern.trim()) {
    try {
      customRe = new RegExp(`\\b(?:${projectConfig.conventions.errorCodePattern.trim()})\\b`, "g");
    } catch {
      customRe = null;
    }
  }
  const re = customRe || /\bERR_[A-Z0-9_]+\b/g;
  for (const dir of candidates) {
    if (!existsSync(dir)) {
      continue;
    }
    for (const entry of listFilesShallow(dir)) {
      const full = join(dir, entry);
      let content;
      try {
        content = readFileSync(full, "utf8");
      } catch {
        continue;
      }
      re.lastIndex = 0;
      const matches = content.match(re);
      if (matches) {
        for (const m of matches.slice(0, 12)) {
          hits.add(m);
        }
      }
    }
  }
  return Array.from(hits).sort().slice(0, 30);
}

function detectAuthHints(workspaceDir) {
  const hints = [];
  const add = (label) => {
    if (!hints.includes(label)) hints.push(label);
  };
  const pkgPath = join(workspaceDir, "package.json");
  const pkg = readJsonSafe(pkgPath, null);
  const deps = { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) };
  for (const [lib, label] of [
    ["better-auth", "Better Auth"],
    ["next-auth", "NextAuth"],
    ["@clerk/nextjs", "Clerk"],
    ["jsonwebtoken", "JWT"],
    ["passport", "Passport"],
    ["firebase-admin", "Firebase Admin Auth"],
  ]) {
    if (deps[lib]) add(label);
  }

  for (const [file, checks] of [
    ["pyproject.toml", [["authlib", "Authlib"], ["python-jose", "JWT"], ["django", "Django Auth"], ["fastapi", "FastAPI OAuth2"]]],
    ["requirements.txt", [["authlib", "Authlib"], ["python-jose", "JWT"], ["pyjwt", "JWT"], ["django", "Django Auth"]]],
    ["go.mod", [["golang-jwt", "JWT"], ["goth", "Goth OAuth"], ["firebase.google.com/go", "Firebase Auth"]]],
    ["Gemfile", [["devise", "Devise"], ["omniauth", "OmniAuth"]]],
    ["composer.json", [["laravel/sanctum", "Laravel Sanctum"], ["laravel/passport", "Laravel Passport"]]],
    ["Cargo.toml", [["jsonwebtoken", "JWT"], ["axum-login", "Axum Login"]]],
  ]) {
    const abs = join(workspaceDir, file);
    if (!existsSync(abs)) continue;
    const text = readFileSync(abs, "utf8").toLowerCase();
    for (const [needle, label] of checks) {
      if (text.includes(needle)) add(label);
    }
  }

  return hints;
}

function inferDomainSlugFromRoute(routePath) {
  const segments = String(routePath || "")
    .split("/")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith("[") && !s.startsWith(":") && !s.startsWith("{"));
  for (const seg of segments) {
    const clean = toSlug(seg);
    if (clean && !DOMAIN_STOP_WORDS.has(clean)) {
      return clean;
    }
  }
  return "general";
}

function inferDomainSlugFromName(rawName) {
  const cleaned = toSlug(
    String(rawName || "")
      .replace(/(Service|Repository|Repo|Schema|Model|Controller|Handler|Routes?)$/i, "")
      .replace(/(-service|-repository|-repo|-schema|-model|-controller|-handler|-routes?)$/i, ""),
  );
  return cleaned || "general";
}

function scanExistingDocs(workspaceDir) {
  const docs = [];
  if (existsSync(join(workspaceDir, "README.md"))) {
    docs.push("README.md");
  }
  const docsDir = join(workspaceDir, "docs");
  if (existsSync(docsDir)) {
    for (const file of listFilesShallow(docsDir)) {
      if (file.endsWith(".md")) {
        docs.push(`docs/${file}`);
      }
    }
  }
  return docs;
}

function findClosestClusterKey(clusters, candidate) {
  if (clusters.has(candidate)) {
    return candidate;
  }
  for (const key of clusters.keys()) {
    if (key === `${candidate}s` || candidate === `${key}s`) {
      return key;
    }
    if (key.length >= 4 && candidate.length >= 4 && (key.includes(candidate) || candidate.includes(key))) {
      return key;
    }
  }
  return null;
}

export function scanCodebase(workspaceDir, projectConfig) {
  const routes = discoverProjectRoutes(workspaceDir, projectConfig);
  const drizzleSchemas = scanDirectoryModules(workspaceDir, [
    "src/db/schemas",
    "src/db/schema",
    "db/schema",
    "drizzle",
    "migrations",
    "app/models",
    "internal/models",
  ]);
  const extraModels = scanModelFiles(workspaceDir);
  const schemas = [...drizzleSchemas, ...extraModels.map((m) => ({ name: m.name, file: m.file }))];
  const services = scanDirectoryModules(workspaceDir, ["src/services", "services", "app/services", "internal/services", "pkg/services"]);
  const repositories = scanDirectoryModules(workspaceDir, ["src/repositories", "repositories", "internal/repositories", "app/repositories"]);
  const integrations = scanDirectoryModules(workspaceDir, ["src/integrations", "integrations", "internal/integrations"]);
  const errorCodes = scanErrorCodes(workspaceDir, projectConfig);
  const authHints = detectAuthHints(workspaceDir);
  const docs = scanExistingDocs(workspaceDir);

  // Pass 1: Foundation file detection (IDs finalized after checking whether grouping is active)
  const foundationDefs = resolveFoundationDefs(projectConfig);
  const initialFoundations = scanFoundationFiles(workspaceDir, projectConfig, foundationDefs);
  const claimedFiles = new Set(initialFoundations.claimedFiles);
  const backendDef = foundationDefs.find((d) => d.slug === "backend");
  const healthRe = backendDef?.healthRoutePattern || null;
  const claimedHealthRoutes = [];
  if (initialFoundations.foundations.some((f) => f.slug === "backend") && healthRe) {
    for (const r of routes) {
      if (healthRe.test(String(r.route || ""))) {
        claimedHealthRoutes.push(r);
        if (r.file) {
          claimedFiles.add(String(r.file).replaceAll("\\", "/"));
        }
      }
    }
  }

  const isClaimed = (file) => claimedFiles.has(String(file || "").replaceAll("\\", "/"));
  const nonFoundationRoutes = routes.filter((r) => !isClaimed(r.file));
  const groupPlan = classifyDiscoveredRoutes(nonFoundationRoutes, projectConfig);

  const { foundations: foundationSpecs } = scanFoundationFiles(workspaceDir, projectConfig, foundationDefs, {
    grouped: groupPlan.active,
  });
  const backendSpec = foundationSpecs.find((f) => f.slug === "backend");
  if (backendSpec && claimedHealthRoutes.length > 0) {
    backendSpec.routes.push(...claimedHealthRoutes);
  }

  // Pass 2: Vertical domain scanner (excluding files claimed by foundations)
  const prefix = resolveIdPrefix(projectConfig);
  const clusters = new Map();
  const existingSpecs = listAllSpecs(workspaceDir, projectConfig, { includeArchived: true });
  const usedIds = new Set();
  for (const spec of [...existingSpecs, ...foundationSpecs.map((state) => ({ state }))]) {
    const id = String(spec.state?.specId || "").trim().toUpperCase();
    if (id) usedIds.add(id);
  }

  let domainSpecs = [];
  if (groupPlan.active) {
    const ensureGroupedCluster = (groupName, domainSlug) => {
      const dKey = toSlug(domainSlug);
      const clusterKey = `${groupName}::${dKey}`;
      if (!clusters.has(clusterKey)) {
        const meta = groupPlan.groupsMeta.get(groupName) || {
          group: groupName,
          groupCode: "",
          label: toTitle(groupName),
          scope: "",
        };
        clusters.set(clusterKey, {
          slug: dKey,
          title: toTitle(dKey),
          type: "feature",
          domain: dKey,
          group: meta.group,
          groupCode: meta.groupCode,
          ...(meta.scope ? { scope: meta.scope } : {}),
          routes: [],
          schemas: [],
          services: [],
          repositories: [],
          integrations: [],
        });
      }
      return clusters.get(clusterKey);
    };

    const findMatchingGroupedCluster = (file, domainSlug) => {
      const fileGroup = matchFileToConfiguredGroup(file, projectConfig);
      if (fileGroup && groupPlan.groupsMeta.has(fileGroup)) {
        const exactKey = `${fileGroup}::${domainSlug}`;
        if (clusters.has(exactKey)) return clusters.get(exactKey);
        for (const [k, c] of clusters.entries()) {
          if (c.group === fileGroup && (c.domain === `${domainSlug}s` || domainSlug === `${c.domain}s`)) {
            return clusters.get(k);
          }
        }
        return ensureGroupedCluster(fileGroup, domainSlug);
      }

      // Check directory segments against detected group names (zero hardcoded framework paths)
      const dirTokens = String(file || "")
        .replaceAll("\\", "/")
        .split("/")
        .slice(0, -1)
        .map((p) => toSlug(p.replace(/^\(([^)]+)\)$/, "$1")));
      for (const tok of dirTokens) {
        if (groupPlan.groupsMeta.has(tok)) {
          const exactKey = `${tok}::${domainSlug}`;
          if (clusters.has(exactKey)) return clusters.get(exactKey);
        }
      }

      // Match by domain slug across existing clusters
      const matches = [];
      for (const c of clusters.values()) {
        if (c.domain === domainSlug) {
          matches.push(c);
        }
      }
      if (matches.length === 0) {
        for (const c of clusters.values()) {
          if (
            c.domain === `${domainSlug}s` ||
            domainSlug === `${c.domain}s` ||
            (c.domain.length >= 4 && domainSlug.length >= 4 && (c.domain.includes(domainSlug) || domainSlug.includes(c.domain)))
          ) {
            matches.push(c);
          }
        }
      }
      if (matches.length > 0) {
        return matches[0];
      }

      const fallbackGroup = groupPlan.groupsMeta.has(projectConfig?.grouping?.defaultGroup)
        ? projectConfig.grouping.defaultGroup
        : groupPlan.detectedGroups[0] || "web";
      return ensureGroupedCluster(fallbackGroup, domainSlug);
    };

    for (const r of nonFoundationRoutes) {
      const assignment = groupPlan.routeAssignments.get(`${r.kind}:${r.route}`);
      const gName = assignment?.group || groupPlan.detectedGroups[0] || "web";
      const dSlug = assignment?.domainSlug || inferDomainSlugFromRoute(r.route);
      ensureGroupedCluster(gName, dSlug).routes.push(r);
    }
    for (const s of schemas) {
      if (isClaimed(s.file)) continue;
      findMatchingGroupedCluster(s.file, inferDomainSlugFromName(s.name)).schemas.push(s);
    }
    for (const svc of services) {
      if (isClaimed(svc.file)) continue;
      findMatchingGroupedCluster(svc.file, inferDomainSlugFromName(svc.name)).services.push(svc);
    }
    for (const repo of repositories) {
      if (isClaimed(repo.file)) continue;
      findMatchingGroupedCluster(repo.file, inferDomainSlugFromName(repo.name)).repositories.push(repo);
    }
    for (const integ of integrations) {
      if (isClaimed(integ.file)) continue;
      findMatchingGroupedCluster(integ.file, inferDomainSlugFromName(integ.name)).integrations.push(integ);
    }

    const groupCounters = new Map();
    const nextGroupId = (groupCode) => {
      const fullPrefix = `${prefix}-${groupCode}`;
      if (!groupCounters.has(fullPrefix)) {
        const re = new RegExp(`^${fullPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)$`, "i");
        let maxN = 0;
        for (const id of usedIds) {
          const m = id.match(re);
          if (m) maxN = Math.max(maxN, Number(m[1]));
        }
        groupCounters.set(fullPrefix, maxN);
      }
      let nextN = groupCounters.get(fullPrefix);
      let candidate;
      do {
        nextN += 1;
        candidate = `${fullPrefix}-${String(nextN).padStart(3, "0")}`;
      } while (usedIds.has(candidate));
      groupCounters.set(fullPrefix, nextN);
      usedIds.add(candidate);
      return candidate;
    };

    domainSpecs = Array.from(clusters.values())
      .sort((a, b) => a.group.localeCompare(b.group) || a.slug.localeCompare(b.slug))
      .map((cluster) => ({
        specId: nextGroupId(cluster.groupCode),
        ...cluster,
        hasWebhooks: cluster.routes.some((r) => /webhook|stripe|callback/i.test(r.route)),
        hasAuth: cluster.routes.some((r) => /auth|signin|signup|login|session|otp/i.test(r.route)),
      }));
  } else {
    const ensureCluster = (slug) => {
      const key = toSlug(slug);
      if (!clusters.has(key)) {
        clusters.set(key, {
          slug: key,
          title: toTitle(key),
          type: "feature",
          domain: key,
          routes: [],
          schemas: [],
          services: [],
          repositories: [],
          integrations: [],
        });
      }
      return clusters.get(key);
    };

    for (const r of nonFoundationRoutes) {
      ensureCluster(inferDomainSlugFromRoute(r.route)).routes.push(r);
    }
    for (const s of schemas) {
      if (isClaimed(s.file)) continue;
      const slug = inferDomainSlugFromName(s.name);
      ensureCluster(findClosestClusterKey(clusters, slug) || slug).schemas.push(s);
    }
    for (const svc of services) {
      if (isClaimed(svc.file)) continue;
      const slug = inferDomainSlugFromName(svc.name);
      ensureCluster(findClosestClusterKey(clusters, slug) || slug).services.push(svc);
    }
    for (const repo of repositories) {
      if (isClaimed(repo.file)) continue;
      const slug = inferDomainSlugFromName(repo.name);
      ensureCluster(findClosestClusterKey(clusters, slug) || slug).repositories.push(repo);
    }
    for (const integ of integrations) {
      if (isClaimed(integ.file)) continue;
      const slug = inferDomainSlugFromName(integ.name);
      ensureCluster(findClosestClusterKey(clusters, slug) || slug).integrations.push(integ);
    }

    const idRe = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)$`, "i");
    let maxNum = foundationSpecs.length;
    for (const id of usedIds) {
      const match = id.match(idRe);
      if (match) {
        maxNum = Math.max(maxNum, Number(match[1]));
      }
    }

    const allocateNextId = () => {
      let candidate;
      do {
        maxNum += 1;
        candidate = `${prefix}-${String(maxNum).padStart(3, "0")}`;
      } while (usedIds.has(candidate));
      usedIds.add(candidate);
      return candidate;
    };

    domainSpecs = Array.from(clusters.values())
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .map((cluster) => ({
        specId: allocateNextId(),
        ...cluster,
        hasWebhooks: cluster.routes.some((r) => /webhook|stripe|callback/i.test(r.route)),
        hasAuth: cluster.routes.some((r) => /auth|signin|signup|login|session|otp/i.test(r.route)),
      }));
  }

  const candidateSpecs = [...foundationSpecs, ...domainSpecs];

  return {
    generatedAt: new Date().toISOString(),
    projectName: projectConfig?.projectName || basename(workspaceDir),
    idPrefix: prefix,
    groupingActive: groupPlan.active,
    groups: groupPlan.active ? Array.from(groupPlan.groupsMeta.values()) : [],
    languages: Array.isArray(projectConfig?.languages) ? projectConfig.languages : [],
    summary: {
      specs: candidateSpecs.length,
      foundations: foundationSpecs.length,
      routes: routes.length,
      apiRoutes: routes.filter((r) => r.kind === "api").length,
      pageRoutes: routes.filter((r) => r.kind === "page").length,
      schemas: schemas.length,
      services: services.length,
      repositories: repositories.length,
      integrations: integrations.length,
      errorCodesDetected: errorCodes.length,
      authHints,
      docs,
    },
    errorCodes,
    foundations: foundationSpecs,
    specs: candidateSpecs,
  };
}

export function resolveDiscoveryPlanPath(workspaceDir) {
  return join(workspaceDir, ".sdd", ".cache", "discovery-plan.json");
}

function renderSpecMarkdownFromCluster(spec) {
  const apiRoutes = spec.routes.filter((r) => r.kind === "api");
  const pageRoutes = spec.routes.filter((r) => r.kind === "page");
  const lines = [
    `# Spec \`${spec.specId}\`: ${spec.title}`,
    "",
    "- **Status**: `SPEC`",
    "- **Owner**: Discovered via `sdd discover`",
    `- **Target Budget**: From \`.sdd/project/budget.json\` (\`specs.${spec.specId}.budgetUsd\` or \`defaults.budgetUsd\`)`,
    "",
    "## 1. Domain Scope",
    "",
    `Auto-discovered domain covering **${spec.title}** (${spec.routes.length} routes, ${spec.schemas.length} schemas, ${spec.services.length} services).`,
    "",
    "## 2. Owned Surfaces",
    "",
    "### API Routes",
    ...(apiRoutes.length > 0 ? apiRoutes.map((r) => `- \`${r.route}\` (\`${r.file}\`)`) : ["- None"]),
    "",
    "### UI Pages",
    ...(pageRoutes.length > 0 ? pageRoutes.map((r) => `- \`${r.route}\` (\`${r.file}\`)`) : ["- None"]),
    "",
    "### Schemas / Models",
    ...(spec.schemas.length > 0 ? spec.schemas.map((s) => `- \`${s.name}\` (\`${s.file}\`)`) : ["- None"]),
    "",
    "### Services & Repositories",
    ...(spec.services.length + spec.repositories.length > 0
      ? [...spec.services.map((s) => `- \`${s.file}\``), ...spec.repositories.map((r) => `- \`${r.file}\``)]
      : ["- None"]),
    "",
    "## 3. Open Questions & Clarifications",
    "",
    `- [NEEDS CLARIFICATION: Document core invariants, RBAC rules, and error contracts — or run \`sdd discover --enrich --spec ${spec.specId}\`]`,
    "",
  ];
  return lines.join("\n");
}

function renderBaselineFeature(spec, defaultScope, kind) {
  const routes = spec.routes.filter((r) => r.kind === kind).slice(0, 25);
  if (routes.length === 0) {
    return null;
  }
  const surfaceTag = kind === "api" ? "@api" : "@ui";
  const lines = [
    `${defaultScope} ${surfaceTag} @spec:${spec.specId}`,
    `Feature: ${spec.title} (${kind.toUpperCase()})`,
    "",
  ];
  routes.forEach((routeItem, idx) => {
    const stepVerb =
      kind === "api"
        ? `I send a GET request to "${routeItem.route}"`
        : `I navigate to "${routeItem.route}"`;
    const expectStep =
      kind === "api" ? "the response status should be 200" : "the page should load successfully";
    lines.push(
      "  @happy-path @discovered",
      `  Scenario: Baseline ${kind.toUpperCase()} route ${idx + 1} (${routeItem.route})`,
      `    When ${stepVerb}`,
      `    Then ${expectStep}`,
      "",
    );
  });
  return lines.join("\n");
}

export function runDiscover(workspaceDir, projectConfig, flags) {
  const planPath = resolveDiscoveryPlanPath(workspaceDir);
  const modeScaffold = Boolean(flags.scaffold);
  const modeDiff = Boolean(flags.diff);
  const modeEnrich = Boolean(flags.enrich);
  const force = Boolean(flags.force);

  if (modeDiff) {
    const coverage = scanSurfaceCoverage(workspaceDir, projectConfig);
    const plan = scanCodebase(workspaceDir, projectConfig);
    const existingSpecs = listAllSpecs(workspaceDir, projectConfig);
    const { foundations: scannedFoundations } = scanFoundationFiles(workspaceDir, projectConfig);
    const uncoveredFoundationFiles = [];

    for (const f of scannedFoundations) {
      const existingSpec =
        existingSpecs.find(
          (s) => isFoundationSpec(s) && String(s.state?.featureSlug || "").toLowerCase() === f.slug,
        ) ||
        existingSpecs.find((s) => String(s.state?.featureSlug || "").toLowerCase() === f.slug);
      const owned = Array.isArray(existingSpec?.state?.ownedPaths) ? existingSpec.state.ownedPaths : [];
      for (const file of f.detectedFiles) {
        if (!existingSpec || !matchesPathPatterns(file, owned)) {
          uncoveredFoundationFiles.push({
            file,
            foundation: f.slug,
            specId: existingSpec?.state?.specId || f.specId,
            missingSpec: !existingSpec,
          });
        }
      }
    }

    const diff = {
      specsCount: existingSpecs.length,
      uncoveredRoutes: coverage.uncoveredRoutes,
      uncoveredFoundationFiles,
      suggestedDomains: plan.specs
        .filter((spec) => spec.type !== "foundation")
        .map((spec) => ({
          slug: spec.slug,
          uncoveredCount: spec.routes.filter((r) =>
            coverage.uncoveredRoutes.some((u) => u.kind === r.kind && u.route === r.route),
          ).length,
        }))
        .filter((s) => s.uncoveredCount > 0),
    };

    if (flags.json) {
      process.stdout.write(`${JSON.stringify(diff, null, 2)}\n`);
      return;
    }

    const lines = [
      `SDD Discovery Diff (${existingSpecs.length} specs)`,
      `Uncovered routes: ${coverage.uncoveredRoutes.length}/${coverage.total}`,
    ];
    for (const item of coverage.uncoveredRoutes.slice(0, 40)) {
      lines.push(`  - [${item.kind.toUpperCase()}] ${item.route} (${item.file})`);
    }
    if (coverage.uncoveredRoutes.length > 40) {
      lines.push(`  ...and ${coverage.uncoveredRoutes.length - 40} more`);
    }
    if (uncoveredFoundationFiles.length > 0) {
      lines.push(`Uncovered foundation files: ${uncoveredFoundationFiles.length}`);
      for (const item of uncoveredFoundationFiles.slice(0, 40)) {
        lines.push(
          `  - [${item.foundation}] ${item.file} -> ${item.specId}${item.missingSpec ? " (missing spec)" : ""}`,
        );
      }
    }
    if (diff.suggestedDomains.length > 0) {
      lines.push("Suggested domains with uncovered routes:");
      for (const s of diff.suggestedDomains) {
        lines.push(`  - ${s.slug}: ${s.uncoveredCount} uncovered route(s)`);
      }
    }
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }

  const plan =
    !force && modeScaffold && existsSync(planPath)
      ? readJsonSafe(planPath, null) || scanCodebase(workspaceDir, projectConfig)
      : scanCodebase(workspaceDir, projectConfig);

  writeJsonSafe(planPath, plan);

  if (modeEnrich) {
    const filter = typeof flags.spec === "string" ? flags.spec.trim().toLowerCase() : "";
    const targets = filter
      ? plan.specs.filter((s) => s.specId.toLowerCase() === filter || s.slug.toLowerCase() === filter)
      : plan.specs;
    const briefs = targets.map((spec) => ({
      specId: spec.specId,
      slug: spec.slug,
      title: spec.title,
      type: spec.type || "feature",
      filesToRead: [
        ...(Array.isArray(spec.ownedPaths) ? spec.ownedPaths : []),
        ...spec.routes.map((r) => r.file),
        ...spec.schemas.map((s) => s.file),
        ...spec.services.map((s) => s.file),
        ...spec.repositories.map((r) => r.file),
      ].slice(0, 40),
      targetOutputs: [
        `.sdd/project/specs/${spec.specId}-${spec.slug}/spec.md`,
        `.sdd/project/specs/${spec.specId}-${spec.slug}/tasks.md`,
        `.sdd/project/specs/${spec.specId}-${spec.slug}/scenarios/*.feature`,
      ],
    }));

    if (flags.json) {
      process.stdout.write(`${JSON.stringify({ briefs }, null, 2)}\n`);
      return;
    }

    const lines = [
      `SDD Enrichment Brief (${briefs.length} spec(s))`,
      "Use the sdd-architect subagent with these file lists to populate spec.md contracts and negative Gherkin scenarios:",
      "",
    ];
    for (const brief of briefs) {
      lines.push(`## ${brief.specId} — ${brief.title}`);
      lines.push(`- Targets: ${brief.targetOutputs.join(", ")}`);
      lines.push(
        `- Source files (${brief.filesToRead.length}): ${brief.filesToRead.slice(0, 8).join(", ")}${brief.filesToRead.length > 8 ? ", ..." : ""}`,
      );
      lines.push("");
    }
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }

  if (modeScaffold) {
    const specsRoot = resolve(workspaceDir, projectConfig.specsDir || ".sdd/project/specs");
    const defaultScope =
      Array.isArray(projectConfig.bdd?.scopes) && projectConfig.bdd.scopes[0] ? projectConfig.bdd.scopes[0] : "@web";
    const budgetConfig = loadBudgetConfig(workspaceDir, projectConfig);
    mkdirSync(specsRoot, { recursive: true });

    const createdSpecs = [];
    const foundationResult = scaffoldFoundationSpecs(workspaceDir, projectConfig, {
      force,
      grouped: Boolean(plan.groupingActive),
    });
    createdSpecs.push(...foundationResult.createdSpecs);

    for (const spec of plan.specs) {
      if (spec.type === "foundation") {
        continue;
      }
      const specDir = join(specsRoot, `${spec.specId}-${spec.slug}`);
      const statePath = join(specDir, "state.json");
      if (existsSync(statePath) && !force) {
        continue;
      }
      mkdirSync(join(specDir, "scenarios"), { recursive: true });
      writeJsonSafe(statePath, {
        specId: spec.specId,
        featureSlug: spec.slug,
        ...(spec.group ? { group: spec.group } : {}),
        ...(spec.groupCode ? { groupCode: spec.groupCode } : {}),
        ...(spec.domain ? { domain: spec.domain } : {}),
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
      writeFileSync(join(specDir, "spec.md"), renderSpecMarkdownFromCluster(spec), "utf8");
      writeFileSync(
        join(specDir, "tasks.md"),
        `# Tasks — \`${spec.specId}\`: ${spec.title}\n\n- [ ] **T1 [Review]**: Review discovered routes, schemas, and invariants in \`spec.md\`\n- [ ] **T2 [Scenarios]**: Add negative contract scenarios and resolve open clarifications\n`,
        "utf8",
      );
      const specScope = spec.scope || defaultScope;
      const apiFeature = renderBaselineFeature(spec, specScope, "api");
      if (apiFeature) {
        writeFileSync(join(specDir, "scenarios", "api.feature"), apiFeature, "utf8");
      }
      const uiFeature = renderBaselineFeature(spec, specScope, "page");
      if (uiFeature) {
        writeFileSync(join(specDir, "scenarios", "ui.feature"), uiFeature, "utf8");
      }
      upsertSpecBudget(workspaceDir, projectConfig, spec.specId, budgetConfig.defaults.budgetUsd);
      createdSpecs.push(spec.specId);
    }

    const contextMap = buildContextMap(workspaceDir, projectConfig);
    const contextPath = join(workspaceDir, ".sdd", "project", "context-map.md");
    mkdirSync(resolve(contextPath, ".."), { recursive: true });
    writeFileSync(contextPath, renderContextMapMarkdown(contextMap), "utf8");

    if (flags.json) {
      process.stdout.write(`${JSON.stringify({ planPath, createdSpecs, totalSpecs: plan.specs.length }, null, 2)}\n`);
      return;
    }

    process.stdout.write(
      `Scaffolded ${createdSpecs.length} spec(s) under ${projectConfig.specsDir || ".sdd/project/specs"} (plan: ${relative(workspaceDir, planPath)}).\nNext: run \`sdd discover --enrich\` to refine invariants and scenarios with sdd-architect, or \`sdd tree --budget\` to inspect.\n`,
    );
    return;
  }

  if (flags.json) {
    process.stdout.write(`${JSON.stringify({ planPath, ...plan }, null, 2)}\n`);
    return;
  }

  const groupHeaderLabel =
    plan.groupingActive && Array.isArray(plan.groups) && plan.groups.length > 0
      ? ` | Groups: ${plan.groups.map((g) => `${g.group}(${g.groupCode})`).join(", ")}`
      : "";

  const lines = [
    `SDD Discovery Scan — ${plan.projectName} (prefix: ${plan.idPrefix}${groupHeaderLabel})`,
    `Found ${plan.summary.specs} candidate spec(s) (${plan.summary.foundations || 0} foundation), ${plan.summary.routes} route(s) (${plan.summary.apiRoutes} API, ${plan.summary.pageRoutes} UI), ${plan.summary.schemas} schema(s), ${plan.summary.services} service(s).`,
    plan.summary.authHints.length > 0 ? `Auth detected: ${plan.summary.authHints.join(", ")}` : "",
    plan.errorCodes.length > 0 ? `Error codes sample: ${plan.errorCodes.slice(0, 6).join(", ")}` : "",
    "",
    plan.groupingActive
      ? "| Spec ID | Group | Type | Domain | Owned / Files | Routes | Schemas | Services | Repos |"
      : "| Spec ID | Type | Domain | Owned / Files | Routes | Schemas | Services | Repos |",
    plan.groupingActive
      ? "| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |"
      : "| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |",
  ].filter((line) => line !== "");

  for (const s of plan.specs) {
    const ownedCount = Array.isArray(s.ownedPaths) ? s.ownedPaths.length : 0;
    const typeLabel = s.type === "foundation" ? "foundation" : "feature";
    const groupCell = s.groupCode || s.group || "—";
    lines.push(
      plan.groupingActive
        ? `| \`${s.specId}\` | ${groupCell} | ${typeLabel} | ${s.title} | ${ownedCount} | ${s.routes.length} | ${s.schemas.length} | ${s.services.length} | ${s.repositories.length} |`
        : `| \`${s.specId}\` | ${typeLabel} | ${s.title} | ${ownedCount} | ${s.routes.length} | ${s.schemas.length} | ${s.services.length} | ${s.repositories.length} |`,
    );
  }
  lines.push(
    "",
    `Saved discovery plan: ${relative(workspaceDir, planPath)}`,
    "Next steps: review/edit the plan, then run `sdd discover --scaffold` to generate specs under .sdd/project/specs/.",
  );
  process.stdout.write(`${lines.join("\n")}\n`);
}
