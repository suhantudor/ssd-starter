import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { runBudget } from "./lib/budget-cli.mjs";
import { COMMAND_GROUPS, formatCommandHelp, formatHelpOverview, listCommandNames } from "./lib/commands.mjs";
import { runDiscover } from "./lib/discover.mjs";
import { runExplain } from "./lib/explain.mjs";
import { discoverPlugins, runPluginCli } from "./lib/plugins-cli.mjs";
import { discoverWorkflows, runWorkflowCli } from "./lib/workflows-cli.mjs";
import {
  appendTask,
  buildContextMap,
  buildVerificationSnapshot,
  CURRENT_CONFIG_SCHEMA_VERSION,
  checkSpecDrift,
  clearConversationFocus,
  computeSpecHash,
  findUnresolvedClarifications,
  inspectFeatureFiles,
  listAllSpecs,
  loadBudgetConfig,
  loadProjectConfig,
  nextSpecId,
  parsePlaywrightResults,
  parseTasksFile,
  readFocusRegistry,
  readJsonSafe,
  renderContextMapMarkdown,
  renderDashboardMarkdown,
  resolveAdhocExpensePath,
  resolveBudgetFilePath,
  resolveCliTarget,
  resolveConversationFocus,
  resolveIdPrefix,
  resolveProjectConfigPath,
  resolveSpec,
  resolveSpecBudget,
  scanSurfaceCoverage,
  setConversationFocus,
  setTaskDone,
  upsertExpenseLedgerCsv,
  upsertSpecBudget,
  VALID_PHASES,
  writeJsonSafe,
} from "./lib/sdd-utils.mjs";

const PLUGIN_ROOT = resolve(import.meta.dirname, "..");

function parseCli(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(token);
    }
  }
  return { command: positionals[0] || "status", args: positionals.slice(1), flags };
}

function requireProjectConfig(workspaceDir) {
  const configPath = resolveProjectConfigPath(workspaceDir);
  if (!existsSync(configPath)) {
    throw new Error(`No .sdd/project/config.json found in ${workspaceDir}. Run init.mjs first.`);
  }
  const config = loadProjectConfig(workspaceDir);
  if (!config) {
    throw new Error(`SDD is disabled or invalid in ${configPath}.`);
  }
  return config;
}

function resolveTargetSpec(workspaceDir, config, specFlag) {
  const target = resolveCliTarget(workspaceDir, config, specFlag);
  if (target) {
    return target;
  }
  if (typeof specFlag === "string" && specFlag.length > 0) {
    throw new Error(`No spec found matching "${specFlag}".`);
  }
  throw new Error("No active spec found. Pass --spec <ID-or-dir> or run `sdd new <slug>`.");
}

const SURFACE_TEMPLATE_MAP = {
  api: { template: "feature.feature", filename: "api.feature" },
  ui: { template: "ui.feature", filename: "ui.feature" },
  flows: { template: "flows.feature", filename: "flows.feature" },
  webhooks: { template: "webhooks.feature", filename: "webhooks.feature" },
  security: { template: "security.feature", filename: "security.feature" },
  integrations: { template: "integrations.feature", filename: "integrations.feature" },
  cli: { template: "cli.feature", filename: "cli.feature" },
  a11y: { template: "a11y.feature", filename: "a11y.feature" },
  seo: { template: "seo.feature", filename: "seo.feature" },
};

function parseSurfacesFlag(rawSurfaces) {
  if (typeof rawSurfaces !== "string" || rawSurfaces.trim().length === 0) {
    return ["api"];
  }
  const requested = rawSurfaces
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (requested.length === 0) {
    return ["api"];
  }
  const validKeys = Object.keys(SURFACE_TEMPLATE_MAP);
  const invalid = requested.filter((surface) => !Object.hasOwn(SURFACE_TEMPLATE_MAP, surface));
  if (invalid.length > 0) {
    throw new Error(`Unsupported surface(s): ${invalid.join(", ")}. Allowed values: ${validKeys.join(", ")}.`);
  }
  return Array.from(new Set(requested));
}

