import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import {
  loadProjectConfig,
  readJsonSafe,
  resolveProjectConfigPath,
  writeJsonSafe,
} from "./sdd-utils.mjs";

export const CORE_PLUGINS_REL = ".sdd/core/plugins";
export const PROJECT_PLUGINS_REL = ".sdd/project/plugins";

const PLUGIN_NAME_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;

function scanPluginsDir(workspaceDir, relDir, scope, config) {
  const absDir = resolve(workspaceDir, relDir);
  if (!existsSync(absDir)) {
    return [];
  }

  const coreEnabled = new Set(
    Array.isArray(config?.plugins?.coreEnabled) ? config.plugins.coreEnabled.map((n) => String(n)) : [],
  );
  const projectDisabled = new Set(
    Array.isArray(config?.plugins?.projectDisabled) ? config.plugins.projectDisabled.map((n) => String(n)) : [],
  );

  const items = [];
  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const dirName = entry.name;
    const pluginDir = join(absDir, dirName);
    const manifestPath = join(pluginDir, "plugin.json");
    if (!existsSync(manifestPath)) {
      continue;
    }
    const manifest = readJsonSafe(manifestPath, {});
    const name = typeof manifest?.name === "string" && manifest.name.trim() ? manifest.name.trim() : dirName;

    let enabled = false;
    if (scope === "core") {
      enabled = coreEnabled.has(dirName);
    } else {
      if (projectDisabled.has(dirName)) {
        enabled = false;
      } else if (manifest?.disabled === true) {
        enabled = false;
      } else {
        enabled = true;
      }
    }

    items.push({
      name,
      dirName,
      scope,
      path: relative(workspaceDir, pluginDir).replaceAll("\\", "/"),
      displayName: typeof manifest?.displayName === "string" ? manifest.displayName : name,
      version: typeof manifest?.version === "string" ? manifest.version : "1.0.0",
      description: typeof manifest?.description === "string" ? manifest.description : "",
      enabled,
      lifecycleHooks: manifest?.lifecycleHooks && typeof manifest.lifecycleHooks === "object" ? manifest.lifecycleHooks : {},
      capabilities: {
        hasHooks: existsSync(join(pluginDir, "hooks.json")),
        hasMcp: existsSync(join(pluginDir, "mcp_config.json")),
        hasRules: existsSync(join(pluginDir, "rules")),
        hasSkills: existsSync(join(pluginDir, "skills")),
        hasAgents: existsSync(join(pluginDir, "agents")),
      },
    });
  }

  return items;
}

export function discoverPlugins(workspaceDir, config = null) {
  const effectiveConfig = config || loadProjectConfig(workspaceDir);
  const corePlugins = scanPluginsDir(workspaceDir, CORE_PLUGINS_REL, "core", effectiveConfig);
  const projectPlugins = scanPluginsDir(workspaceDir, PROJECT_PLUGINS_REL, "project", effectiveConfig);
  return [...corePlugins, ...projectPlugins].sort((a, b) => {
    if (a.scope !== b.scope) {
      return a.scope === "core" ? -1 : 1;
    }
    return a.dirName.localeCompare(b.dirName);
  });
}

export function runPluginLifecycleHooks(workspaceDir, config, hookName, payload = {}) {
  const results = [];
  let plugins = [];
  try {
    plugins = discoverPlugins(workspaceDir, config).filter((p) => p.enabled);
  } catch {
    return results;
  }
  for (const plugin of plugins) {
    const cmd = plugin.lifecycleHooks?.[hookName];
    if (typeof cmd !== "string" || !cmd.trim()) {
      continue;
    }
    const pluginDir = resolve(workspaceDir, plugin.path);
    const proc = spawnSync(cmd, {
      cwd: pluginDir,
      shell: true,
      input: JSON.stringify({ event: hookName, workspaceDir, ...payload }),
      encoding: "utf8",
      timeout: 30_000,
    });
    results.push({
      plugin: plugin.name,
      hook: hookName,
      exitCode: proc.status ?? 1,
      stdout: String(proc.stdout || "").trim(),
      stderr: String(proc.stderr || "").trim(),
    });
  }
  return results;
}

