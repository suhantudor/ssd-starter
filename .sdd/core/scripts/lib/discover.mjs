import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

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

function scanPrismaModels(workspaceDir) {
  const candidates = [join(workspaceDir, "prisma", "schema.prisma"), join(workspaceDir, "schema.prisma")];
  const models = [];
  for (const file of candidates) {
    if (!existsSync(file)) {
      continue;
    }
    const content = readFileSync(file, "utf8");
    const re = /^\s*model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/gm;
    let match = re.exec(content);
    while (match !== null) {
      models.push({ name: match[1], file: relative(workspaceDir, file).replaceAll("\\", "/") });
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

function scanErrorCodes(workspaceDir) {
  const hits = new Set();
  const candidates = [join(workspaceDir, "src", "models"), join(workspaceDir, "src", "errors")];
  for (const dir of candidates) {
    if (!existsSync(dir)) {
      continue;
    }
    for (const entry of listFilesShallow(dir)) {
      const content = readFileSync(join(dir, entry), "utf8");
      const matches = content.match(/\bERR_[A-Z0-9_]+\b/g);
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
    if (deps[lib]) {
      hints.push(label);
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
  const drizzleSchemas = scanDirectoryModules(workspaceDir, ["src/db/schemas", "src/db/schema", "db/schema"]);
  const prismaModels = scanPrismaModels(workspaceDir);
  const schemas = [...drizzleSchemas, ...prismaModels.map((m) => ({ name: m.name, file: m.file }))];
  const services = scanDirectoryModules(workspaceDir, ["src/services", "services", "app/services", "internal/services"]);
  const repositories = scanDirectoryModules(workspaceDir, ["src/repositories", "repositories", "internal/repositories"]);
  const integrations = scanDirectoryModules(workspaceDir, ["src/integrations", "integrations"]);
  const errorCodes = scanErrorCodes(workspaceDir);
  const authHints = detectAuthHints(workspaceDir);
  const docs = scanExistingDocs(workspaceDir);

  const prefix = resolveIdPrefix(projectConfig);
  const clusters = new Map();

  const ensureCluster = (slug) => {
    const key = toSlug(slug);
    if (!clusters.has(key)) {
      clusters.set(key, {
        slug: key,
        title: toTitle(key),
        routes: [],
        schemas: [],
        services: [],
        repositories: [],
        integrations: [],
      });
    }
    return clusters.get(key);
  };

  for (const r of routes) {
    ensureCluster(inferDomainSlugFromRoute(r.route)).routes.push(r);
  }
  for (const s of schemas) {
    const slug = inferDomainSlugFromName(s.name);
    ensureCluster(findClosestClusterKey(clusters, slug) || slug).schemas.push(s);
  }
  for (const svc of services) {
    const slug = inferDomainSlugFromName(svc.name);
    ensureCluster(findClosestClusterKey(clusters, slug) || slug).services.push(svc);
  }
  for (const repo of repositories) {
    const slug = inferDomainSlugFromName(repo.name);
    ensureCluster(findClosestClusterKey(clusters, slug) || slug).repositories.push(repo);
  }
  for (const integ of integrations) {
    const slug = inferDomainSlugFromName(integ.name);
    ensureCluster(findClosestClusterKey(clusters, slug) || slug).integrations.push(integ);
  }

  const candidateSpecs = Array.from(clusters.values())
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map((cluster, index) => ({
      specId: `${prefix}-${String(index + 1).padStart(3, "0")}`,
      ...cluster,
      hasWebhooks: cluster.routes.some((r) => /webhook|stripe|callback/i.test(r.route)),
      hasAuth: cluster.routes.some((r) => /auth|signin|signup|login|session|otp/i.test(r.route)),
    }));

  return {
    generatedAt: new Date().toISOString(),
    projectName: projectConfig?.projectName || basename(workspaceDir),
    idPrefix: prefix,
    languages: Array.isArray(projectConfig?.languages) ? projectConfig.languages : [],
    summary: {
      specs: candidateSpecs.length,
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
    const diff = {
      specsCount: existingSpecs.length,
      uncoveredRoutes: coverage.uncoveredRoutes,
      suggestedDomains: plan.specs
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
      filesToRead: [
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
    for (const spec of plan.specs) {
      const specDir = join(specsRoot, `${spec.specId}-${spec.slug}`);
      const statePath = join(specDir, "state.json");
      if (existsSync(statePath) && !force) {
        continue;
      }
      mkdirSync(join(specDir, "scenarios"), { recursive: true });
      writeJsonSafe(statePath, {
        specId: spec.specId,
        featureSlug: spec.slug,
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
      const apiFeature = renderBaselineFeature(spec, defaultScope, "api");
      if (apiFeature) {
        writeFileSync(join(specDir, "scenarios", "api.feature"), apiFeature, "utf8");
      }
      const uiFeature = renderBaselineFeature(spec, defaultScope, "page");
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

  const lines = [
    `SDD Discovery Scan — ${plan.projectName} (prefix: ${plan.idPrefix})`,
    `Found ${plan.summary.specs} candidate spec(s), ${plan.summary.routes} route(s) (${plan.summary.apiRoutes} API, ${plan.summary.pageRoutes} UI), ${plan.summary.schemas} schema(s), ${plan.summary.services} service(s).`,
    plan.summary.authHints.length > 0 ? `Auth detected: ${plan.summary.authHints.join(", ")}` : "",
    plan.errorCodes.length > 0 ? `Error codes sample: ${plan.errorCodes.slice(0, 6).join(", ")}` : "",
    "",
    "| Spec ID | Domain | Routes | Schemas | Services | Repos |",
    "| :--- | :--- | ---: | ---: | ---: | ---: |",
  ].filter((line) => line !== "");

  for (const s of plan.specs) {
    lines.push(
      `| \`${s.specId}\` | ${s.title} | ${s.routes.length} | ${s.schemas.length} | ${s.services.length} | ${s.repositories.length} |`,
    );
  }
  lines.push(
    "",
    `Saved discovery plan: ${relative(workspaceDir, planPath)}`,
    "Next steps: review/edit the plan, then run `sdd discover --scaffold` to generate specs under .sdd/project/specs/.",
  );
  process.stdout.write(`${lines.join("\n")}\n`);
}