function cmdNew(workspaceDir, config, args, flags) {
  if (args.length === 0) {
    throw new Error(
      'Usage: sdd new [<ID>] <slug> [--title "..."] [--budget <usd>] [--surfaces api,ui,flows,webhooks,security,integrations,cli,a11y,seo]',
    );
  }
  const hasExplicitId = args.length >= 2;
  const specId = hasExplicitId ? args[0].trim().toUpperCase() : nextSpecId(workspaceDir, config);
  const featureSlug = (hasExplicitId ? args[1] : args[0]).toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  const surfaces = parseSurfacesFlag(flags.surfaces);
  const budgetConfig = loadBudgetConfig(workspaceDir, config);
  const budgetUsd = flags.budget ? Number(flags.budget) : budgetConfig.defaults.budgetUsd;

  const specsRoot = resolve(workspaceDir, config.specsDir || ".sdd/project/specs");
  const specDir = join(specsRoot, `${specId}-${featureSlug}`);
  if (existsSync(specDir) && !flags.force) {
    throw new Error(`Spec directory already exists: ${specDir}`);
  }

  for (const existing of listAllSpecs(workspaceDir, config)) {
    if (existing.state.active === true) {
      existing.state.active = false;
      writeJsonSafe(existing.statePath, existing.state);
    }
  }

  mkdirSync(join(specDir, "scenarios"), { recursive: true });
  const state = {
    specId,
    featureSlug,
    active: true,
    phase: "SPEC",
    approved: false,
    approvedAt: null,
    approvedHash: null,
    activeTask: null,
    budgetUsd,
    softWarnPct: budgetConfig.defaults.softWarnPct,
    hardStopPct: budgetConfig.defaults.hardStopPct,
    budgetHardCapBypass: budgetConfig.defaults.hardCapBypass,
  };
  writeJsonSafe(join(specDir, "state.json"), state);
  upsertSpecBudget(workspaceDir, config, specId, budgetUsd);

  const title = typeof flags.title === "string" ? flags.title : featureSlug.replaceAll("-", " ");
  const specTemplate = readFileSync(join(PLUGIN_ROOT, "templates", "spec.md"), "utf8");
  const specMd = specTemplate.replaceAll("<ID>", specId).replaceAll("<Feature Title>", title);
  writeFileSync(join(specDir, "spec.md"), specMd, "utf8");

  const tasksTemplatePath = join(PLUGIN_ROOT, "templates", "tasks.md");
  if (existsSync(tasksTemplatePath)) {
    const tasksTemplate = readFileSync(tasksTemplatePath, "utf8");
    const tasksMd = tasksTemplate.replaceAll("<ID>", specId).replaceAll("<Feature Title>", title);
    writeFileSync(join(specDir, "tasks.md"), tasksMd, "utf8");
  }

  const defaultScope = Array.isArray(config.bdd?.scopes) && config.bdd.scopes[0] ? config.bdd.scopes[0] : "@web";
  const createdFiles = [];
  for (const surface of surfaces) {
    const { template, filename } = SURFACE_TEMPLATE_MAP[surface];
    const featureTemplate = readFileSync(join(PLUGIN_ROOT, "templates", template), "utf8");
    const featureText = featureTemplate
      .replaceAll("@web", defaultScope)
      .replaceAll("<ID>", specId)
      .replaceAll("<Feature Title>", title);
    writeFileSync(join(specDir, "scenarios", filename), featureText, "utf8");
    createdFiles.push(filename);
  }

  setConversationFocus(workspaceDir, {
    conversationId: typeof flags.conversation === "string" ? flags.conversation : "",
    artifactDir: typeof flags["artifact-dir"] === "string" ? flags["artifact-dir"] : "",
    mode: "spec",
    specId,
    setCliDefault: true,
  });

  process.stdout.write(
    `Created active spec ${specId} (${specDir}) in phase SPEC with tasks.md and scenarios: ${createdFiles.join(", ")}.\n`,
  );
}

function cmdTask(workspaceDir, config, args, flags) {
  const sub = String(args[0] || "list").toLowerCase();
  const spec = resolveTargetSpec(workspaceDir, config, flags.spec);

  if (sub === "list") {
    const parsed = parseTasksFile(spec.specDir);
    if (flags.json) {
      process.stdout.write(
        `${JSON.stringify({ specId: spec.state.specId, activeTask: spec.state.activeTask || null, ...parsed }, null, 2)}\n`,
      );
      return;
    }
    if (!parsed.exists || parsed.items.length === 0) {
      process.stdout.write(`No tasks in ${spec.state.specId}. Run \`sdd task add "<title>"\`.\n`);
      return;
    }
    const lines = [`Tasks for ${spec.state.specId} (${parsed.completed}/${parsed.total} done):`];
    for (const item of parsed.items) {
      const activeMark = spec.state.activeTask === item.id ? " <- active" : "";
      lines.push(
        `  [${item.done ? "x" : " "}] ${item.id}${item.tag ? ` [${item.tag}]` : ""}: ${item.title}${activeMark}`,
      );
    }
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }

  if (sub === "add") {
    const title = args.slice(1).join(" ").trim();
    const added = appendTask(spec.specDir, { tag: typeof flags.tag === "string" ? flags.tag : "", title });
    process.stdout.write(`Added ${added.id} to ${spec.state.specId}: ${added.title}\n`);
    return;
  }

  if (sub === "start") {
    const taskId = String(args[1] || "").trim().toUpperCase();
    if (!taskId) {
      throw new Error("Usage: sdd task start <T#> [--spec <ID>]");
    }
    const parsed = parseTasksFile(spec.specDir);
    if (!parsed.items.some((i) => i.id.toUpperCase() === taskId)) {
      throw new Error(`Task "${taskId}" not found in ${spec.state.specId}/tasks.md.`);
    }
    spec.state.activeTask = taskId;
    writeJsonSafe(spec.statePath, spec.state);
    if (typeof flags.conversation === "string" && flags.conversation.length > 0) {
      setConversationFocus(workspaceDir, {
        conversationId: flags.conversation,
        artifactDir: typeof flags["artifact-dir"] === "string" ? flags["artifact-dir"] : "",
        mode: "spec",
        specId: spec.state.specId,
        taskId,
      });
    }
    process.stdout.write(`Started task ${taskId} on ${spec.state.specId}.\n`);
    return;
  }

  if (sub === "done") {
    const taskId = String(args[1] || spec.state.activeTask || "").trim().toUpperCase();
    if (!taskId) {
      throw new Error("Usage: sdd task done <T#> [--spec <ID>]");
    }
    const updated = setTaskDone(spec.specDir, taskId, true);
    if (spec.state.activeTask === taskId) {
      spec.state.activeTask = null;
      writeJsonSafe(spec.statePath, spec.state);
    }
    process.stdout.write(`Completed ${updated.id} on ${spec.state.specId}.\n`);
    return;
  }

  throw new Error(`Unknown task subcommand "${sub}". Available: list, add, start, done`);
}