function isManagedEntry(entry) {
  if (!entry || typeof entry !== "object") {
    return false;
  }
  if (
    entry.path === "~/.sdd-plugins" &&
    Array.isArray(entry.include_only) &&
    entry.include_only.includes("sdd-kit")
  ) {
    return true;
  }
  if (
    entry.path === ".sdd" &&
    Array.isArray(entry.include_only) &&
    entry.include_only.includes("core")
  ) {
    return true;
  }
  if (entry.path === CORE_PLUGINS_REL || entry.path === PROJECT_PLUGINS_REL) {
    return true;
  }
  return false;
}

export function syncPluginsJson(workspaceDir, config = null) {
  const pluginsJsonPath = join(workspaceDir, ".agent", "plugins.json");
  const existing = readJsonSafe(pluginsJsonPath, { entries: [] });
  const existingEntries = Array.isArray(existing?.entries) ? existing.entries : [];

  const preservedEntries = existingEntries.filter((entry) => !isManagedEntry(entry));
  const managedEntries = [{ path: ".sdd", include_only: ["core"] }];

  const effectiveConfig = config || loadProjectConfig(workspaceDir);
  let enabledCore = [];
  let enabledProject = [];

  if (effectiveConfig) {
    const discovered = discoverPlugins(workspaceDir, effectiveConfig);
    enabledCore = discovered.filter((p) => p.scope === "core" && p.enabled).map((p) => p.dirName);
    enabledProject = discovered.filter((p) => p.scope === "project" && p.enabled).map((p) => p.dirName);

    if (enabledCore.length > 0) {
      managedEntries.push({ path: CORE_PLUGINS_REL, include_only: enabledCore });
    }
    if (enabledProject.length > 0) {
      managedEntries.push({ path: PROJECT_PLUGINS_REL, include_only: enabledProject });
    }
  }

  const entries = [...managedEntries, ...preservedEntries];
  writeJsonSafe(pluginsJsonPath, { ...existing, entries });

  return { entries, enabledCore, enabledProject };
}

