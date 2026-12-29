import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { runBudget } from "./lib/budget-cli.mjs";
import { generateCiConfig } from "./lib/ci-gen.mjs";
import { COMMAND_GROUPS, formatCommandHelp, formatHelpOverview, listCommandNames } from "./lib/commands.mjs";
import { runDiscover } from "./lib/discover.mjs";
import { runExplain } from "./lib/explain.mjs";
import {
  DEFAULT_SURFACE_TEMPLATE_MAP,
  ensureScopeTag,
  formatOwnedFilesMarkdown,
  getAllFoundationDefs,
  isFoundationSpec,
  resolveCoreTemplateFile,
  resolveFoundationDefs,
  resolveFoundationTemplateDir,
  scanFoundationFiles,
} from "./lib/foundations.mjs";
import {
  getEffectiveAllowedScopes,
  normalizeGroupsConfig,
  resolveGroupedPrefix,
  resolveGroupMeta,
  validateGroupingConfig,
} from "./lib/grouping.mjs";
import { syncIdeTargets } from "./lib/ide-sync.mjs";
import { discoverPlugins, runPluginCli, runPluginLifecycleHooks } from "./lib/plugins-cli.mjs";
import { startUiServer } from "./lib/ui.mjs";
import {
  isScenariosRequired,
  normalizeWorkItemType,
  resolveProfile,
  VALID_PROFILES,
  VALID_SPEC_TYPES,
  VALID_WORK_ITEM_TYPES,
  validatePhaseTransition,
  workItemTypeLabel,
} from "./lib/profiles.mjs";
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
  formatCurrency,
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
      const value = next && !next.startsWith("--") ? next : true;
      if (value !== true) {
        i += 1;
      }
      if (key === "input" && Object.hasOwn(flags, "input")) {
        flags.input = Array.isArray(flags.input) ? [...flags.input, value] : [flags.input, value];
      } else {
        flags[key] = value;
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

const SURFACE_TEMPLATE_MAP = { ...DEFAULT_SURFACE_TEMPLATE_MAP };

function resolveTemplatePath(workspaceDir, fileName) {
  return resolveCoreTemplateFile(workspaceDir, fileName, PLUGIN_ROOT);
}

function getSurfaceTemplateMap(config) {
  const merged = { ...SURFACE_TEMPLATE_MAP };
  if (config?.surfaces && typeof config.surfaces === "object") {
    for (const [key, def] of Object.entries(config.surfaces)) {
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

function parseSurfacesFlag(rawSurfaces, surfaceMap, defaultList = ["api"]) {
  if (typeof rawSurfaces !== "string" || rawSurfaces.trim().length === 0) {
    return defaultList;
  }
  const requested = rawSurfaces
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (requested.length === 0) {
    return defaultList;
  }
  const validKeys = Object.keys(surfaceMap);
  const invalid = requested.filter((surface) => !Object.hasOwn(surfaceMap, surface));
  if (invalid.length > 0) {
    throw new Error(`Unsupported surface(s): ${invalid.join(", ")}. Allowed values: ${validKeys.join(", ")}.`);
  }
  return Array.from(new Set(requested));
}

function cmdNew(workspaceDir, config, args, flags) {
  const templateName = typeof flags.template === "string" ? flags.template.trim().toLowerCase() : "";
  if (args.length === 0 && !templateName) {
    throw new Error(
      `Usage: sdd new [<ID>] <slug> [--title "..."] [--budget <usd>] [--surfaces ...] [--template <name>] [--type ${VALID_SPEC_TYPES.join("|")}] [--group <name>] [--domain <name>] [--owner <name>] [--tags a,b] [--workspace <name>]`,
    );
  }
  const surfaceMap = getSurfaceTemplateMap(config);
  let templateDir = null;
  let templateDef = null;
  if (templateName) {
    templateDir = resolveFoundationTemplateDir(workspaceDir, templateName, PLUGIN_ROOT);
    if (!templateDir) {
      const validTemplates = getAllFoundationDefs(config.discovery?.customFoundations).map((d) => d.slug);
      throw new Error(
        `Unknown template "${templateName}". Available foundation templates: ${validTemplates.join(", ") || "environments, devops, database, backend, frontend"}.`,
      );
    }
    templateDef = getAllFoundationDefs(config.discovery?.customFoundations).find((d) => d.slug === templateName) || null;
  }

  const defaultType = templateName ? "foundation" : "feature";
  const specType = typeof flags.type === "string" ? flags.type.trim().toLowerCase() : defaultType;
  if (!VALID_SPEC_TYPES.includes(specType)) {
    throw new Error(`Unsupported spec type "${specType}". Valid values: ${VALID_SPEC_TYPES.join(", ")}`);
  }

  const wsName = typeof flags.workspace === "string" ? flags.workspace.trim() : "";
  const wsPrefix = wsName && config.workspaces?.[wsName]?.idPrefix ? String(config.workspaces[wsName].idPrefix) : "";
  const basePrefix = wsPrefix || resolveIdPrefix(config);
  const { grouping } = normalizeGroupsConfig(config);
  const explicitGroup = typeof flags.group === "string" ? flags.group.trim() : "";
  const isFoundationNew = Boolean(templateName) || specType === "foundation";

  let groupedInfo = { prefix: basePrefix, group: "", groupCode: "", scope: "" };
  if (isFoundationNew) {
    groupedInfo = resolveGroupedPrefix(config, {
      basePrefix,
      isFoundation: true,
      forceGrouped: Boolean(explicitGroup),
    });
  } else if (explicitGroup || grouping.mode === "enabled") {
    groupedInfo = resolveGroupedPrefix(config, {
      basePrefix,
      group: explicitGroup || grouping.defaultGroup,
    });
  }

  const hasExplicitId = args.length >= 2;
  const specId = hasExplicitId ? args[0].trim().toUpperCase() : nextSpecId(workspaceDir, config, groupedInfo.prefix);
  const rawSlug = hasExplicitId ? args[1] : args[0] || templateName;
  const featureSlug = String(rawSlug).toLowerCase().replace(/[^a-z0-9-]+/g, "-");

  const defaultSurfaces = templateDef?.surfaces
    ? [...templateDef.surfaces]
    : isScenariosRequired(config, { type: specType })
      ? ["api"]
      : [];
  const surfaces = parseSurfacesFlag(flags.surfaces, surfaceMap, defaultSurfaces);
  const budgetConfig = loadBudgetConfig(workspaceDir, config);
  const budgetUsd = flags.budget ? Number(flags.budget) : budgetConfig.defaults.budgetUsd;

  const specsRoot = resolve(workspaceDir, config.specsDir || ".sdd/project/specs");
  const specDir = join(specsRoot, `${specId}-${featureSlug}`);
  if (existsSync(specDir) && !flags.force) {
    throw new Error(`Spec directory already exists: ${specDir}`);
  }

  const allowConcurrent = config.lifecycle?.allowConcurrentSpecs === true;
  if (!allowConcurrent) {
    for (const existing of listAllSpecs(workspaceDir, config)) {
      if (existing.state.active === true) {
        existing.state.active = false;
        writeJsonSafe(existing.statePath, existing.state);
      }
    }
  }

  let ownedPaths = [];
  if (templateDef) {
    const scan = scanFoundationFiles(workspaceDir, config, [templateDef]);
    ownedPaths = scan.foundations[0]?.detectedFiles || [];
  }

  mkdirSync(join(specDir, "scenarios"), { recursive: true });
  const tags =
    typeof flags.tags === "string"
      ? flags.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
  const domainValue =
    typeof flags.domain === "string" && flags.domain.trim()
      ? flags.domain.trim()
      : templateName
        ? "foundation"
        : "";

  const state = {
    specId,
    featureSlug,
    type: specType,
    ...(groupedInfo.group ? { group: groupedInfo.group } : {}),
    ...(groupedInfo.groupCode ? { groupCode: groupedInfo.groupCode } : {}),
    ...(domainValue ? { domain: domainValue } : {}),
    ...(typeof flags.owner === "string" && flags.owner.trim() ? { owner: flags.owner.trim() } : {}),
    ...(wsName ? { workspace: wsName } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(ownedPaths.length > 0 || templateDef ? { ownedPaths } : {}),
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

  const title =
    typeof flags.title === "string"
      ? flags.title
      : templateDef?.title || featureSlug.replaceAll("-", " ");
  const specTplPath = templateDir ? join(templateDir, "spec.md") : resolveTemplatePath(workspaceDir, "spec.md");
  const specTemplate = readFileSync(specTplPath, "utf8");
  const specMd = specTemplate
    .replaceAll("<ID>", specId)
    .replaceAll("<Feature Title>", title)
    .replaceAll("<Owned Files>", formatOwnedFilesMarkdown(ownedPaths));
  writeFileSync(join(specDir, "spec.md"), specMd, "utf8");

  const tasksTemplatePath =
    templateDir && existsSync(join(templateDir, "tasks.md"))
      ? join(templateDir, "tasks.md")
      : resolveTemplatePath(workspaceDir, "tasks.md");
  if (existsSync(tasksTemplatePath)) {
    const tasksTemplate = readFileSync(tasksTemplatePath, "utf8");
    const tasksMd = tasksTemplate.replaceAll("<ID>", specId).replaceAll("<Feature Title>", title);
    writeFileSync(join(specDir, "tasks.md"), tasksMd, "utf8");
  }

  const allowedScopes = getEffectiveAllowedScopes(config);
  const defaultScope = groupedInfo.scope || allowedScopes[0] || "@web";
  const createdFiles = [];
  for (const surface of surfaces) {
    const { template, filename } = surfaceMap[surface];
    const tplPath = resolveTemplatePath(workspaceDir, template);
    if (!existsSync(tplPath)) {
      throw new Error(`Template file not found for surface "${surface}": ${template}`);
    }
    const featureTemplate = readFileSync(tplPath, "utf8")
      .replaceAll("<ID>", specId)
      .replaceAll("<Feature Title>", title);
    const featureText = ensureScopeTag(featureTemplate, allowedScopes, defaultScope);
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
    `Created active ${specType} spec ${specId} (${specDir}) in phase SPEC with tasks.md${createdFiles.length > 0 ? ` and scenarios: ${createdFiles.join(", ")}` : ""}.\n`,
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
      const typeLabel = item.typeLabel || `[${workItemTypeLabel(item.type)}]`;
      lines.push(
        `  [${item.done ? "x" : " "}] ${item.id} [${typeLabel}]${item.tag ? ` [${item.tag}]` : ""}: ${item.title}${activeMark}`,
      );
    }
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }

  if (sub === "add") {
    const title = args.slice(1).join(" ").trim();
    const rawType = typeof flags.type === "string" && flags.type.trim() ? flags.type.trim() : "task";
    const type = normalizeWorkItemType(rawType);
    if (!type) {
      throw new Error(
        `Unsupported task type \"${rawType}\". Valid values: ${VALID_WORK_ITEM_TYPES.join(", ")}`,
      );
    }
    const added = appendTask(spec.specDir, {
      type,
      tag: typeof flags.tag === "string" ? flags.tag : "",
      title,
    });
    process.stdout.write(
      `Added ${added.id} [${added.typeLabel}] to ${spec.state.specId}: ${added.title}\n`,
    );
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
  const specs = listAllSpecs(workspaceDir, config, {
    includeArchived: Boolean(flags["include-archived"]),
    group: typeof flags.group === "string" ? flags.group : "",
    domain: typeof flags.domain === "string" ? flags.domain : "",
    phase: typeof flags.phase === "string" ? flags.phase : "",
    tag: typeof flags.tag === "string" ? flags.tag : "",
    workspace: typeof flags.workspace === "string" ? flags.workspace : "",
  });

  if (flags.json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          specs: specs.map((s) => ({
            specId: s.state.specId,
            slug: s.state.featureSlug,
            type: s.state.type || "feature",
            group: s.state.group || null,
            groupCode: s.state.groupCode || null,
            domain: s.state.domain || null,
            phase: s.state.phase,
            archived: Boolean(s.archived),
            tags: Array.isArray(s.state.tags) ? s.state.tags : [],
            ownedPaths: Array.isArray(s.state.ownedPaths) ? s.state.ownedPaths : [],
            tasks: parseTasksFile(s.specDir).items,
          })),
        },
        null,
        2,
      )}\n`,
    );
    return;
  }

  const lines = [`${config.projectName || basename(workspaceDir)} (prefix: ${resolveIdPrefix(config)}, profile: ${config.profile || "standard"})`];
  const currency = loadBudgetConfig(workspaceDir, config).currency || "USD";
  const fmt2 = (v) => formatCurrency(v, currency, 2);

  const renderGroup = (groupSpecs, indent = "") => {
    groupSpecs.forEach((s, idx) => {
      const isLast = idx === groupSpecs.length - 1;
      const branch = isLast ? "└──" : "├──";
      const srep = readJsonSafe(join(s.specDir, "expense-report.json"), null);
      const sb = resolveSpecBudget(workspaceDir, config, s.state.specId, s.state);
      const sbudget = showBudget ? `  [${fmt2(srep?.totals?.costUsd ?? 0)} / ${fmt2(sb.budgetUsd)}]` : "";
      const tasks = parseTasksFile(s.specDir);
      const meta = [];
      if (s.state.domain && !isFoundationSpec(s)) meta.push(s.state.domain);
      if (s.archived) meta.push("archived");
      const metaStr = meta.length > 0 ? `, ${meta.join(", ")}` : "";
      lines.push(`${indent}${branch} ${s.state.specId} (${s.state.featureSlug}${metaStr}) [${s.state.phase}] (${tasks.completed}/${tasks.total} tasks)${sbudget}`);
      if (showTasks && tasks.items.length > 0) {
        const pad = `${indent}${isLast ? "    " : "│   "}`;
        for (const t of tasks.items) {
          const typeLabel = t.typeLabel || `[${workItemTypeLabel(t.type)}]`;
          lines.push(
            `${pad}${t.done ? "[x]" : "[ ]"} ${t.id} [${typeLabel}]${t.tag ? ` [${t.tag}]` : ""}: ${t.title}`,
          );
        }
      }
    });
  };

  const formatBudgetRollup = (groupSpecs) => {
    if (!showBudget) return "";
    let spentSum = 0;
    let limitSum = 0;
    for (const s of groupSpecs) {
      const srep = readJsonSafe(join(s.specDir, "expense-report.json"), null);
      const sb = resolveSpecBudget(workspaceDir, config, s.state.specId, s.state);
      spentSum += Number(srep?.totals?.costUsd ?? 0);
      limitSum += Number(sb.budgetUsd ?? 0);
    }
    return `  [${fmt2(spentSum)} / ${fmt2(limitSum)}]`;
  };

  const foundationSpecs = specs.filter((s) => isFoundationSpec(s));
  const featureSpecs = specs.filter((s) => !isFoundationSpec(s));
  const hasGroupedFeatures = !flags.flat && featureSpecs.some((s) => Boolean(s.state.group));

  if (foundationSpecs.length > 0) {
    lines.push(`Foundations (${foundationSpecs.length})${formatBudgetRollup(foundationSpecs)}`);
    renderGroup(foundationSpecs, "  ");
  }
  if (hasGroupedFeatures) {
    const byGroup = new Map();
    const ungrouped = [];
    for (const s of featureSpecs) {
      if (s.state.group) {
        const key = String(s.state.group).toLowerCase();
        if (!byGroup.has(key)) {
          byGroup.set(key, []);
        }
        byGroup.get(key).push(s);
      } else {
        ungrouped.push(s);
      }
    }
    const sortedGroupKeys = Array.from(byGroup.keys()).sort((a, b) => a.localeCompare(b));
    for (const key of sortedGroupKeys) {
      const items = byGroup.get(key);
      const meta = resolveGroupMeta(config, key);
      const code = items[0]?.state?.groupCode || meta.groupCode;
      const heading = `${meta.label}${code ? ` [${code}]` : ""} (${items.length})${formatBudgetRollup(items)}`;
      lines.push(heading);
      renderGroup(items, "  ");
    }
    if (ungrouped.length > 0) {
      lines.push(`Ungrouped (${ungrouped.length})${formatBudgetRollup(ungrouped)}`);
      renderGroup(ungrouped, "  ");
    }
  } else if (foundationSpecs.length > 0) {
    if (featureSpecs.length > 0) {
      lines.push(`Features (${featureSpecs.length})${formatBudgetRollup(featureSpecs)}`);
      renderGroup(featureSpecs, "  ");
    }
  } else {
    renderGroup(specs, "");
  }

  const adhocRep = readJsonSafe(resolveAdhocExpensePath(workspaceDir), null);
  if (showBudget && adhocRep) {
    lines.push(`Ad-hoc (Free-Form): ${fmt2(adhocRep?.totals?.costUsd ?? 0)}`);
  }

  process.stdout.write(`${lines.join("\n")}\n`);
}

function cmdArchive(workspaceDir, config, args, flags) {
  const ref = args[0] || flags.spec;
  if (!ref) {
    throw new Error("Usage: sdd archive <ID-or-dir> [--unarchive]");
  }
  const unarchive = Boolean(flags.unarchive);
  const spec = resolveSpec(workspaceDir, config, ref, { includeArchived: unarchive });
  if (!spec) {
    throw new Error(`No spec found matching "${ref}".`);
  }

  const folderName = basename(spec.specDir);
  const specsRoot = resolve(workspaceDir, config.specsDir || ".sdd/project/specs");
  const archiveRoot = resolve(workspaceDir, config.archiveDir || ".sdd/project/archive");
  const destRoot = unarchive ? specsRoot : archiveRoot;
  mkdirSync(destRoot, { recursive: true });
  const destDir = join(destRoot, folderName);

  if (resolve(spec.specDir) !== resolve(destDir)) {
    if (existsSync(destDir)) {
      throw new Error(`Destination already exists: ${destDir}`);
    }
    renameSync(spec.specDir, destDir);
  }

  const nextState = { ...spec.state, archived: !unarchive };
  if (!unarchive) {
    nextState.active = false;
    nextState.activeTask = null;
  }
  writeJsonSafe(join(destDir, "state.json"), nextState);
  process.stdout.write(`${unarchive ? "Unarchived" : "Archived"} ${nextState.specId} -> ${destDir}\n`);
}

function cmdSync(workspaceDir, config, flags) {
  const ideRaw = typeof flags.ide === "string" ? flags.ide : "antigravity";
  const result = syncIdeTargets(workspaceDir, config, ideRaw);
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  process.stdout.write(`Synced IDE targets (${result.targets.join(", ")}):\n`);
  for (const f of result.files) {
    process.stdout.write(`  - [${f.target}] ${f.file} (${f.action})\n`);
  }
}

function cmdCiInit(workspaceDir, config, flags) {
  const provider = typeof flags.provider === "string" ? flags.provider : "github";
  const result = generateCiConfig(workspaceDir, config, {
    provider,
    out: typeof flags.out === "string" ? flags.out : "",
    force: Boolean(flags.force),
    gitHooks: Boolean(flags["git-hooks"]),
  });
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  process.stdout.write(`Generated ${result.provider} CI config at ${result.file}\n`);
  if (result.gitHook) {
    process.stdout.write(
      result.gitHook.installed
        ? `Git pre-push hook: ${result.gitHook.file} (${result.gitHook.action})\n`
        : `Git pre-push hook skipped: ${result.gitHook.reason}\n`,
    );
  }
}

function cmdSearch(workspaceDir, config, args, flags) {
  const query = args.join(" ").trim().toLowerCase();
  if (!query) {
    throw new Error("Usage: sdd search <query> [--include-archived] [--json]");
  }
  const hits = [];
  for (const spec of listAllSpecs(workspaceDir, config, { includeArchived: Boolean(flags["include-archived"]) })) {
    const idMatch = String(spec.state.specId || "").toLowerCase().includes(query);
    const slugMatch = String(spec.state.featureSlug || "").toLowerCase().includes(query);
    const groupMatch =
      String(spec.state.group || "").toLowerCase().includes(query) ||
      String(spec.state.groupCode || "").toLowerCase().includes(query);
    const domainMatch = String(spec.state.domain || "").toLowerCase().includes(query);
    const tagsMatch = Array.isArray(spec.state.tags) && spec.state.tags.some((t) => String(t).toLowerCase().includes(query));
    if (idMatch || slugMatch || groupMatch || domainMatch || tagsMatch) {
      hits.push({ id: spec.state.specId, slug: spec.state.featureSlug, file: "state.json" });
      continue;
    }

    const filesToCheck = ["spec.md", "tasks.md", "spec-changes.md"]
      .map((f) => ({ label: f, path: join(spec.specDir, f) }))
      .filter((item) => existsSync(item.path));
    const scenariosDir = join(spec.specDir, "scenarios");
    if (existsSync(scenariosDir)) {
      for (const f of readdirSync(scenariosDir).sort()) {
        if (f.endsWith(".feature")) {
          filesToCheck.push({ label: `scenarios/${f}`, path: join(scenariosDir, f) });
        }
      }
    }

    for (const file of filesToCheck) {
      if (readFileSync(file.path, "utf8").toLowerCase().includes(query)) {
        hits.push({ id: spec.state.specId, slug: spec.state.featureSlug, file: file.label });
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

  const schemasDir = join(coreDir, "schemas");
  const expectedSchemas = ["config.schema.json", "budget.schema.json", "workflow.schema.json", "plugin.schema.json"];
  const missingSchemas = expectedSchemas.filter((f) => !existsSync(join(schemasDir, f)));
  check(
    "core/schemas",
    missingSchemas.length === 0,
    missingSchemas.length === 0 ? `${expectedSchemas.length} JSON schema(s) present` : `Missing: ${missingSchemas.join(", ")}`,
  );

  // Structural schema validation for config.json
  const rawConfig = readJsonSafe(resolveProjectConfigPath(workspaceDir), {});
  const configErrors = [];
  if (rawConfig.profile !== undefined && !VALID_PROFILES.includes(String(rawConfig.profile).toLowerCase())) {
    configErrors.push(`invalid profile "${rawConfig.profile}" (allowed: ${VALID_PROFILES.join(", ")})`);
  }
  if (rawConfig.guard?.mode !== undefined && !["advisory", "strict"].includes(rawConfig.guard.mode)) {
    configErrors.push(`invalid guard.mode "${rawConfig.guard.mode}"`);
  }
  if (rawConfig.languages !== undefined && !Array.isArray(rawConfig.languages)) {
    configErrors.push("languages must be an array");
  }
  if (rawConfig.bdd?.scopes !== undefined && !Array.isArray(rawConfig.bdd.scopes)) {
    configErrors.push("bdd.scopes must be an array");
  }
  configErrors.push(...validateGroupingConfig(rawConfig));
  check(
    "schema-config",
    configErrors.length === 0,
    configErrors.length === 0 ? "config.json matches schema" : configErrors.join("; "),
  );

  // Structural schema validation for budget.json
  const budgetPath = resolveBudgetFilePath(workspaceDir, config);
  const rawBudget = existsSync(budgetPath) ? readJsonSafe(budgetPath, null) : null;
  const budgetErrors = [];
  if (rawBudget) {
    if (typeof rawBudget !== "object") {
      budgetErrors.push("budget.json must be an object");
    } else {
      for (const [label, val] of [
        ["defaults.budgetUsd", rawBudget.defaults?.budgetUsd],
        ["global.maxTotalUsd", rawBudget.global?.maxTotalUsd],
        ["adhoc.warnAtUsd", rawBudget.adhoc?.warnAtUsd],
      ]) {
        if (val !== undefined && (typeof val !== "number" || !Number.isFinite(val) || val < 0)) {
          budgetErrors.push(`${label} must be a non-negative number`);
        }
      }
      if (rawBudget.specs !== undefined && (typeof rawBudget.specs !== "object" || rawBudget.specs === null || Array.isArray(rawBudget.specs))) {
        budgetErrors.push("specs must be an object");
      }
    }
  }
  check(
    "schema-budget",
    budgetErrors.length === 0,
    budgetErrors.length === 0 ? "budget.json matches schema" : budgetErrors.join("; "),
  );

  const specs = listAllSpecs(workspaceDir, config);
  const drifted = specs.filter((s) => checkSpecDrift(s.specDir, s.state).drifted);
  check("spec-drift", drifted.length === 0, drifted.length === 0 ? "Clean" : `${drifted.length} drifted: ${drifted.map((d) => d.state.specId).join(", ")}`);
  const expectedFoundations = resolveFoundationDefs(config);
  if (expectedFoundations.length === 0) {
    check("foundations", true, "disabled");
  } else {
    const presentFoundations = expectedFoundations.filter((def) =>
      specs.some((s) => isFoundationSpec(s) && String(s.state?.featureSlug || "").toLowerCase() === def.slug),
    );
    check("foundations", true, `${presentFoundations.length}/${expectedFoundations.length} foundation specs present`);
  }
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
  runPluginLifecycleHooks(workspaceDir, config, "onApprove", { specId: state.specId, specDir, approvedHash });

  process.stdout.write(`Approved ${state.specId} (${basename(specDir)}) — hash ${approvedHash.slice(0, 12)}\n`);
}

function cmdChange(workspaceDir, config, args, flags) {
  const targetRef = args[0] || flags.spec;
  if (!targetRef) {
    throw new Error(
      'Usage: sdd change <ID-or-specDir> --title "<change summary>" [--reason "..."] [--type task|bugfix|feature|hotfix|refactor|spike|chore|docs]',
    );
  }

  const { specDir, statePath, state } = resolveTargetSpec(workspaceDir, config, targetRef);
  const changeTitle =
    typeof flags.title === "string" && flags.title.trim().length > 0 ? flags.title.trim() : "Follow-up change";
  const reason =
    typeof flags.reason === "string" && flags.reason.trim().length > 0
      ? flags.reason.trim()
      : "Update spec contracts and executable scenarios cleanly.";
  const rawType = typeof flags.type === "string" && flags.type.trim() ? flags.type.trim() : "task";
  const changeType = normalizeWorkItemType(rawType);
  if (!changeType) {
    throw new Error(
      `Unsupported change type \"${rawType}\". Valid values: ${VALID_WORK_ITEM_TYPES.join(", ")}`,
    );
  }
  const changeTypeLabel = workItemTypeLabel(changeType);

  if (config.lifecycle?.allowConcurrentSpecs !== true) {
    for (const existing of listAllSpecs(workspaceDir, config)) {
      if (existing.specDir !== specDir && existing.state.active === true) {
        existing.state.active = false;
        writeJsonSafe(existing.statePath, existing.state);
      }
    }
  }

  const now = new Date().toISOString();
  const dateStr = now.slice(0, 10);
  const previousApprovedHash = state.approvedHash || null;
  const existingHistory = Array.isArray(state.changeHistory) ? state.changeHistory : [];
  const changesPath = join(specDir, "spec-changes.md");
  const legacyChangesPath = join(specDir, "changes.md");
  if (!existsSync(changesPath) && existsSync(legacyChangesPath)) {
    renameSync(legacyChangesPath, changesPath);
  }

  let headerText = "";
  if (!existsSync(changesPath)) {
    const templatePath = join(PLUGIN_ROOT, "templates", "spec-changes.md");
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
    `- **Type**: ${changeTypeLabel}`,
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
      type: changeType,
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
    `Reopened ${state.specId} (${basename(specDir)}) in phase SPEC for Change #${changeNumber} [${changeTypeLabel}]: ${changeTitle}\nLogged to ${changesPath}\n`,
  );
}

function cmdPhase(workspaceDir, config, args, flags) {
  const nextPhase = String(args[0] || "").toUpperCase();
  const { specDir, statePath, state } = resolveTargetSpec(workspaceDir, config, flags.spec);
  const check = validatePhaseTransition(config, state, nextPhase);
  if (!check.ok) {
    throw new Error(check.reason);
  }

  const previousPhase = state.phase;
  state.phase = nextPhase;
  if (nextPhase === "DONE") {
    state.active = false;
    state.activeTask = null;
  }
  writeJsonSafe(statePath, state);
  runPluginLifecycleHooks(workspaceDir, config, "onPhaseChange", {
    specId: state.specId,
    from: previousPhase,
    to: nextPhase,
  });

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
  const allowedScopes = getEffectiveAllowedScopes(config);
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

  const currency = loadBudgetConfig(workspaceDir, config).currency || "USD";
  const fmt = (v, d = 4) => formatCurrency(v, currency, d);
  const metaParts = [];
  if (state.type && state.type !== "feature") metaParts.push(state.type);
  if (state.group) metaParts.push(`group=${state.group}${state.groupCode ? `(${state.groupCode})` : ""}`);
  if (state.domain) metaParts.push(`domain=${state.domain}`);
  if (state.workspace) metaParts.push(`workspace=${state.workspace}`);
  const metaSuffix = metaParts.length > 0 ? ` [${metaParts.join(", ")}]` : "";

  const lines = [
    `Spec: ${state.specId} (${state.featureSlug})${metaSuffix}`,
    `Phase: ${state.phase}${routedTier ? ` (tier: ${routedTier})` : ""} | Active: ${state.active} | Approved: ${state.approved}${drift.drifted ? " [DRIFT DETECTED]" : ""}`,
    `Scenarios: ${featureSummary.totalScenarios} defined${pwResults.hasResults ? `, ${pwResults.passedScenarios} passed, ${pwResults.failedScenarios} failed, ${pwResults.skippedScenarios} skipped` : " (no run results)"}`,
    `Spend: ${fmt(spent)} / ${fmt(limit, 2)} | Rework: ${fmt(rework)} | Subagents: ${fmt(subagent)}`,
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
  const allowedScopes = getEffectiveAllowedScopes(config);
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
    if (isScenariosRequired(config, state)) {
      errors.push("No Gherkin scenarios found under scenarios/*.feature.");
    } else {
      warnings.push("No Gherkin scenarios defined (optional for this profile/spec type).");
    }
  }
  if (featureSummary.missingScopeTags.length > 0) {
    errors.push(`${featureSummary.missingScopeTags.length} scenario(s) missing project scope tag (${allowedScopes.join(", ")}).`);
  }
  if (featureSummary.missingSpecTags.length > 0) {
    errors.push(`${featureSummary.missingSpecTags.length} scenario(s) missing @spec:${state.specId} tag.`);
  }
  if (featureSummary.hasHappyPath && featureSummary.negativeTagsFound.length === 0) {
    const msg = "Spec defines @happy-path scenarios but no negative contract tags (@validation/@auth/@not-found/@conflict/@security).";
    if (resolveProfile(config).requireNegativeTags) {
      errors.push(msg);
    } else {
      warnings.push(msg);
    }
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
  const allowedScopes = getEffectiveAllowedScopes(config);
  const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
  const pwResults = parsePlaywrightResults(workspaceDir, config, state.specId, specDir);
  const report = readJsonSafe(join(specDir, "expense-report.json"), null);
  const verification = readJsonSafe(join(specDir, "verification.json"), null);

  const spent = Number(report?.totals?.costUsd ?? 0);
  const limit = resolveSpecBudget(workspaceDir, config, state.specId, state).budgetUsd;
  const currency = loadBudgetConfig(workspaceDir, config).currency || "USD";
  const fmt = (v, d = 4) => formatCurrency(v, currency, d);
  const util = limit > 0 ? (spent / limit) * 100 : 0;
  const rework = Number(report?.totals?.reworkCostUsd ?? 0);
  const subagent = Number(report?.totals?.subagentCostUsd ?? 0);
  const cacheRate = Number(report?.totals?.cacheHitRatePct ?? 0);

  const scenarioSummary = pwResults.hasResults
    ? `${pwResults.passedScenarios}/${featureSummary.totalScenarios} passing (${pwResults.failedScenarios} failed, ${pwResults.skippedScenarios} skipped)`
    : `${featureSummary.totalScenarios} defined`;

  const metaParts = [];
  if (state.type) metaParts.push(`\`${state.type}\``);
  if (state.group) metaParts.push(`group=\`${state.group}\`${state.groupCode ? ` (\`${state.groupCode}\`)` : ""}`);
  if (state.domain) metaParts.push(`domain=\`${state.domain}\``);
  if (state.workspace) metaParts.push(`workspace=\`${state.workspace}\``);

  const lines = [
    `## SDD Summary — \`${state.specId}\` (${state.featureSlug})`,
    "",
    "| Field | Value |",
    "| :--- | :--- |",
    ...(metaParts.length > 0 ? [`| Type / Metadata | ${metaParts.join(" · ")} |`] : []),
    `| Phase / Approved | \`${state.phase}\` / ${state.approved ? "Yes" : "No"} |`,
    `| Gherkin Scenarios | ${scenarioSummary} |`,
    `| Negative Coverage | ${featureSummary.negativeTagsFound.join(", ") || "None"} |`,
    `| Agent Spend | ${fmt(spent)} / ${fmt(limit, 2)} (${util.toFixed(1)}%) |`,
    `| Cache Hit / Rework / Subagents | ${cacheRate.toFixed(1)}% / ${fmt(rework)} / ${fmt(subagent)} |`,
  ];
  if (verification) {
    lines.push(
      `| Verification Snapshot | \`${verification.verdict}\` (${verification.git?.shortCommit ? `\`${verification.git.shortCommit}\`` : "no git commit"}) |`,
    );
  }

  if (report?.byPhase?.length) {
    lines.push("", "### Phase Breakdown", "", `| Phase | Invocations | Cost (${currency}) |`, "| :--- | ---: | ---: |");
    for (const row of report.byPhase) {
      lines.push(`| \`${row.phase}\` | ${row.invocations} | ${fmt(row.costUsd || 0)} |`);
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
    runPluginLifecycleHooks(workspaceDir, config, "onVerify", { specId: snapshot.specId, verdict: snapshot.verdict });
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
    for (const [kind, stats] of Object.entries(summary.byKind || {})) {
      if (kind !== "api" && kind !== "page") {
        lines.push(`  ${`${kind.toUpperCase()}:`.padEnd(11)} ${stats.covered}/${stats.total} (${stats.coveragePct.toFixed(1)}%)`);
      }
    }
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

async function main() {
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
    case "ui":
      startUiServer(workspaceDir, config, flags);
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
      await runWorkflowCli(workspaceDir, config, args, flags);
      break;
    case "archive":
      cmdArchive(workspaceDir, config, args, flags);
      break;
    case "sync":
      cmdSync(workspaceDir, config, flags);
      break;
    case "ci-init":
      cmdCiInit(workspaceDir, config, flags);
      break;
    default:
      throw new Error(`Unknown command "${command}". Available: ${listCommandNames().join(", ")}`);
  }
}

await main();
