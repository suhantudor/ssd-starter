import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { readJsonSafe, resolveCliTarget } from "./sdd-utils.mjs";

export const CORE_WORKFLOWS_REL = ".sdd/core/workflows";
export const PROJECT_WORKFLOWS_REL = ".sdd/project/workflows";

const VALID_STEP_KINDS = new Set(["command", "agent", "gate"]);

function interpolate(template, tokens) {
  return String(template || "")
    .replaceAll("{{specId}}", tokens.specId)
    .replaceAll("{{specFlag}}", tokens.specFlag)
    .replaceAll("{{runChecksFlag}}", tokens.runChecksFlag)
    .replace(/\s+/g, " ")
    .trim();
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
  return [...core, ...project].sort((a, b) => {
    if (a.source !== b.source) {
      return a.source === "core" ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}

export function executeWorkflow(workspaceDir, config, wf, flags = {}) {
  const dryRun = Boolean(flags["dry-run"]);
  const continueOnError = Boolean(flags["continue-on-error"]);
  const resolvedTarget = resolveCliTarget(workspaceDir, config, typeof flags.spec === "string" ? flags.spec : undefined);
  const specId =
    (typeof flags.spec === "string" && flags.spec.trim() ? flags.spec.trim().toUpperCase() : "") ||
    resolvedTarget?.state?.specId ||
    "";

  const tokens = {
    specId,
    specFlag: specId ? `--spec ${specId}` : "",
    runChecksFlag: flags["run-checks"] ? "--run-checks" : "",
  };

  const results = [];
  let ok = true;
  let halted = false;

  for (const step of wf.steps) {
    if (step.kind === "command") {
      const command = interpolate(step.command, tokens);
      if (dryRun) {
        results.push({
          id: step.id,
          name: step.name || step.id,
          kind: "command",
          status: "planned",
          command,
          optional: Boolean(step.optional),
        });
        continue;
      }
      if (halted) {
        results.push({
          id: step.id,
          name: step.name || step.id,
          kind: "command",
          status: "skipped",
          command,
          optional: Boolean(step.optional),
        });
        continue;
      }

      const proc = spawnSync(command, {
        cwd: workspaceDir,
        shell: true,
        encoding: "utf8",
      });
      const exitCode = proc.status ?? (proc.error ? 1 : 0);
      const passed = exitCode === 0;
      const status = passed ? "passed" : step.optional ? "warn" : "failed";
      if (!passed && !step.optional) {
        ok = false;
        if (!continueOnError) {
          halted = true;
        }
      }
      results.push({
        id: step.id,
        name: step.name || step.id,
        kind: "command",
        status,
        command,
        optional: Boolean(step.optional),
        exitCode,
        stdout: String(proc.stdout || "").trim(),
        stderr: String(proc.stderr || (proc.error ? proc.error.message : "")).trim(),
      });
      continue;
    }

    if (step.kind === "agent") {
      const routingPhase = String(step.routingPhase || "").toUpperCase();
      const tier = (routingPhase && config?.routing?.[routingPhase]) || "default";
      results.push({
        id: step.id,
        name: step.name || step.id,
        kind: "agent",
        status: dryRun ? "planned" : "awaiting_agent",
        role: step.role || "agent",
        routingPhase: routingPhase || null,
        tier,
        readOnly: Boolean(step.readOnly),
        parallelGroup: step.parallelGroup || null,
        fanOutFrom: step.fanOutFrom || null,
        prompt: interpolate(step.prompt, tokens),
        outputSchema: step.outputSchema || null,
      });
      continue;
    }

    if (step.kind === "gate") {
      results.push({
        id: step.id,
        name: step.name || step.id,
        kind: "gate",
        status: "pending",
        criteria: step.criteria || "",
        verdicts: Array.isArray(step.verdicts) ? step.verdicts : [],
      });
    }
  }

  return {
    workflow: wf.name,
    source: wf.source,
    mode: wf.mode,
    dryRun,
    specId: specId || null,
    ok,
    steps: results,
  };
}

function formatRunOutput(run) {
  const lines = [
    `Workflow: ${run.workflow} (${run.source}, mode: ${run.mode}${run.dryRun ? ", dry-run" : ""})`,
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

export function runWorkflowCli(workspaceDir, config, args, flags) {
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
      lines.push(
        `  ${wf.name.padEnd(22)} (${wf.source.padEnd(7)}, ${wf.mode.padEnd(10)}) ${wf.relativeRunbookPath}${stateTag} — ${wf.description}`,
      );
    }
    process.stdout.write(`${lines.join("\n")}\n`);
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
      throw new Error("Usage: sdd workflow run <name> [--spec <ID>] [--run-checks] [--dry-run] [--continue-on-error] [--json]");
    }
    const wf = workflows.find((w) => w.name === target || w.dirName === target);
    if (!wf) {
      const available = workflows.map((w) => w.name).join(", ") || "(none)";
      throw new Error(`Workflow "${target}" not found. Available: ${available}`);
    }
    if (!wf.valid) {
      throw new Error(`Workflow "${wf.name}" is invalid (missing runbook or valid steps in workflow.json).`);
    }
    const result = executeWorkflow(workspaceDir, config, wf, flags);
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

  throw new Error(`Unknown workflow subcommand "${sub}". Available: list, show, run`);
}