function toDisplayName(slug) {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

function buildStarterMcpServer(pluginName) {
  return `import { createInterface } from "node:readline";

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

function send(msg) {
  process.stdout.write(\`\${JSON.stringify(msg)}\\n\`);
}

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  const hasId = Object.hasOwn(req, "id") && req.id !== undefined;
  if (!hasId) return;

  if (req.method === "initialize") {
    send({
      jsonrpc: "2.0",
      id: req.id,
      result: {
        protocolVersion: req.params?.protocolVersion || "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: ${JSON.stringify(pluginName)}, version: "1.0.0" },
      },
    });
    return;
  }
  if (req.method === "ping") {
    send({ jsonrpc: "2.0", id: req.id, result: {} });
    return;
  }
  if (req.method === "tools/list") {
    send({
      jsonrpc: "2.0",
      id: req.id,
      result: {
        tools: [
          {
            name: ${JSON.stringify(`${pluginName.replaceAll("-", "_")}_ping`)},
            description: "Verify that the ${pluginName} MCP server is reachable.",
            inputSchema: { type: "object", properties: {} },
          },
        ],
      },
    });
    return;
  }
  if (req.method === "tools/call") {
    send({
      jsonrpc: "2.0",
      id: req.id,
      result: {
        content: [{ type: "text", text: JSON.stringify({ plugin: ${JSON.stringify(pluginName)}, ok: true }) }],
      },
    });
    return;
  }
  send({ jsonrpc: "2.0", id: req.id, error: { code: -32601, message: \`Method not found: \${req.method}\` } });
});
`;
}

export function createProjectPlugin(workspaceDir, config, name, flags = {}) {
  const cleanName = String(name || "").trim().toLowerCase();
  if (!PLUGIN_NAME_RE.test(cleanName)) {
    throw new Error(
      `Invalid plugin name "${name}". Use lowercase letters, digits, and hyphens (1-48 chars, starting with letter/digit).`,
    );
  }

  const pluginDir = resolve(workspaceDir, PROJECT_PLUGINS_REL, cleanName);
  if (existsSync(pluginDir) && !flags.force) {
    throw new Error(`Project plugin already exists: ${pluginDir}. Pass --force to overwrite.`);
  }

  const displayName = toDisplayName(cleanName);
  const description =
    typeof flags.description === "string" && flags.description.trim()
      ? flags.description.trim()
      : `Project-local SDD extension plugin (${displayName}).`;

  mkdirSync(join(pluginDir, "rules"), { recursive: true });
  writeJsonSafe(join(pluginDir, "plugin.json"), {
    name: cleanName,
    displayName,
    version: "1.0.0",
    description,
  });

  writeFileSync(
    join(pluginDir, "rules", "AGENTS.md"),
    `# ${displayName} Rules\n\nAdd repository-specific guidelines enforced while the \`${cleanName}\` plugin is enabled.\n`,
    "utf8",
  );

  const scaffolded = ["plugin.json", "rules/AGENTS.md"];

  if (flags["with-hooks"]) {
    mkdirSync(join(pluginDir, "hooks"), { recursive: true });
    writeJsonSafe(join(pluginDir, "hooks.json"), {
      [`${cleanName}-pre-tool-check`]: {
        PreToolUse: [
          {
            matcher: "write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content",
            hooks: [
              {
                type: "command",
                command: "node ./hooks/check.mjs",
                timeout: 10,
              },
            ],
          },
        ],
      },
    });
    writeFileSync(
      join(pluginDir, "hooks", "check.mjs"),
      `import { readFileSync } from "node:fs";

try {
  const raw = readFileSync(0, "utf8").trim();
  if (raw) JSON.parse(raw);
} catch {
  // Fail open on malformed stdin
}

process.stdout.write(\`\${JSON.stringify({ decision: "allow" })}\\n\`);
`,
      "utf8",
    );
    scaffolded.push("hooks.json", "hooks/check.mjs");
  }

  if (flags["with-mcp"]) {
    mkdirSync(join(pluginDir, "mcp"), { recursive: true });
    writeJsonSafe(join(pluginDir, "mcp_config.json"), {
      mcpServers: {
        [cleanName]: {
          command: "node",
          args: ["mcp/server.mjs"],
        },
      },
    });
    writeFileSync(join(pluginDir, "mcp", "server.mjs"), buildStarterMcpServer(cleanName), "utf8");
    scaffolded.push("mcp_config.json", "mcp/server.mjs");
  }

  if (flags["with-skill"]) {
    const skillDir = join(pluginDir, "skills", cleanName);
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(
      join(skillDir, "SKILL.md"),
      `---
name: ${cleanName}
description: Custom project workflow and guidelines provided by the ${cleanName} plugin.
---

# ${displayName} Skill

Document step-by-step instructions and commands for \`${cleanName}\` here.
`,
      "utf8",
    );
    scaffolded.push(`skills/${cleanName}/SKILL.md`);
  }

  if (flags["with-agent"]) {
    const agentsDir = join(pluginDir, "agents");
    mkdirSync(agentsDir, { recursive: true });
    writeFileSync(
      join(agentsDir, `${cleanName}-specialist.md`),
      `---
name: ${cleanName}-specialist
description: Specialist subagent provided by the ${cleanName} plugin.
tools:
  - view_file
  - write_to_file
  - replace_file_content
  - grep_search
  - find_by_name
  - list_dir
  - run_command
mainAgent: false
subagent: true
commandExecutionPolicy: auto
---

# ${displayName} Specialist

Describe the responsibilities and guardrails for this specialist agent.
`,
      "utf8",
    );
    scaffolded.push(`agents/${cleanName}-specialist.md`);
  }

  const syncResult = syncPluginsJson(workspaceDir, config);
  return { name: cleanName, path: relative(workspaceDir, pluginDir).replaceAll("\\", "/"), scaffolded, syncResult };
}

export function setPluginEnabled(workspaceDir, config, name, enabled) {
  const targetName = String(name || "").trim();
  if (!targetName) {
    throw new Error(`Usage: sdd plugin ${enabled ? "enable" : "disable"} <name>`);
  }

  const discovered = discoverPlugins(workspaceDir, config);
  const plugin = discovered.find((p) => p.dirName === targetName || p.name === targetName);
  if (!plugin) {
    const available = discovered.map((p) => p.dirName).join(", ") || "(none)";
    throw new Error(`Plugin "${targetName}" not found. Available: ${available}`);
  }

  const configPath = resolveProjectConfigPath(workspaceDir);
  const rawConfig = readJsonSafe(configPath, {});
  const nextPlugins = {
    coreEnabled: Array.isArray(rawConfig?.plugins?.coreEnabled) ? [...rawConfig.plugins.coreEnabled] : [],
    projectDisabled: Array.isArray(rawConfig?.plugins?.projectDisabled) ? [...rawConfig.plugins.projectDisabled] : [],
  };

  if (plugin.scope === "core") {
    const set = new Set(nextPlugins.coreEnabled.map((n) => String(n)));
    if (enabled) {
      set.add(plugin.dirName);
    } else {
      set.delete(plugin.dirName);
    }
    nextPlugins.coreEnabled = Array.from(set).sort();
  } else {
    const set = new Set(nextPlugins.projectDisabled.map((n) => String(n)));
    if (enabled) {
      set.delete(plugin.dirName);
      const manifestPath = resolve(workspaceDir, plugin.path, "plugin.json");
      const manifest = readJsonSafe(manifestPath, null);
      if (manifest && manifest.disabled === true) {
        delete manifest.disabled;
        writeJsonSafe(manifestPath, manifest);
      }
    } else {
      set.add(plugin.dirName);
    }
    nextPlugins.projectDisabled = Array.from(set).sort();
  }

  const updatedConfig = { ...rawConfig, plugins: nextPlugins };
  writeJsonSafe(configPath, updatedConfig);

  const syncResult = syncPluginsJson(workspaceDir, updatedConfig);
  return { plugin: { ...plugin, enabled }, syncResult };
}

function formatCapabilities(caps) {
  const tags = [];
  if (caps.hasHooks) tags.push("hooks");
  if (caps.hasMcp) tags.push("mcp");
  if (caps.hasRules) tags.push("rules");
  if (caps.hasSkills) tags.push("skills");
  if (caps.hasAgents) tags.push("agents");
  return tags.length > 0 ? tags.join(",") : "manifest";
}

export function runPluginCli(workspaceDir, config, args, flags) {
  const sub = String(args[0] || "list").toLowerCase();

  if (sub === "list") {
    const plugins = discoverPlugins(workspaceDir, config);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify({ plugins }, null, 2)}\n`);
      return;
    }
    if (plugins.length === 0) {
      process.stdout.write("No core or project plugins found.\n");
      return;
    }
    const lines = ["SDD Plugins:"];
    for (const p of plugins) {
      const state = p.enabled ? "enabled " : "disabled";
      lines.push(
        `  [${state}] ${p.dirName.padEnd(18)} (${p.scope.padEnd(7)}) [${formatCapabilities(p.capabilities)}] — ${p.description || p.displayName}`,
      );
    }
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }

  if (sub === "create") {
    const name = args[1];
    if (!name) {
      throw new Error(
        'Usage: sdd plugin create <name> [--description "..."] [--with-hooks] [--with-mcp] [--with-skill] [--with-agent] [--force]',
      );
    }
    const result = createProjectPlugin(workspaceDir, config, name, flags);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    process.stdout.write(
      `Created project plugin "${result.name}" at ${result.path}\n  Files: ${result.scaffolded.join(", ")}\n  Synced .agent/plugins.json\n`,
    );
    return;
  }

  if (sub === "enable" || sub === "disable") {
    const enabled = sub === "enable";
    const result = setPluginEnabled(workspaceDir, config, args[1], enabled);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    process.stdout.write(
      `${enabled ? "Enabled" : "Disabled"} ${result.plugin.scope} plugin "${result.plugin.dirName}" and synced .agent/plugins.json.\n`,
    );
    return;
  }

  if (sub === "sync") {
    const result = syncPluginsJson(workspaceDir, config);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    process.stdout.write(
      `Synced .agent/plugins.json (core enabled: ${result.enabledCore.join(", ") || "none"} | project enabled: ${result.enabledProject.join(", ") || "none"}).\n`,
    );
    return;
  }

  throw new Error(`Unknown plugin subcommand "${sub}". Available: list, create, enable, disable, sync`);
}
