import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

import {
  listAllSpecs,
  loadProjectConfig,
  resolveBudgetFilePath,
  resolveProjectConfigPath,
  resolveSpec,
} from "../scripts/lib/sdd-utils.mjs";

const CORE_DIR = resolve(import.meta.dirname, "..");
const SDD_CLI = join(CORE_DIR, "scripts", "sdd.mjs");
const SERVER_VERSION = "2.1.0";

function resolveDefaultWorkspace() {
  const repoRootCandidate = resolve(CORE_DIR, "..", "..");
  if (existsSync(join(repoRootCandidate, ".sdd", "project", "config.json"))) {
    return repoRootCandidate;
  }
  if (process.env.SDD_WORKSPACE) {
    return resolve(process.env.SDD_WORKSPACE);
  }
  return process.cwd();
}

function resolveTargetWorkspace(args) {
  if (args && typeof args.dir === "string" && args.dir.trim().length > 0) {
    return resolve(args.dir.trim());
  }
  return resolveDefaultWorkspace();
}

function runSddCli(workspaceDir, cliArgs) {
  return execFileSync(process.execPath, [SDD_CLI, ...cliArgs, "--dir", workspaceDir], {
    cwd: workspaceDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

const TOOLS = [
  {
    name: "sdd_status",
    description: "Show status, phase, routing tier, drift, tasks, scenarios, and spend for the active or specified spec.",
    inputSchema: {
      type: "object",
      properties: {
        spec: { type: "string", description: "Optional spec ID or directory." },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
  {
    name: "sdd_tree",
    description: "Return the Project -> Specs -> Tasks tree with optional budgets and tasks.",
    inputSchema: {
      type: "object",
      properties: {
        budget: { type: "boolean", description: "Include spend vs budget." },
        tasks: { type: "boolean", description: "Include task checklist items." },
        json: { type: "boolean", description: "Return JSON output.", default: true },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
  {
    name: "sdd_explain",
    description: "Explain the project overview, a spec, or reverse-lookup which spec owns a route or file.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string", description: "Optional spec ID, /route, or file path." },
        json: { type: "boolean", description: "Return JSON output.", default: true },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
  {
    name: "sdd_budget",
    description: "Inspect or update SDD budgets (show, set, report, bypass, reset-adhoc).",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["show", "set", "report", "bypass", "reset-adhoc"],
          default: "show",
        },
        target: { type: "string", description: "Budget target (global, default, adhoc, or SPEC-ID)." },
        value: { type: "string", description: "USD amount (for set) or on/off (for bypass)." },
        json: { type: "boolean", default: true },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
  {
    name: "sdd_new",
    description: "Create a new spec folder under .sdd/project/specs/ with spec.md, tasks.md, and scenarios.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Optional explicit spec ID (auto-prefixed if omitted)." },
        slug: { type: "string", description: "Kebab-case spec slug." },
        title: { type: "string", description: "Human-readable spec title." },
        budget: { type: "number", description: "Budget cap in USD." },
        surfaces: { type: "string", description: "Comma-separated surfaces (e.g. api,ui,flows)." },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
      required: ["slug"],
    },
  },
  {
    name: "sdd_task",
    description: "Manage checklist tasks in a spec's tasks.md (list, add, start, done).",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "add", "start", "done"], default: "list" },
        spec: { type: "string", description: "Optional spec ID." },
        task_id: { type: "string", description: "Task ID (e.g. T1) for start/done." },
        title: { type: "string", description: "Task title for add." },
        tag: { type: "string", description: "Optional tag (e.g. API, UI) for add." },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
  {
    name: "sdd_lifecycle",
    description: "Run lifecycle commands: approve, phase, audit, verify, change, or pr-summary.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["approve", "phase", "audit", "verify", "change", "pr-summary"],
        },
        spec: { type: "string", description: "Optional spec ID or directory." },
        phase: {
          type: "string",
          enum: ["SPEC", "SCENARIOS", "TESTS", "BUILD", "VERIFY", "DONE"],
          description: "Target phase when action=phase.",
        },
        title: { type: "string", description: "Change title when action=change." },
        reason: { type: "string", description: "Change reason when action=change." },
        run_checks: { type: "boolean", description: "Run conventions.verifyCommands for verify/phase DONE." },
        all: { type: "boolean", description: "Verify all specs when action=verify." },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
      required: ["action"],
    },
  },
  {
    name: "sdd_discover",
    description: "Run brownfield discovery (scan, scaffold, enrich, diff).",
    inputSchema: {
      type: "object",
      properties: {
        mode: { type: "string", enum: ["scan", "scaffold", "enrich", "diff"], default: "scan" },
        spec: { type: "string", description: "Optional spec ID for enrich." },
        force: { type: "boolean", description: "Overwrite existing scaffolded specs." },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
  {
    name: "sdd_coverage",
    description: "Audit API/UI route coverage against scenarios/*.feature files.",
    inputSchema: {
      type: "object",
      properties: {
        fail_under: { type: "number", description: "Fail if coverage percentage is below this threshold." },
        include_spec_md: { type: "boolean" },
        include_dev: { type: "boolean" },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
  {
    name: "sdd_search",
    description: "Search specs, spec.md, and tasks.md for a keyword, ID, or route.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query." },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
      required: ["query"],
    },
  },
  {
    name: "sdd_doctor",
    description: "Run SDD health diagnostics across config, budgets, hooks, MCP, workflows, plugins, and spec drift.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
  {
    name: "sdd_plugins",
    description: "List, create, enable, disable, or sync SDD core and project plugins.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "create", "enable", "disable", "sync"], default: "list" },
        name: { type: "string", description: "Plugin name for create/enable/disable." },
        description: { type: "string", description: "Description for create." },
        with_hooks: { type: "boolean" },
        with_mcp: { type: "boolean" },
        with_skill: { type: "boolean" },
        with_agent: { type: "boolean" },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
  {
    name: "sdd_workflows",
    description: "List, inspect, or run portable declarative workflows in .sdd/core/workflows/ and .sdd/project/workflows/.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "show", "run"], default: "list" },
        name: { type: "string", description: "Workflow name when action=show or action=run." },
        spec: { type: "string", description: "Optional spec ID when action=run." },
        dry_run: { type: "boolean", description: "Plan steps without executing commands when action=run." },
        run_checks: { type: "boolean", description: "Pass --run-checks when action=run." },
        dir: { type: "string", description: "Optional target workspace directory." },
      },
    },
  },
];

function buildCliArgs(toolName, args = {}) {
  switch (toolName) {
    case "sdd_status": {
      const cli = ["status"];
      if (args.spec) cli.push("--spec", String(args.spec));
      return cli;
    }
    case "sdd_tree": {
      const cli = ["tree"];
      if (args.budget) cli.push("--budget");
      if (args.tasks) cli.push("--tasks");
      if (args.json !== false) cli.push("--json");
      return cli;
    }
    case "sdd_explain": {
      const cli = ["explain"];
      if (args.target) cli.push(String(args.target));
      if (args.json !== false) cli.push("--json");
      return cli;
    }
    case "sdd_budget": {
      const action = String(args.action || "show");
      const cli = ["budget", action];
      if (args.target) cli.push(String(args.target));
      if (args.value !== undefined && args.value !== null && args.value !== "") cli.push(String(args.value));
      if ((action === "show" || action === "report") && args.json !== false) cli.push("--json");
      return cli;
    }
    case "sdd_new": {
      const cli = ["new"];
      if (args.id) cli.push(String(args.id));
      cli.push(String(args.slug));
      if (args.title) cli.push("--title", String(args.title));
      if (args.budget !== undefined && args.budget !== null) cli.push("--budget", String(args.budget));
      if (args.surfaces) cli.push("--surfaces", String(args.surfaces));
      return cli;
    }
    case "sdd_task": {
      const action = String(args.action || "list");
      const cli = ["task", action];
      if (action === "add") {
        if (args.tag) cli.push("--tag", String(args.tag));
        if (args.title) cli.push(String(args.title));
      } else if (action === "start" || action === "done") {
        if (args.task_id) cli.push(String(args.task_id));
      } else {
        cli.push("--json");
      }
      if (args.spec) cli.push("--spec", String(args.spec));
      return cli;
    }
    case "sdd_lifecycle": {
      const action = String(args.action);
      const cli = [action];
      if (action === "phase" && args.phase) {
        cli.push(String(args.phase));
      }
      if (action === "change") {
        if (args.spec) cli.push(String(args.spec));
        if (args.title) cli.push("--title", String(args.title));
        if (args.reason) cli.push("--reason", String(args.reason));
      } else if (args.spec) {
        cli.push("--spec", String(args.spec));
      }
      if (action === "verify") {
        if (args.all) cli.push("--all");
        cli.push("--json");
      }
      if ((action === "verify" || action === "phase") && args.run_checks) {
        cli.push("--run-checks");
      }
      return cli;
    }
    case "sdd_discover": {
      const mode = String(args.mode || "scan");
      const cli = ["discover", `--${mode}`, "--json"];
      if (args.spec) cli.push("--spec", String(args.spec));
      if (args.force) cli.push("--force");
      return cli;
    }
    case "sdd_coverage": {
      const cli = ["coverage", "--json"];
      if (args.fail_under !== undefined && args.fail_under !== null) cli.push("--fail-under", String(args.fail_under));
      if (args.include_spec_md) cli.push("--include-spec-md");
      if (args.include_dev) cli.push("--include-dev");
      return cli;
    }
    case "sdd_search":
      return ["search", String(args.query), "--json"];
    case "sdd_doctor":
      return ["doctor", "--json"];
    case "sdd_plugins": {
      const action = String(args.action || "list");
      const cli = ["plugin", action];
      if (args.name) cli.push(String(args.name));
      if (args.description) cli.push("--description", String(args.description));
      if (args.with_hooks) cli.push("--with-hooks");
      if (args.with_mcp) cli.push("--with-mcp");
      if (args.with_skill) cli.push("--with-skill");
      if (args.with_agent) cli.push("--with-agent");
      cli.push("--json");
      return cli;
    }
    case "sdd_workflows": {
      const action = String(args.action || "list");
      const cli = ["workflow", action];
      if ((action === "show" || action === "run") && args.name) cli.push(String(args.name));
      if (action === "run") {
        if (args.spec) cli.push("--spec", String(args.spec));
        if (args.dry_run) cli.push("--dry-run");
        if (args.run_checks) cli.push("--run-checks");
      }
      cli.push("--json");
      return cli;
    }
    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}

function getStaticResourceMap(workspaceDir, config) {
  const budgetPath = config ? resolveBudgetFilePath(workspaceDir, config) : join(workspaceDir, ".sdd", "project", "budget.json");
  return {
    "sdd://config": {
      name: "SDD Project Config",
      mimeType: "application/json",
      path: resolveProjectConfigPath(workspaceDir),
    },
    "sdd://budget": {
      name: "SDD Budgets",
      mimeType: "application/json",
      path: budgetPath,
    },
    "sdd://constitution": {
      name: "SDD Constitution",
      mimeType: "text/markdown",
      path: join(workspaceDir, ".sdd", "project", "constitution.md"),
    },
    "sdd://context-map": {
      name: "SDD Context Map",
      mimeType: "text/markdown",
      path: join(workspaceDir, ".sdd", "project", "context-map.md"),
    },
    "sdd://dashboard": {
      name: "SDD Dashboard",
      mimeType: "text/markdown",
      path: join(workspaceDir, ".sdd", "project", "dashboard.md"),
    },
    "sdd://commands": {
      name: "SDD Core Commands Reference",
      mimeType: "text/markdown",
      path: join(CORE_DIR, "COMMANDS.md"),
    },
  };
}

function listResources(workspaceDir) {
  const config = loadProjectConfig(workspaceDir);
  const staticMap = getStaticResourceMap(workspaceDir, config);
  const resources = [];

  for (const [uri, info] of Object.entries(staticMap)) {
    if (existsSync(info.path)) {
      resources.push({ uri, name: info.name, mimeType: info.mimeType });
    }
  }

  if (config) {
    for (const spec of listAllSpecs(workspaceDir, config)) {
      const id = spec.state?.specId;
      if (!id) continue;
      for (const file of [
        { name: "spec.md", mimeType: "text/markdown" },
        { name: "tasks.md", mimeType: "text/markdown" },
        { name: "state.json", mimeType: "application/json" },
      ]) {
        const filePath = join(spec.specDir, file.name);
        if (existsSync(filePath)) {
          resources.push({
            uri: `sdd://spec/${id}/${file.name}`,
            name: `${id} ${file.name}`,
            mimeType: file.mimeType,
          });
        }
      }
    }
  }

  return resources;
}

function readResource(workspaceDir, uri) {
  if (typeof uri !== "string" || !uri.startsWith("sdd://") || uri.includes("..")) {
    return null;
  }

  const config = loadProjectConfig(workspaceDir);
  const staticMap = getStaticResourceMap(workspaceDir, config);
  if (Object.hasOwn(staticMap, uri)) {
    const info = staticMap[uri];
    if (!existsSync(info.path)) return null;
    return {
      uri,
      mimeType: info.mimeType,
      text: readFileSync(info.path, "utf8"),
    };
  }

  const specMatch = /^sdd:\/\/spec\/([A-Za-z0-9_-]+)\/(spec\.md|tasks\.md|state\.json)$/.exec(uri);
  if (specMatch && config) {
    const [, specId, fileName] = specMatch;
    const spec = resolveSpec(workspaceDir, config, specId);
    if (!spec) return null;
    const filePath = join(spec.specDir, fileName);
    if (!existsSync(filePath)) return null;
    return {
      uri,
      mimeType: fileName.endsWith(".json") ? "application/json" : "text/markdown",
      text: readFileSync(filePath, "utf8"),
    };
  }

  return null;
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function handleRequest(req) {
  const hasId = Object.hasOwn(req, "id") && req.id !== undefined;
  if (!hasId) {
    return;
  }

  const { id, method, params } = req;

  try {
    if (method === "initialize") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion || "2025-03-26",
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: "sdd-kit",
            version: SERVER_VERSION,
          },
        },
      });
      return;
    }

    if (method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
      return;
    }

    if (method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }

    if (method === "tools/call") {
      const toolName = String(params?.name || "");
      const toolArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
      if (!TOOLS.some((t) => t.name === toolName)) {
        send({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `Unknown tool: ${toolName}` }],
            isError: true,
          },
        });
        return;
      }

      const workspaceDir = resolveTargetWorkspace(toolArgs);
      try {
        const cliArgs = buildCliArgs(toolName, toolArgs);
        const output = runSddCli(workspaceDir, cliArgs);
        send({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: output.trimEnd() }],
          },
        });
      } catch (err) {
        const stderr = err?.stderr ? String(err.stderr).trim() : "";
        const stdout = err?.stdout ? String(err.stdout).trim() : "";
        const message = stderr || stdout || err?.message || String(err);
        send({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: message }],
            isError: true,
          },
        });
      }
      return;
    }

    if (method === "resources/list") {
      const workspaceDir = resolveDefaultWorkspace();
      send({
        jsonrpc: "2.0",
        id,
        result: { resources: listResources(workspaceDir) },
      });
      return;
    }

    if (method === "resources/read") {
      const workspaceDir = resolveDefaultWorkspace();
      const uri = params?.uri;
      const content = readResource(workspaceDir, uri);
      if (!content) {
        send({
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: `Resource not found or disallowed: ${uri}` },
        });
        return;
      }
      send({
        jsonrpc: "2.0",
        id,
        result: { contents: [content] },
      });
      return;
    }

    send({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    process.stderr.write(`[sdd-kit mcp] ${err?.stack || err}\n`);
    send({
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: err?.message || "Internal error" },
    });
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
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
  handleRequest(req);
});
