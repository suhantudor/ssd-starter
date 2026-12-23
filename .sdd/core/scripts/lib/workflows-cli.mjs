import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { readJsonSafe, resolveCliTarget, writeJsonSafe } from "./sdd-utils.mjs";

export const CORE_WORKFLOWS_REL = ".sdd/core/workflows";
export const PROJECT_WORKFLOWS_REL = ".sdd/project/workflows";
export const WORKFLOW_RUNS_REL = ".sdd/.cache/workflow-runs";

const VALID_STEP_KINDS = new Set(["command", "agent", "gate"]);
const WORKFLOW_NAME_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;

function lookupPath(obj, dottedPath) {
  const parts = String(dottedPath || "").split(".").filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== "object") {
      return undefined;
    }
    cur = cur[part];
  }
  return cur;
}

function interpolate(template, tokens) {
  return String(template || "")
    .replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_, key) => {
      if (Object.hasOwn(tokens.flat, key)) {
        return String(tokens.flat[key] ?? "");
      }
      const val = lookupPath(tokens.tree, key);
      if (val !== undefined && val !== null) {
        return typeof val === "object" ? JSON.stringify(val) : String(val);
      }
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function stripQuotes(str) {
  const s = String(str || "").trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function evalWhenCondition(expr, tokens) {
  if (!expr || typeof expr !== "string" || !expr.trim()) {
    return true;
  }
  const trimmed = expr.trim();
  const eqMatch = /^(.+?)\s*(==|!=)\s*(.+)$/.exec(trimmed);
  if (eqMatch) {
    const rawLhs = eqMatch[1].trim();
    const op = eqMatch[2];
    const rhs = stripQuotes(eqMatch[3]);
    const lhsVal = lookupPath(tokens.tree, rawLhs) ?? tokens.flat[rawLhs];
    const lhsStr = lhsVal === undefined || lhsVal === null ? "" : String(lhsVal);
    return op === "==" ? lhsStr === rhs : lhsStr !== rhs;
  }
  if (trimmed.startsWith("!")) {
    const inner = trimmed.slice(1).trim();
    const val = lookupPath(tokens.tree, inner) ?? tokens.flat[inner];
    return !val || val === "false" || val === "0";
  }
  const val = lookupPath(tokens.tree, trimmed) ?? tokens.flat[trimmed];
  return Boolean(val && val !== "false" && val !== "0");
}

function scanWorkflowsDir(workspaceDir, relDir, source) {
  const absDir = resolve(workspaceDir, relDir);
  if (!existsSync(absDir)) {
    return [];
  }

  const workflows = [];
  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const wfDir = join(absDir, entry.name);
    const manifestPath = join(wfDir, "workflow.json");
    if (!existsSync(manifestPath)) {
      continue;
    }
    const manifest = readJsonSafe(manifestPath, null);
    if (!manifest || typeof manifest !== "object") {
      workflows.push({
        name: entry.name,
        dirName: entry.name,
        source,
        schemaVersion: 1,
        description: "",
        mode: "sequential",
        runbook: "WORKFLOW.md",
        runbookPath: resolve(wfDir, "WORKFLOW.md"),
        relativeRunbookPath: relative(workspaceDir, resolve(wfDir, "WORKFLOW.md")).replaceAll("\\", "/"),
        runbookExists: false,
        inputs: {},
        steps: [],
        valid: false,
      });
      continue;
    }

    const name = typeof manifest.name === "string" && manifest.name.trim() ? manifest.name.trim() : entry.name;
    const runbook = typeof manifest.runbook === "string" && manifest.runbook.trim() ? manifest.runbook.trim() : "WORKFLOW.md";
    const runbookPath = resolve(wfDir, runbook);
    const runbookExists = existsSync(runbookPath);
    const rawSteps = Array.isArray(manifest.steps) ? manifest.steps : [];
    const stepsValid =
      rawSteps.length > 0 &&
      rawSteps.every(
        (s) =>
          s &&
          typeof s === "object" &&
          typeof s.id === "string" &&
          s.id.trim().length > 0 &&
          VALID_STEP_KINDS.has(String(s.kind || "")),
      );

    workflows.push({
      name,
      dirName: entry.name,
      source,
      schemaVersion: Number(manifest.schemaVersion ?? 1),
      description: typeof manifest.description === "string" ? manifest.description : "",
      mode: manifest.mode === "parallel" ? "parallel" : "sequential",
      runbook,
      runbookPath,
      relativeRunbookPath: relative(workspaceDir, runbookPath).replaceAll("\\", "/"),
      runbookExists,
      inputs: manifest.inputs && typeof manifest.inputs === "object" ? manifest.inputs : {},
      steps: rawSteps,
      valid: Boolean(runbookExists && stepsValid),
    });
  }

  return workflows;
}

export function discoverWorkflows(workspaceDir) {
  const core = scanWorkflowsDir(workspaceDir, CORE_WORKFLOWS_REL, "core");
  const project = scanWorkflowsDir(workspaceDir, PROJECT_WORKFLOWS_REL, "project");
  const coreNames = new Set(core.map((w) => w.name));
  const merged = project.map((w) => (coreNames.has(w.name) ? { ...w, overridesCore: true } : w));
  const projectNames = new Set(project.map((w) => w.name));
  for (const cw of core) {
    if (!projectNames.has(cw.name)) {
      merged.push(cw);
    }
  }
  return merged.sort((a, b) => {
    if (a.source !== b.source) {
      return a.source === "core" ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}

function parseWorkflowInputs(wf, flags = {}) {
  const resolved = {};
  const schemaProps = wf?.inputs?.properties && typeof wf.inputs.properties === "object" ? wf.inputs.properties : {};
  for (const [k, def] of Object.entries(schemaProps)) {
    if (def && Object.hasOwn(def, "default")) {
      resolved[k] = def.default;
    }
  }

  if (typeof flags.inputs === "string" && flags.inputs.trim()) {
    try {
      const parsed = JSON.parse(flags.inputs);
      if (parsed && typeof parsed === "object") {
        Object.assign(resolved, parsed);
      }
    } catch {
      throw new Error(`Invalid JSON passed to --inputs: ${flags.inputs}`);
    }
  }

  const rawInput = flags.input;
  const pairs = Array.isArray(rawInput) ? rawInput : typeof rawInput === "string" ? [rawInput] : [];
  for (const pair of pairs) {
    const eqIdx = String(pair).indexOf("=");
    if (eqIdx === -1) {
      resolved[String(pair).trim()] = true;
    } else {
      const key = String(pair).slice(0, eqIdx).trim();
      const val = String(pair).slice(eqIdx + 1);
      resolved[key] = val;
    }
  }

  return resolved;
}

function runShellAsync(command, cwd, timeoutMs = 120_000) {
  return new Promise((resolvePromise) => {
    let stdout = "";
    let stderr = "";
    let finished = false;

    const child = spawn(command, {
      cwd,
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            if (!finished) {
              finished = true;
              try {
                child.kill("SIGKILL");
              } catch {
                // ignore
              }
              resolvePromise({ exitCode: 124, stdout: stdout.trim(), stderr: `Command timed out after ${timeoutMs}ms` });
            }
          }, timeoutMs)
        : null;

    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", (err) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      resolvePromise({ exitCode: 1, stdout: stdout.trim(), stderr: err.message });
    });
    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      resolvePromise({ exitCode: code ?? 0, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

async function runCommandWithRetries(step, command, workspaceDir) {
  const maxRetries = Math.max(0, Number(step.retries || 0));
  const timeoutMs = Number(step.timeoutMs || 120_000);
  let last = { exitCode: 1, stdout: "", stderr: "" };
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    last = await runShellAsync(command, workspaceDir, timeoutMs);
    if (last.exitCode === 0) {
      return { ...last, attempts: attempt + 1 };
    }
  }
  return { ...last, attempts: maxRetries + 1 };
}

function buildTokens(specId, flags, inputs, stepStateMap) {
  const runChecksFlag = flags["run-checks"] || inputs.runChecks === true || inputs.runChecks === "true" ? "--run-checks" : "";
  const specFlag = specId ? `--spec ${specId}` : "";
  const flat = {
    specId,
    specFlag,
    runChecksFlag,
    ...inputs,
  };
  return {
    flat,
    tree: {
      specId,
      specFlag,
      runChecksFlag,
      inputs,
      steps: stepStateMap,
    },
  };
}

function resolveRunsDir(workspaceDir) {
  return resolve(workspaceDir, WORKFLOW_RUNS_REL);
}

function generateRunId(wfName) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const rand = Math.random().toString(36).slice(2, 6);
  return `${wfName}-${stamp}-${rand}`;
}

function saveRunState(workspaceDir, run) {
  const runsDir = resolveRunsDir(workspaceDir);
  mkdirSync(runsDir, { recursive: true });
  writeJsonSafe(join(runsDir, `${run.runId}.json`), run);
}

export function loadRunState(workspaceDir, runId) {
  if (!runId) {
    return null;
  }
  const filePath = join(resolveRunsDir(workspaceDir), `${runId}.json`);
  return existsSync(filePath) ? readJsonSafe(filePath, null) : null;
}

export function listRunStates(workspaceDir) {
  const runsDir = resolveRunsDir(workspaceDir);
  if (!existsSync(runsDir)) {
    return [];
  }
  return readdirSync(runsDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJsonSafe(join(runsDir, f), null))
    .filter(Boolean)
    .sort((a, b) => String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")));
}

async function runStepsLoop(workspaceDir, config, wf, existingRun, flags = {}) {
  const dryRun = Boolean(flags["dry-run"]);
  const continueOnError = Boolean(flags["continue-on-error"]);
  const specId = existingRun.specId || "";
  const inputs = existingRun.inputs || {};
  const stepMap = new Map((existingRun.steps || []).map((s) => [s.id, s]));
  const stepOutputs = {};
  for (const s of existingRun.steps || []) {
    stepOutputs[s.id] = {
      status: s.status,
      exitCode: s.exitCode,
      stdout: s.stdout || "",
      stderr: s.stderr || "",
      verdict: s.verdict || null,
      output: s.output || null,
    };
  }

  let ok = true;
  let halted = false;
  let paused = false;
  let pausedByGroup = null;
  const results = [];

  let i = 0;
  while (i < wf.steps.length) {
    const step = wf.steps[i];
    const prior = stepMap.get(step.id);

    // Keep already-completed steps when resuming
    if (prior && ["passed", "warn", "skipped", "completed"].includes(prior.status)) {
      results.push(prior);
      if (prior.status === "completed" && ["BLOCKED", "CHANGES_REQUESTED"].includes(String(prior.verdict || "").toUpperCase())) {
        ok = false;
        halted = true;
      }
      i += 1;
      continue;
    }

    const tokens = buildTokens(specId, flags, inputs, stepOutputs);
    if (step.when && !evalWhenCondition(step.when, tokens)) {
      const skipped = {
        id: step.id,
        name: step.name || step.id,
        kind: step.kind,
        status: "skipped",
        reason: `when condition evaluated false: ${step.when}`,
      };
      stepOutputs[step.id] = skipped;
      results.push(skipped);
      i += 1;
      continue;
    }

    // Batch consecutive parallel command steps in the same parallelGroup
    if (
      !dryRun &&
      !halted &&
      !paused &&
      step.kind === "command" &&
      step.parallelGroup &&
      wf.steps[i + 1]?.kind === "command" &&
      wf.steps[i + 1]?.parallelGroup === step.parallelGroup
    ) {
      const groupName = step.parallelGroup;
      const batch = [];
      while (i < wf.steps.length && wf.steps[i].kind === "command" && wf.steps[i].parallelGroup === groupName) {
        const bStep = wf.steps[i];
        const bPrior = stepMap.get(bStep.id);
        if (bPrior && ["passed", "warn", "skipped"].includes(bPrior.status)) {
          results.push(bPrior);
        } else {
          batch.push(bStep);
        }
        i += 1;
      }

      const settled = await Promise.all(
        batch.map(async (bStep) => {
          const bCmd = interpolate(bStep.command, buildTokens(specId, flags, inputs, stepOutputs));
          const proc = await runCommandWithRetries(bStep, bCmd, workspaceDir);
          const passed = proc.exitCode === 0;
          const status = passed ? "passed" : bStep.optional ? "warn" : "failed";
          return {
            id: bStep.id,
            name: bStep.name || bStep.id,
            kind: "command",
            status,
            command: bCmd,
            parallelGroup: groupName,
            optional: Boolean(bStep.optional),
            exitCode: proc.exitCode,
            attempts: proc.attempts,
            stdout: proc.stdout,
            stderr: proc.stderr,
          };
        }),
      );

      for (const r of settled) {
        stepOutputs[r.id] = r;
        results.push(r);
        if (r.status === "failed") {
          ok = false;
          if (!continueOnError) halted = true;
        }
      }
      continue;
    }

    if (step.kind === "command") {
      const command = interpolate(step.command, tokens);
      if (dryRun) {
        const planned = {
          id: step.id,
          name: step.name || step.id,
          kind: "command",
          status: "planned",
          command,
          optional: Boolean(step.optional),
          parallelGroup: step.parallelGroup || null,
        };
        stepOutputs[step.id] = planned;
        results.push(planned);
        i += 1;
        continue;
      }
      if (halted) {
        const skipped = {
          id: step.id,
          name: step.name || step.id,
          kind: "command",
          status: "skipped",
          command,
          optional: Boolean(step.optional),
        };
        stepOutputs[step.id] = skipped;
        results.push(skipped);
        i += 1;
        continue;
      }
      if (paused) {
        const deferred = {
          id: step.id,
          name: step.name || step.id,
          kind: "command",
          status: "pending",
          command,
          optional: Boolean(step.optional),
          blockedBy: "Awaiting completion of prior agent/gate step(s).",
        };
        stepOutputs[step.id] = deferred;
        results.push(deferred);
        i += 1;
        continue;
      }

      const proc = await runCommandWithRetries(step, command, workspaceDir);
      const passed = proc.exitCode === 0;
      const status = passed ? "passed" : step.optional ? "warn" : "failed";
      if (!passed && !step.optional) {
        ok = false;
        if (!continueOnError) {
          halted = true;
        }
      }
      const res = {
        id: step.id,
        name: step.name || step.id,
        kind: "command",
        status,
        command,
        optional: Boolean(step.optional),
        exitCode: proc.exitCode,
        attempts: proc.attempts,
        stdout: proc.stdout,
        stderr: proc.stderr,
      };
      stepOutputs[step.id] = res;
      results.push(res);
      i += 1;
      continue;
    }

    if (step.kind === "agent") {
      const routingPhase = String(step.routingPhase || "").toUpperCase();
      const tier = (routingPhase && config?.routing?.[routingPhase]) || "default";
      const sameParallelGroup = Boolean(paused && pausedByGroup && step.parallelGroup === pausedByGroup);
      const res = {
        id: step.id,
        name: step.name || step.id,
        kind: "agent",
        status: dryRun ? "planned" : halted ? "skipped" : !paused || sameParallelGroup ? "awaiting_agent" : "pending",
        role: step.role || "agent",
        routingPhase: routingPhase || null,
        tier,
        readOnly: Boolean(step.readOnly),
        parallelGroup: step.parallelGroup || null,
        fanOutFrom: step.fanOutFrom || null,
        prompt: interpolate(step.prompt, tokens),
        outputSchema: step.outputSchema || null,
      };
      if (!dryRun && !halted && !paused) {
        paused = true;
        pausedByGroup = step.parallelGroup || null;
      }
      stepOutputs[step.id] = res;
      results.push(res);
      i += 1;
      continue;
    }

    if (step.kind === "gate") {
      const res = {
        id: step.id,
        name: step.name || step.id,
        kind: "gate",
        status: halted ? "skipped" : "pending",
        criteria: step.criteria || "",
        verdicts: Array.isArray(step.verdicts) ? step.verdicts : [],
      };
      if (!dryRun && !halted) {
        paused = true;
        pausedByGroup = null;
      }
      stepOutputs[step.id] = res;
      results.push(res);
      i += 1;
    }
  }

  return { ok, steps: results };
}

export async function executeWorkflow(workspaceDir, config, wf, flags = {}) {
  const dryRun = Boolean(flags["dry-run"]);
  const resolvedTarget = resolveCliTarget(workspaceDir, config, typeof flags.spec === "string" ? flags.spec : undefined);
  const specId =
    (typeof flags.spec === "string" && flags.spec.trim() ? flags.spec.trim().toUpperCase() : "") ||
    resolvedTarget?.state?.specId ||
    "";
  const inputs = parseWorkflowInputs(wf, flags);
  const now = new Date().toISOString();

  const run = {
    runId: dryRun ? null : generateRunId(wf.name),
    workflow: wf.name,
    source: wf.source,
    mode: wf.mode,
    dryRun,
    specId: specId || null,
    inputs,
    createdAt: now,
    updatedAt: now,
    ok: true,
    steps: [],
  };

  const outcome = await runStepsLoop(workspaceDir, config, wf, run, flags);
  run.ok = outcome.ok;
  run.steps = outcome.steps;
  run.updatedAt = new Date().toISOString();

  if (!dryRun) {
    saveRunState(workspaceDir, run);
  }
  return run;
}

export function createProjectWorkflow(workspaceDir, name, flags = {}) {
  const cleanName = String(name || "").trim().toLowerCase();
  if (!WORKFLOW_NAME_RE.test(cleanName)) {
    throw new Error(
      `Invalid workflow name "${name}". Use lowercase letters, digits, and hyphens (1-48 chars).`,
    );
  }
  const wfDir = resolve(workspaceDir, PROJECT_WORKFLOWS_REL, cleanName);
  if (existsSync(wfDir) && !flags.force) {
    throw new Error(`Project workflow already exists: ${wfDir}. Pass --force to overwrite.`);
  }
  const mode = flags.mode === "parallel" ? "parallel" : "sequential";
  const description =
    typeof flags.description === "string" && flags.description.trim()
      ? flags.description.trim()
      : `Project-local SDD workflow (${cleanName}).`;

  mkdirSync(wfDir, { recursive: true });
  writeJsonSafe(join(wfDir, "workflow.json"), {
    schemaVersion: 1,
    name: cleanName,
    description,
    mode,
    runbook: "WORKFLOW.md",
    inputs: {
      type: "object",
      properties: {
        spec: { type: "string", description: "Target spec ID." },
      },
    },
    steps: [
      {
        id: "status-check",
        name: "Check spec status",
        kind: "command",
        command: "node .sdd/core/scripts/sdd.mjs status {{specFlag}}",
      },
      {
        id: "final-gate",
        name: "Final verdict gate",
        kind: "gate",
        criteria: "All prior checks passed.",
        verdicts: ["PASS", "CHANGES_REQUESTED", "BLOCKED"],
      },
    ],
  });
  writeFileSync(
    join(wfDir, "WORKFLOW.md"),
    `# Workflow: \`${cleanName}\`\n\n${description}\n\n## Run\n\n\`\`\`bash\nnode .sdd/core/scripts/sdd.mjs workflow run ${cleanName} --spec <ID>\n\`\`\`\n`,
    "utf8",
  );
  return { name: cleanName, path: relative(workspaceDir, wfDir).replaceAll("\\", "/"), mode };
}

function formatRunOutput(run) {
  const lines = [
    `Workflow: ${run.workflow} (${run.source}, mode: ${run.mode}${run.dryRun ? ", dry-run" : ""})${run.runId ? ` [run: ${run.runId}]` : ""}`,
    `Spec: ${run.specId || "(none)"} | OK: ${run.ok}`,
    "Steps:",
  ];
  for (const s of run.steps) {
    let extra = "";
    if (s.kind === "command") {
      extra = ` — ${s.command}${s.exitCode !== undefined ? ` (exit ${s.exitCode})` : ""}`;
    } else if (s.kind === "agent") {
      extra = ` — role=${s.role}, tier=${s.tier}${s.parallelGroup ? `, group=${s.parallelGroup}` : ""}`;
    } else if (s.kind === "gate" && s.criteria) {
      extra = ` — ${s.criteria}`;
    }
    lines.push(`  [${s.status.padEnd(14)}] ${s.id} (${s.kind})${extra}`);
  }
  return `${lines.join("\n")}\n`;
}

export async function runWorkflowCli(workspaceDir, config, args, flags) {
  const sub = String(args[0] || "list").toLowerCase();
  const workflows = discoverWorkflows(workspaceDir);

  if (sub === "list") {
    if (flags.json) {
      process.stdout.write(`${JSON.stringify({ workflows }, null, 2)}\n`);
      return;
    }
    if (workflows.length === 0) {
      process.stdout.write("No SDD workflows found.\n");
      return;
    }
    const lines = ["SDD Workflows:"];
    for (const wf of workflows) {
      const stateTag = wf.valid ? "" : " [INVALID]";
      const overrideTag = wf.overridesCore ? " [OVERRIDE]" : "";
      lines.push(
        `  ${wf.name.padEnd(22)} (${wf.source.padEnd(7)}, ${wf.mode.padEnd(10)}) ${wf.relativeRunbookPath}${stateTag}${overrideTag} — ${wf.description}`,
      );
    }
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }

  if (sub === "create") {
    const name = args[1];
    if (!name) {
      throw new Error('Usage: sdd workflow create <name> [--mode sequential|parallel] [--description "..."] [--force]');
    }
    const created = createProjectWorkflow(workspaceDir, name, flags);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(created, null, 2)}\n`);
      return;
    }
    process.stdout.write(`Created project workflow "${created.name}" at ${created.path} (mode: ${created.mode}).\n`);
    return;
  }

  if (sub === "status") {
    const runId = args[1];
    if (runId) {
      const run = loadRunState(workspaceDir, runId);
      if (!run) {
        throw new Error(`Workflow run "${runId}" not found.`);
      }
      if (flags.json) {
        process.stdout.write(`${JSON.stringify(run, null, 2)}\n`);
      } else {
        process.stdout.write(formatRunOutput(run));
      }
      return;
    }
    const runs = listRunStates(workspaceDir).slice(0, 15);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify({ runs }, null, 2)}\n`);
      return;
    }
    if (runs.length === 0) {
      process.stdout.write("No recorded workflow runs yet.\n");
      return;
    }
    for (const r of runs) {
      process.stdout.write(`  ${r.runId}  (${r.workflow}, spec=${r.specId || "-"}, ok=${r.ok}, updated=${r.updatedAt})\n`);
    }
    return;
  }

  if (sub === "resume") {
    const runId = args[1];
    if (!runId) {
      throw new Error("Usage: sdd workflow resume <runId> [--step <id>] [--verdict PASS|CHANGES_REQUESTED|BLOCKED] [--output <text-or-json>] [--json]");
    }
    const run = loadRunState(workspaceDir, runId);
    if (!run) {
      throw new Error(`Workflow run "${runId}" not found.`);
    }
    const wf = workflows.find((w) => w.name === run.workflow);
    if (!wf) {
      throw new Error(`Workflow definition "${run.workflow}" not found.`);
    }
    if (typeof flags.step === "string" && flags.step.trim()) {
      const stepId = flags.step.trim();
      const target = run.steps.find((s) => s.id === stepId);
      if (target) {
        target.status = "completed";
        if (typeof flags.verdict === "string") target.verdict = flags.verdict.toUpperCase();
        if (flags.output !== undefined && flags.output !== true) {
          try {
            target.output = JSON.parse(String(flags.output));
          } catch {
            target.output = String(flags.output);
          }
        }
      }
    }
    const outcome = await runStepsLoop(workspaceDir, config, wf, run, flags);
    run.ok = outcome.ok;
    run.steps = outcome.steps;
    run.updatedAt = new Date().toISOString();
    saveRunState(workspaceDir, run);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(run, null, 2)}\n`);
    } else {
      process.stdout.write(formatRunOutput(run));
    }
    if (!run.ok) {
      process.exitCode = 1;
    }
    return;
  }

  if (sub === "show") {
    const target = String(args[1] || "").trim();
    if (!target) {
      throw new Error("Usage: sdd workflow show <name> [--json]");
    }
    const wf = workflows.find((w) => w.name === target || w.dirName === target);
    if (!wf) {
      const available = workflows.map((w) => w.name).join(", ") || "(none)";
      throw new Error(`Workflow "${target}" not found. Available: ${available}`);
    }
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(wf, null, 2)}\n`);
      return;
    }
    const lines = [
      `Workflow: ${wf.name} (${wf.source}, mode: ${wf.mode})`,
      `Description: ${wf.description}`,
      `Runbook: ${wf.runbookPath} (${wf.runbookExists ? "exists" : "MISSING"})`,
      `Steps (${wf.steps.length}):`,
    ];
    for (const s of wf.steps) {
      lines.push(`  - ${s.id} [${s.kind}]: ${s.name || s.id}`);
    }
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }

  if (sub === "run") {
    const target = String(args[1] || "").trim();
    if (!target) {
      throw new Error(
        "Usage: sdd workflow run <name> [--spec <ID>] [--input k=v] [--run-checks] [--dry-run] [--continue-on-error] [--json]",
      );
    }
    const wf = workflows.find((w) => w.name === target || w.dirName === target);
    if (!wf) {
      const available = workflows.map((w) => w.name).join(", ") || "(none)";
      throw new Error(`Workflow "${target}" not found. Available: ${available}`);
    }
    if (!wf.valid) {
      throw new Error(`Workflow "${wf.name}" is invalid (missing runbook or valid steps in workflow.json).`);
    }
    const result = await executeWorkflow(workspaceDir, config, wf, flags);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      process.stdout.write(formatRunOutput(result));
    }
    if (!result.ok) {
      process.exitCode = 1;
    }
    return;
  }

  throw new Error(`Unknown workflow subcommand "${sub}". Available: list, show, create, run, status, resume`);
}