function cmdFocus(workspaceDir, config, args, flags) {
  const conversationId = typeof flags.conversation === "string" ? flags.conversation : "";
  const artifactDir = typeof flags["artifact-dir"] === "string" ? flags["artifact-dir"] : "";

  if (flags.status) {
    const focus = conversationId
      ? resolveConversationFocus(workspaceDir, config, { conversationId, artifactDir })
      : {
          mode: readFocusRegistry(workspaceDir).cliDefault?.mode || "unbound",
          ...(readFocusRegistry(workspaceDir).cliDefault || {}),
        };
    process.stdout.write(`${JSON.stringify(focus, null, 2)}\n`);
    return;
  }

  if (flags.adhoc) {
    setConversationFocus(workspaceDir, {
      conversationId,
      artifactDir,
      mode: "adhoc",
      specId: null,
      taskId: null,
    });
    process.stdout.write("Focus set to ad-hoc (Free-Form mode — no spec budget enforced).\n");
    return;
  }

  const ref = args[0];
  if (!ref) {
    const current = readFocusRegistry(workspaceDir).cliDefault;
    process.stdout.write(
      current
        ? `Current CLI focus: ${current.mode}${current.specId ? ` (${current.specId})` : ""}\n`
        : "No focus set (Free-Form mode). Usage: sdd focus <ID> | sdd focus --adhoc [--conversation <id>]\n",
    );
    return;
  }

  const spec = resolveSpec(workspaceDir, config, ref);
  if (!spec) {
    throw new Error(`No spec found matching "${ref}".`);
  }

  setConversationFocus(workspaceDir, {
    conversationId,
    artifactDir,
    mode: "spec",
    specId: spec.state.specId,
    taskId: typeof flags.task === "string" ? flags.task.toUpperCase() : spec.state.activeTask || null,
  });
  process.stdout.write(`Focused on spec ${spec.state.specId} (${spec.state.featureSlug}).\n`);
}

function cmdUnfocus(workspaceDir, flags) {
  const conversationId = typeof flags.conversation === "string" ? flags.conversation : "";
  const artifactDir = typeof flags["artifact-dir"] === "string" ? flags["artifact-dir"] : "";
  clearConversationFocus(workspaceDir, { conversationId, artifactDir });
  process.stdout.write("Cleared focus — conversation is now unbound (Free-Form mode).\n");
}

function cmdTree(workspaceDir, config, flags) {
  const showBudget = Boolean(flags.budget);
  const showTasks = Boolean(flags.tasks);
  const specs = listAllSpecs(workspaceDir, config);

  if (flags.json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          specs: specs.map((s) => ({
            specId: s.state.specId,
            slug: s.state.featureSlug,
            phase: s.state.phase,
            tasks: parseTasksFile(s.specDir).items,
          })),
        },
        null,
        2,
      )}\n`,
    );
    return;
  }

  const lines = [`${config.projectName || basename(workspaceDir)} (prefix: ${resolveIdPrefix(config)})`];
  specs.forEach((s, idx) => {
    const isLast = idx === specs.length - 1;
    const branch = isLast ? "└──" : "├──";
    const srep = readJsonSafe(join(s.specDir, "expense-report.json"), null);
    const sb = resolveSpecBudget(workspaceDir, config, s.state.specId, s.state);
    const sbudget = showBudget ? `  [$${Number(srep?.totals?.costUsd ?? 0).toFixed(2)} / $${sb.budgetUsd.toFixed(2)}]` : "";
    const tasks = parseTasksFile(s.specDir);
    lines.push(`${branch} ${s.state.specId} (${s.state.featureSlug}) [${s.state.phase}] (${tasks.completed}/${tasks.total} tasks)${sbudget}`);
    if (showTasks && tasks.items.length > 0) {
      const pad = isLast ? "    " : "│   ";
      for (const t of tasks.items) {
        lines.push(`${pad}${t.done ? "[x]" : "[ ]"} ${t.id}${t.tag ? ` [${t.tag}]` : ""}: ${t.title}`);
      }
    }
  });

  const adhocRep = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
  if (showBudget && adhocRep) {
    lines.push(`Ad-hoc (Free-Form): $${Number(adhocRep?.totals?.costUsd ?? 0).toFixed(2)}`);
  }

  process.stdout.write(`${lines.join("\n")}\n`);
}

function cmdSearch(workspaceDir, config, args, flags) {
  const query = args.join(" ").trim().toLowerCase();
  if (!query) {
    throw new Error("Usage: sdd search <query>");
  }
  const hits = [];
  for (const spec of listAllSpecs(workspaceDir, config)) {
    const filesToCheck = ["spec.md", "tasks.md"].map((f) => join(spec.specDir, f)).filter((p) => existsSync(p));
    for (const file of filesToCheck) {
      if (
        readFileSync(file, "utf8").toLowerCase().includes(query) ||
        String(spec.state.specId).toLowerCase().includes(query) ||
        String(spec.state.featureSlug).toLowerCase().includes(query)
      ) {
        hits.push({ id: spec.state.specId, slug: spec.state.featureSlug, file: basename(file) });
        break;
      }
    }
  }

  if (flags.json) {
    process.stdout.write(`${JSON.stringify({ query, hits }, null, 2)}\n`);
    return;
  }
  if (hits.length === 0) {
    process.stdout.write(`No matches found for "${query}".\n`);
    return;
  }
  for (const h of hits) {
    process.stdout.write(`${h.id} (${h.slug}) — ${h.file}\n`);
  }
}

function cmdDoctor(workspaceDir, config, flags) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });

  check(
    "config.json",
    existsSync(resolveProjectConfigPath(workspaceDir)),
    `schemaVersion=${config.schemaVersion}, idPrefix=${resolveIdPrefix(config)}`,
  );
  check("budget.json", existsSync(resolveBudgetFilePath(workspaceDir, config)), resolveBudgetFilePath(workspaceDir, config));
  check("constitution.md", existsSync(join(workspaceDir, ".sdd", "project", "constitution.md")), "Project constitution");
  check("plugins.json", existsSync(join(workspaceDir, ".agent", "plugins.json")), "Plugin registration manifest");
  check("core/hooks.json", existsSync(join(workspaceDir, ".sdd", "core", "hooks.json")), "Lifecycle hooks manifest");

  const coreDir = join(workspaceDir, ".sdd", "core");
  const hooksManifest = readJsonSafe(join(coreDir, "hooks.json"), null);
  const hookScripts = [];
  if (hooksManifest && typeof hooksManifest === "object") {
    for (const def of Object.values(hooksManifest)) {
      if (!def || typeof def !== "object") continue;
      for (const [event, items] of Object.entries(def)) {
        if (event === "enabled" || !Array.isArray(items)) continue;
        for (const item of items) {
          const handlers = Array.isArray(item?.hooks) ? item.hooks : [item];
          for (const h of handlers) {
            const m = /node\s+(\S+)/.exec(String(h?.command || ""));
            if (m) hookScripts.push(m[1]);
          }
        }
      }
    }
  }
  const missingHooks = hookScripts.filter((rel) => !existsSync(resolve(coreDir, rel)));
  check(
    "core/hooks",
    hookScripts.length > 0 && missingHooks.length === 0,
    missingHooks.length === 0
      ? `${hookScripts.length} hook handler(s) verified`
      : `Missing hook script(s): ${missingHooks.join(", ")}`,
  );

  check("core/mcp_config.json", existsSync(join(coreDir, "mcp_config.json")), "MCP server manifest");
  check("core/mcp/server.mjs", existsSync(join(coreDir, "mcp", "server.mjs")), "Built-in stdio MCP server");

  const workflows = discoverWorkflows(workspaceDir);
  const invalidWorkflows = workflows.filter((w) => !w.valid);
  check(
    "core/workflows",
    workflows.length > 0 && invalidWorkflows.length === 0,
    invalidWorkflows.length === 0
      ? `${workflows.length} portable workflow(s) verified`
      : `Invalid workflow(s): ${invalidWorkflows.map((w) => w.name).join(", ")}`,
  );

  const pluginsJson = readJsonSafe(join(workspaceDir, ".agent", "plugins.json"), { entries: [] });
  const pluginEntries = Array.isArray(pluginsJson?.entries) ? pluginsJson.entries : [];
  const missingEntryPaths = pluginEntries.filter((entry) => {
    const p = String(entry?.path || "");
    if (!p || p.startsWith("~")) return false;
    const base = resolve(workspaceDir, p);
    if (!existsSync(base)) return true;
    if (Array.isArray(entry.include_only)) {
      return entry.include_only.some((item) => !existsSync(join(base, item)));
    }
    return false;
  });
  const discoveredPlugins = discoverPlugins(workspaceDir, config);
  const enabledCore = discoveredPlugins.filter((p) => p.scope === "core" && p.enabled).map((p) => p.dirName);
  const enabledProject = discoveredPlugins.filter((p) => p.scope === "project" && p.enabled).map((p) => p.dirName);
  const registeredCore = pluginEntries.find((e) => e?.path === ".sdd/core/plugins")?.include_only || [];
  const registeredProject = pluginEntries.find((e) => e?.path === ".sdd/project/plugins")?.include_only || [];
  const coreSynced = JSON.stringify([...enabledCore].sort()) === JSON.stringify([...registeredCore].sort());
  const projectSynced = JSON.stringify([...enabledProject].sort()) === JSON.stringify([...registeredProject].sort());
  check(
    "plugins",
    missingEntryPaths.length === 0 && coreSynced && projectSynced,
    missingEntryPaths.length > 0
      ? `Missing registered plugin path(s): ${missingEntryPaths.map((e) => e.path).join(", ")}`
      : !coreSynced || !projectSynced
        ? "Plugin registration out of sync (run `sdd plugin sync`)"
        : `${enabledCore.length} core, ${enabledProject.length} project enabled (${discoveredPlugins.length} discovered)`,
  );

  check("core/COMMANDS.md", existsSync(join(workspaceDir, ".sdd", "core", "COMMANDS.md")), "Offline command reference");

  const specs = listAllSpecs(workspaceDir, config);
  const drifted = specs.filter((s) => checkSpecDrift(s.specDir, s.state).drifted);
  check("spec-drift", drifted.length === 0, drifted.length === 0 ? "Clean" : `${drifted.length} drifted: ${drifted.map((d) => d.state.specId).join(", ")}`);
  check("specs", true, `${specs.length} spec(s) in ${config.specsDir || ".sdd/project/specs"}`);

  if (flags.json) {
    process.stdout.write(`${JSON.stringify({ ok: checks.every((c) => c.ok), checks }, null, 2)}\n`);
    return;
  }
  for (const c of checks) {
    process.stdout.write(`${c.ok ? "PASS" : "WARN"}  ${c.name}: ${c.detail}\n`);
  }
}

function cmdApprove(workspaceDir, config, flags) {
  const { specDir, statePath, state } = resolveTargetSpec(workspaceDir, config, flags.spec);
  const clarifications = findUnresolvedClarifications(specDir);
  if (clarifications.length > 0) {
    const details = clarifications.map((item) => `  - ${item.file}:${item.line} — ${item.text}`).join("\n");
    throw new Error(
      `Clarify Gate blocked approval for ${state.specId}: ${clarifications.length} unresolved [NEEDS CLARIFICATION] marker(s) found:\n${details}`,
    );
  }

  const approvedHash = computeSpecHash(specDir);
  const now = new Date().toISOString();

  state.approved = true;
  state.approvedAt = now;
  state.approvedHash = approvedHash;
  writeJsonSafe(statePath, state);

  process.stdout.write(`Approved ${state.specId} (${basename(specDir)}) — hash ${approvedHash.slice(0, 12)}\n`);
}

function cmdChange(workspaceDir, config, args, flags) {
  const targetRef = args[0] || flags.spec;
  if (!targetRef) {
    throw new Error('Usage: sdd change <ID-or-specDir> --title "<change summary>" [--reason "..."]');
  }

  const { specDir, statePath, state } = resolveTargetSpec(workspaceDir, config, targetRef);
  const changeTitle =
    typeof flags.title === "string" && flags.title.trim().length > 0 ? flags.title.trim() : "Follow-up change";
  const reason =
    typeof flags.reason === "string" && flags.reason.trim().length > 0
      ? flags.reason.trim()
      : "Update spec contracts and executable scenarios cleanly.";

  for (const existing of listAllSpecs(workspaceDir, config)) {
    if (existing.specDir !== specDir && existing.state.active === true) {
      existing.state.active = false;
      writeJsonSafe(existing.statePath, existing.state);
    }
  }

  const now = new Date().toISOString();
  const dateStr = now.slice(0, 10);
  const previousApprovedHash = state.approvedHash || null;
  const existingHistory = Array.isArray(state.changeHistory) ? state.changeHistory : [];
  const changesPath = join(specDir, "changes.md");

  let headerText = "";
  if (!existsSync(changesPath)) {
    const templatePath = join(PLUGIN_ROOT, "templates", "changes.md");
    if (existsSync(templatePath)) {
      headerText = readFileSync(templatePath, "utf8")
        .replaceAll("<ID>", state.specId || basename(specDir))
        .replaceAll("<Feature Title>", state.featureSlug || basename(specDir));
    } else {
      headerText = `# Change Log — \`${state.specId || basename(specDir)}\`\n\n---\n`;
    }
  } else {
    headerText = readFileSync(changesPath, "utf8");
  }

  const headingMatches = headerText.match(/^## Change #(\d+)/gm) || [];
  const changeNumber = Math.max(existingHistory.length, headingMatches.length) + 1;
  const entry = [
    "",
    `## Change #${changeNumber} (${dateStr}): ${changeTitle}`,
    "",
    `- **Opened**: ${now}`,
    `- **Reason**: ${reason}`,
    `- **Previous Approved Hash**: ${previousApprovedHash ? `\`${previousApprovedHash.slice(0, 12)}\`` : "None"}`,
    "- **Spec / Scenario Delta**: Update `spec.md`, `tasks.md`, and `scenarios/*.feature`, then run `sdd approve`.",
    "",
  ].join("\n");

  writeFileSync(changesPath, `${headerText.trimEnd()}\n${entry}`, "utf8");

  state.active = true;
  state.approved = false;
  state.phase = "SPEC";
  state.changeHistory = [
    ...existingHistory,
    {
      number: changeNumber,
      title: changeTitle,
      reason,
      openedAt: now,
      previousApprovedHash,
    },
  ];
  writeJsonSafe(statePath, state);

  setConversationFocus(workspaceDir, {
    conversationId: typeof flags.conversation === "string" ? flags.conversation : "",
    artifactDir: typeof flags["artifact-dir"] === "string" ? flags["artifact-dir"] : "",
    mode: "spec",
    specId: state.specId,
    setCliDefault: true,
  });

  process.stdout.write(
    `Reopened ${state.specId} (${basename(specDir)}) in phase SPEC for Change #${changeNumber}: ${changeTitle}\nLogged to ${changesPath}\n`,
  );
}

function cmdPhase(workspaceDir, config, args, flags) {
  const nextPhase = String(args[0] || "").toUpperCase();
  if (!VALID_PHASES.includes(nextPhase)) {
    throw new Error(`Invalid phase "${nextPhase}". Must be one of: ${VALID_PHASES.join(", ")}`);
  }

  const { specDir, statePath, state } = resolveTargetSpec(workspaceDir, config, flags.spec);
  state.phase = nextPhase;
  if (nextPhase === "DONE") {
    state.active = false;
    state.activeTask = null;
  }
  writeJsonSafe(statePath, state);

  const reportPath = join(specDir, "expense-report.json");
  if (nextPhase === "DONE" && existsSync(reportPath)) {
    const report = readJsonSafe(reportPath, null);
    if (report) {
      report.status = "DONE";
      writeJsonSafe(reportPath, report);
      upsertExpenseLedgerCsv(workspaceDir, config.ledgerFile, report);
    }
  }

  let verificationLine = "";
  if (nextPhase === "DONE" && !flags["skip-verification"]) {
    const snapshot = buildVerificationSnapshot(
      workspaceDir,
      config,
      { specDir, state },
      { runChecks: Boolean(flags["run-checks"]) },
    );
    verificationLine = `\nSaved verification snapshot: ${join(specDir, "verification.json")} (verdict: ${snapshot.verdict})`;
  }

  process.stdout.write(`Transitioned ${state.specId} -> ${nextPhase} (active: ${state.active})${verificationLine}\n`);
}

function cmdStatus(workspaceDir, config, flags) {
  const target = flags.spec
    ? resolveTargetSpec(workspaceDir, config, flags.spec)
    : resolveCliTarget(workspaceDir, config, undefined);
  if (!target) {
    const all = listAllSpecs(workspaceDir, config);
    process.stdout.write(
      `No focused/active spec in ${config.projectName || basename(workspaceDir)} (Free-Form mode). Total specs: ${all.length}.\n`,
    );
    return;
  }

  const { specDir, state } = target;
  const drift = checkSpecDrift(specDir, state);
  const allowedScopes = Array.isArray(config.bdd?.scopes) ? config.bdd.scopes : [];
  const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
  const pwResults = parsePlaywrightResults(workspaceDir, config, state.specId, specDir);
  const report = readJsonSafe(join(specDir, "expense-report.json"), null);

  const spent = Number(report?.totals?.costUsd ?? 0);
  const limit = resolveSpecBudget(workspaceDir, config, state.specId, state).budgetUsd;
  const rework = Number(report?.totals?.reworkCostUsd ?? 0);
  const subagent = Number(report?.totals?.subagentCostUsd ?? 0);
  const verification = readJsonSafe(join(specDir, "verification.json"), null);
  const clarifications = findUnresolvedClarifications(specDir);
  const tasksSummary = parseTasksFile(specDir);
  const routedTier = config.routing?.[String(state.phase || "")] || null;

  const lines = [
    `Spec: ${state.specId} (${state.featureSlug})`,
    `Phase: ${state.phase}${routedTier ? ` (tier: ${routedTier})` : ""} | Active: ${state.active} | Approved: ${state.approved}${drift.drifted ? " [DRIFT DETECTED]" : ""}`,
    `Scenarios: ${featureSummary.totalScenarios} defined${pwResults.hasResults ? `, ${pwResults.passedScenarios} passed, ${pwResults.failedScenarios} failed, ${pwResults.skippedScenarios} skipped` : " (no run results)"}`,
    `Spend: $${spent.toFixed(4)} / $${limit.toFixed(2)} | Rework: $${rework.toFixed(4)} | Subagents: $${subagent.toFixed(4)}`,
  ];
  if (tasksSummary.exists) {
    lines.push(
      `Tasks: ${tasksSummary.completed}/${tasksSummary.total} done${state.activeTask ? ` (active: ${state.activeTask})` : ""}`,
    );
  }
  if (clarifications.length > 0) {
    lines.push(`Clarifications: ${clarifications.length} unresolved [NEEDS CLARIFICATION] marker(s)`);
  }
  if (verification) {
    lines.push(
      `Verification: ${verification.verdict} (${verification.verifiedAt}${verification.git?.shortCommit ? `, commit ${verification.git.shortCommit}` : ""})`,
    );
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

function cmdAudit(workspaceDir, config, flags) {
  const target = resolveTargetSpec(workspaceDir, config, flags.spec);
  const { specDir, state } = target;
  const allowedScopes = Array.isArray(config.bdd?.scopes) ? config.bdd.scopes : [];
  const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
  const drift = checkSpecDrift(specDir, state);
  const pwResults = parsePlaywrightResults(workspaceDir, config, state.specId, specDir);
  const clarifications = findUnresolvedClarifications(specDir);
  const tasksSummary = parseTasksFile(specDir);

  const errors = [];
  const warnings = [];

  if (drift.drifted) {
    errors.push(`Spec drift detected: approvedHash does not match current spec.md / scenarios/*.feature.`);
  }
  if (clarifications.length > 0) {
    errors.push(`${clarifications.length} unresolved [NEEDS CLARIFICATION] marker(s) remain in spec.md or scenarios/*.feature.`);
  }
  if (featureSummary.totalScenarios === 0) {
    errors.push("No Gherkin scenarios found under scenarios/*.feature.");
  }
  if (featureSummary.missingScopeTags.length > 0) {
    errors.push(`${featureSummary.missingScopeTags.length} scenario(s) missing project scope tag (${allowedScopes.join(", ")}).`);
  }
  if (featureSummary.missingSpecTags.length > 0) {
    errors.push(`${featureSummary.missingSpecTags.length} scenario(s) missing @spec:${state.specId} tag.`);
  }
  if (featureSummary.hasHappyPath && featureSummary.negativeTagsFound.length === 0) {
    warnings.push("Spec defines @happy-path scenarios but no negative contract tags (@validation/@auth/@not-found/@conflict/@security).");
  }
  if (tasksSummary.exists && tasksSummary.pending > 0 && ["VERIFY", "DONE"].includes(String(state.phase || "").toUpperCase())) {
    warnings.push(`${tasksSummary.pending}/${tasksSummary.total} task(s) remain unchecked in tasks.md.`);
  }
  if (pwResults.hasResults && pwResults.executedScenarios < featureSummary.totalScenarios) {
    warnings.push(`Only ${pwResults.executedScenarios}/${featureSummary.totalScenarios} defined scenarios appeared in last test results.`);
  }

  for (const w of warnings) {
    process.stdout.write(`WARN: ${w}\n`);
  }
  for (const e of errors) {
    process.stdout.write(`ERROR: ${e}\n`);
  }

  if (errors.length === 0) {
    process.stdout.write(
      `Audit passed for ${state.specId}: ${featureSummary.totalScenarios} scenario(s), negative tags: [${featureSummary.negativeTagsFound.join(", ")}].\n`,
    );
  } else {
    process.exitCode = 1;
  }
}

function cmdPrSummary(workspaceDir, config, flags) {
  const target = resolveTargetSpec(workspaceDir, config, flags.spec);
  const { specDir, state } = target;
  const allowedScopes = Array.isArray(config.bdd?.scopes) ? config.bdd.scopes : [];
  const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
  const pwResults = parsePlaywrightResults(workspaceDir, config, state.specId, specDir);
  const report = readJsonSafe(join(specDir, "expense-report.json"), null);
  const verification = readJsonSafe(join(specDir, "verification.json"), null);

  const spent = Number(report?.totals?.costUsd ?? 0);
  const limit = resolveSpecBudget(workspaceDir, config, state.specId, state).budgetUsd;
  const util = limit > 0 ? (spent / limit) * 100 : 0;
  const rework = Number(report?.totals?.reworkCostUsd ?? 0);
  const subagent = Number(report?.totals?.subagentCostUsd ?? 0);
  const cacheRate = Number(report?.totals?.cacheHitRatePct ?? 0);

  const scenarioSummary = pwResults.hasResults
    ? `${pwResults.passedScenarios}/${featureSummary.totalScenarios} passing (${pwResults.failedScenarios} failed, ${pwResults.skippedScenarios} skipped)`
    : `${featureSummary.totalScenarios} defined`;

  const lines = [
    `## SDD Summary — \`${state.specId}\` (${state.featureSlug})`,
    "",
    "| Field | Value |",
    "| :--- | :--- |",
    `| Phase / Approved | \`${state.phase}\` / ${state.approved ? "Yes" : "No"} |`,
    `| Gherkin Scenarios | ${scenarioSummary} |`,
    `| Negative Coverage | ${featureSummary.negativeTagsFound.join(", ") || "None"} |`,
    `| Agent Spend | $${spent.toFixed(4)} / $${limit.toFixed(2)} (${util.toFixed(1)}%) |`,
    `| Cache Hit / Rework / Subagents | ${cacheRate.toFixed(1)}% / $${rework.toFixed(4)} / $${subagent.toFixed(4)} |`,
  ];
  if (verification) {
    lines.push(
      `| Verification Snapshot | \`${verification.verdict}\` (${verification.git?.shortCommit ? `\`${verification.git.shortCommit}\`` : "no git commit"}) |`,
    );
  }

  if (report?.byPhase?.length) {
    lines.push("", "### Phase Breakdown", "", "| Phase | Invocations | Cost (USD) |", "| :--- | ---: | ---: |");
    for (const row of report.byPhase) {
      lines.push(`| \`${row.phase}\` | ${row.invocations} | $${Number(row.costUsd || 0).toFixed(4)} |`);
    }
  }

  process.stdout.write(`${lines.join("\n")}\n`);
}

function cmdVerify(workspaceDir, config, flags) {
  const targets = flags.all
    ? listAllSpecs(workspaceDir, config)
    : [resolveTargetSpec(workspaceDir, config, flags.spec)];

  if (targets.length === 0) {
    process.stdout.write("No specs found to verify.\n");
    return;
  }

  const runChecks = Boolean(flags["run-checks"]);
  const snapshots = [];
  for (const target of targets) {
    const snapshot = buildVerificationSnapshot(workspaceDir, config, target, { runChecks });
    snapshots.push(snapshot);
    if (!flags.json) {
      const cmdSummary = runChecks
        ? ` | checks: ${snapshot.verifyCommands.filter((c) => c.status === "passed").length}/${snapshot.verifyCommands.length}`
        : "";
      process.stdout.write(
        `${snapshot.specId} (${snapshot.featureSlug}): ${snapshot.verdict} — ${snapshot.scenarios.defined} scenario(s)${cmdSummary} -> verification.json\n`,
      );
    }
  }

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(flags.all ? snapshots : snapshots[0], null, 2)}\n`);
  }

  if (snapshots.some((s) => s.verdict === "failed")) {
    process.exitCode = 1;
  }
}

function cmdCoverage(workspaceDir, config, flags) {
  const summary = scanSurfaceCoverage(workspaceDir, config, {
    includeSpecMd: Boolean(flags["include-spec-md"]),
    includeDev: Boolean(flags["include-dev"]),
  });

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } else {
    const lines = [
      `Surface Coverage: ${summary.covered}/${summary.total} (${summary.coveragePct.toFixed(1)}%)`,
      `  API routes: ${summary.api.covered}/${summary.api.total} (${summary.api.coveragePct.toFixed(1)}%)`,
      `  UI pages:   ${summary.pages.covered}/${summary.pages.total} (${summary.pages.coveragePct.toFixed(1)}%)`,
    ];
    if (summary.uncoveredRoutes.length > 0) {
      lines.push(`Uncovered (${summary.uncoveredRoutes.length}):`);
      for (const item of summary.uncoveredRoutes) {
        lines.push(`  - [${item.kind.toUpperCase()}] ${item.route} (${item.file})`);
      }
    }
    process.stdout.write(`${lines.join("\n")}\n`);
  }

  if (flags["fail-under"] !== undefined && flags["fail-under"] !== true) {
    const minPct = Number(flags["fail-under"]);
    if (Number.isFinite(minPct) && summary.coveragePct < minPct) {
      process.stderr.write(
        `Coverage check FAILED: ${summary.coveragePct.toFixed(1)}% is below required ${minPct.toFixed(1)}%.\n`,
      );
      process.exitCode = 1;
    }
  }
}

function cmdDashboard(workspaceDir, config, flags) {
  const { markdown, coverage, summary } = renderDashboardMarkdown(workspaceDir, config);
  if (flags.stdout) {
    process.stdout.write(markdown);
    return;
  }

  const outRel = typeof flags.out === "string" && flags.out.length > 0 ? flags.out : ".sdd/project/dashboard.md";
  const outPath = resolve(workspaceDir, outRel);
  mkdirSync(resolve(outPath, ".."), { recursive: true });
  writeFileSync(outPath, markdown, "utf8");
  process.stdout.write(
    `Wrote SDD dashboard: ${outPath} (${summary.specs} specs, ${summary.totalScenarios} scenarios, ${coverage.coveragePct.toFixed(1)}% route coverage).\n`,
  );
}

function cmdContext(workspaceDir, config, flags) {
  const contextMap = buildContextMap(workspaceDir, config);
  const markdown = renderContextMapMarkdown(contextMap);

  if (flags.stdout) {
    process.stdout.write(markdown);
    return;
  }

  const outRel = typeof flags.out === "string" ? flags.out : join(".sdd", "project", "context-map.md");
  const outPath = resolve(workspaceDir, outRel);
  mkdirSync(resolve(outPath, ".."), { recursive: true });
  writeFileSync(outPath, markdown, "utf8");
  process.stdout.write(
    `Wrote SDD context map: ${outPath} (${contextMap.specs.length} specs, ${contextMap.coverage.total} routes, ${contextMap.inventory.dbSchemas.length} schemas).\n`,
  );
}

function cmdUpgrade(workspaceDir) {
  const configPath = resolveProjectConfigPath(workspaceDir);
  if (existsSync(configPath)) {
    const config = readJsonSafe(configPath, {});
    const currentSchema = Number(config.schemaVersion ?? config.version ?? 0);
    if (currentSchema < CURRENT_CONFIG_SCHEMA_VERSION) {
      config.schemaVersion = CURRENT_CONFIG_SCHEMA_VERSION;
      writeJsonSafe(configPath, config);
      process.stdout.write(`Updated ${configPath} schemaVersion -> ${CURRENT_CONFIG_SCHEMA_VERSION}\n`);
    } else {
      process.stdout.write(`Project config schemaVersion (${currentSchema}) is up to date.\n`);
    }
  }

  if (existsSync(join(PLUGIN_ROOT, ".git"))) {
    try {
      const remotes = execFileSync("git", ["-C", PLUGIN_ROOT, "remote"], { encoding: "utf8" }).trim();
      if (remotes.length > 0) {
        const pullOut = execFileSync("git", ["-C", PLUGIN_ROOT, "pull", "--ff-only"], { encoding: "utf8" }).trim();
        process.stdout.write(`sdd-kit git pull: ${pullOut}\n`);
      } else {
        process.stdout.write(`sdd-kit git repository is local (no remote configured) at ${PLUGIN_ROOT}.\n`);
      }
    } catch (error) {
      process.stdout.write(`sdd-kit git check skipped: ${error.message}\n`);
    }
  } else {
    process.stdout.write(
      `To upgrade .sdd/core/ from git, run:\n  npx github:suhantudor/ssd-starter upgrade-core --dir "${workspaceDir}"\n`,
    );
  }
}

function main() {
  const { command, args, flags } = parseCli(process.argv.slice(2));
  const workspaceDir = typeof flags.dir === "string" ? resolve(flags.dir) : process.cwd();

  if (command === "help" || flags.help || flags.h || command === "--help" || command === "-h") {
    if (args[0]) {
      const text = formatCommandHelp(args[0]);
      if (!text) {
        throw new Error(`Unknown command "${args[0]}". Run \`sdd help\` to see all commands.`);
      }
      process.stdout.write(text);
    } else {
      process.stdout.write(formatHelpOverview());
    }
    return;
  }

  if (command === "commands") {
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(COMMAND_GROUPS, null, 2)}\n`);
    } else {
      process.stdout.write(formatHelpOverview());
    }
    return;
  }

  if (command === "upgrade") {
    cmdUpgrade(workspaceDir);
    return;
  }

  const config = requireProjectConfig(workspaceDir);

  switch (command) {
    case "new":
      cmdNew(workspaceDir, config, args, flags);
      break;
    case "task":
      cmdTask(workspaceDir, config, args, flags);
      break;
    case "focus":
      cmdFocus(workspaceDir, config, args, flags);
      break;
    case "unfocus":
      cmdUnfocus(workspaceDir, flags);
      break;
    case "discover":
      runDiscover(workspaceDir, config, flags);
      break;
    case "budget":
      runBudget(workspaceDir, config, args, flags);
      break;
    case "explain":
      runExplain(workspaceDir, config, args, flags);
      break;
    case "tree":
      cmdTree(workspaceDir, config, flags);
      break;
    case "search":
      cmdSearch(workspaceDir, config, args, flags);
      break;
    case "doctor":
      cmdDoctor(workspaceDir, config, flags);
      break;
    case "change":
      cmdChange(workspaceDir, config, args, flags);
      break;
    case "approve":
      cmdApprove(workspaceDir, config, flags);
      break;
    case "phase":
      cmdPhase(workspaceDir, config, args, flags);
      break;
    case "status":
      cmdStatus(workspaceDir, config, flags);
      break;
    case "audit":
      cmdAudit(workspaceDir, config, flags);
      break;
    case "pr-summary":
      cmdPrSummary(workspaceDir, config, flags);
      break;
    case "verify":
      cmdVerify(workspaceDir, config, flags);
      break;
    case "coverage":
      cmdCoverage(workspaceDir, config, flags);
      break;
    case "dashboard":
      cmdDashboard(workspaceDir, config, flags);
      break;
    case "context":
      cmdContext(workspaceDir, config, flags);
      break;
    case "plugin":
    case "plugins":
      runPluginCli(workspaceDir, config, args, flags);
      break;
    case "workflow":
    case "workflows":
      runWorkflowCli(workspaceDir, config, args, flags);
      break;
    default:
      throw new Error(`Unknown command "${command}". Available: ${listCommandNames().join(", ")}`);
  }
}

main();
