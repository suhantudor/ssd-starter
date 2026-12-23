import { isAbsolute, join, relative } from "node:path";

import { matchesPathPatterns } from "../scripts/lib/glob.mjs";
import { resolveEffectivePhases, resolveProfile, resolveWorkspaceForPath } from "../scripts/lib/profiles.mjs";
import {
  checkSpecDrift,
  loadProjectConfig,
  readStdinJson,
  resolveConversationFocus,
  resolveWorkspaceDir,
  writeJsonSafe,
} from "../scripts/lib/sdd-utils.mjs";

function extractTargetPath(toolCall) {
  const args = toolCall?.args;
  if (!args || typeof args !== "object") {
    return null;
  }
  return args.Path || args.TargetFile || args.path || args.file_path || null;
}

function extractShellWriteTargets(commandLine) {
  if (typeof commandLine !== "string" || !commandLine.trim()) {
    return [];
  }
  const targets = [];
  const patterns = [
    /(?:>>?|\btee(?:\s+-a)?)\s+["']?([^\s"';|&>]+)["']?/g,
    /\bsed\s+-i(?:\s+['"][^'"]*['"])?\s+['"][^'"]*['"]\s+["']?([^\s"';|&]+)["']?/g,
    /\b(?:rm|mv|cp)\s+(?:-[a-zA-Z]+\s+)*(?:\S+\s+)?["']?([^\s"';|&]+)["']?/g,
  ];
  for (const re of patterns) {
    re.lastIndex = 0;
    let m = re.exec(commandLine);
    while (m !== null) {
      const candidate = m[1];
      if (candidate && !candidate.startsWith("-") && candidate !== "/dev/null") {
        targets.push(candidate);
      }
      m = re.exec(commandLine);
    }
  }
  return Array.from(new Set(targets));
}

function normalizeRelativePath(workspaceDir, rawPath) {
  if (!rawPath || typeof rawPath !== "string") {
    return "";
  }
  const absPath = isAbsolute(rawPath) ? rawPath : join(workspaceDir, rawPath);
  return relative(workspaceDir, absPath).replaceAll("\\", "/");
}

function recordAdvisory(input, payload) {
  if (typeof input.artifactDirectoryPath === "string" && input.artifactDirectoryPath.length > 0) {
    const advisoryPath = join(input.artifactDirectoryPath, "scratch", ".sdd_advisory.json");
    writeJsonSafe(advisoryPath, {
      ...payload,
      conversationId: input.conversationId || "",
      timestamp: new Date().toISOString(),
    });
  }
}

function main() {
  const input = readStdinJson();
  const workspaceDir = resolveWorkspaceDir(input);
  const projectConfig = loadProjectConfig(workspaceDir);

  if (!projectConfig) {
    process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
    return;
  }

  const protectedPaths = Array.isArray(projectConfig.guard?.protectedPaths)
    ? projectConfig.guard.protectedPaths
    : ["src/"];
  const strictPaths = Array.isArray(projectConfig.guard?.strictPaths) ? projectConfig.guard.strictPaths : [];
  const profile = resolveProfile(projectConfig);
  const baseMode =
    projectConfig.guard?.mode === "strict" || profile.guardMode === "strict" ? "strict" : "advisory";
  const guardShell =
    typeof projectConfig.guard?.guardShellCommands === "boolean"
      ? projectConfig.guard.guardShellCommands
      : Boolean(profile.guardShellCommands);

  const toolName = String(input.toolCall?.name || "");
  let candidateRelPaths = [];
  if (toolName === "run_command" || toolName === "Bash" || toolName === "shell") {
    if (!guardShell) {
      process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
      return;
    }
    const cmdLine = input.toolCall?.args?.CommandLine || input.toolCall?.args?.command || "";
    candidateRelPaths = extractShellWriteTargets(cmdLine).map((p) => normalizeRelativePath(workspaceDir, p));
  } else {
    const targetRaw = extractTargetPath(input.toolCall);
    const single = normalizeRelativePath(workspaceDir, targetRaw);
    if (single) candidateRelPaths = [single];
  }

  const matchedRelPath = candidateRelPaths.find((rel) => {
    const ws = resolveWorkspaceForPath(projectConfig, rel);
    const wsProtected = Array.isArray(ws?.config?.protectedPaths) ? ws.config.protectedPaths : [];
    const wsStrict = Array.isArray(ws?.config?.strictPaths) ? ws.config.strictPaths : [];
    return (
      matchesPathPatterns(rel, protectedPaths) ||
      matchesPathPatterns(rel, strictPaths) ||
      matchesPathPatterns(rel, wsProtected) ||
      matchesPathPatterns(rel, wsStrict)
    );
  });

  if (matchedRelPath) {
    const relPath = matchedRelPath;
    const ws = resolveWorkspaceForPath(projectConfig, relPath);
    const wsStrict = Array.isArray(ws?.config?.strictPaths) ? ws.config.strictPaths : [];
    const wsModeStrict = ws?.config?.mode === "strict";
    const isStrictPath =
      matchesPathPatterns(relPath, strictPaths) || matchesPathPatterns(relPath, wsStrict) || wsModeStrict;
    const mode = baseMode === "strict" || isStrictPath ? "strict" : "advisory";
    const artifactDir = typeof input.artifactDirectoryPath === "string" ? input.artifactDirectoryPath : "";
    const conversationId = String(input.conversationId || "");
    const focus = resolveConversationFocus(workspaceDir, projectConfig, { conversationId, artifactDir });

    if (focus.mode === "adhoc") {
      if (isStrictPath && baseMode === "strict") {
        process.stdout.write(
          `${JSON.stringify({
            decision: "deny",
            reason: `SDD Kit strict guard via guard.strictPaths blocked ad-hoc edit to "${relPath}". Focus an approved spec first.`,
          })}\n`,
        );
        return;
      }
      process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
      return;
    }

    if (focus.mode === "unbound") {
      if (mode === "strict") {
        const sourceNote = isStrictPath && baseMode !== "strict" ? " via guard.strictPaths" : "";
        process.stdout.write(
          `${JSON.stringify({
            decision: "deny",
            reason: `SDD Kit strict guard${sourceNote} blocked edit to "${relPath}" (conversation is unbound). Confirm with the user whether this edit belongs to a project spec or ad-hoc work, then bind this session internally before retrying.`,
          })}\n`,
        );
        return;
      }
      recordAdvisory(input, {
        reason: "unfocused_edit",
        specId: "UNBOUND",
        phase: "FREE_FORM",
        targetPath: relPath,
      });
      process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
      return;
    }

    if (focus.mode === "spec" && focus.spec) {
      const curPhase = String(focus.spec.state?.phase || "").toUpperCase();
      const effectivePhases = resolveEffectivePhases(projectConfig, focus.spec.state);
      const buildBoundary = effectivePhases.findIndex((p) => p === "TESTS" || p === "BUILD");
      const curIdx = effectivePhases.indexOf(curPhase);
      const isPreBuildPhase =
        ["SPEC", "SCENARIOS"].includes(curPhase) || (buildBoundary > 0 && curIdx >= 0 && curIdx < buildBoundary);
      const needsApproval = isPreBuildPhase && focus.spec.state?.approved !== true;

      if (needsApproval) {
        if (mode === "strict") {
          const currentLabel = `${focus.spec.state?.specId || "ACTIVE"} (${focus.spec.state?.phase || "UNKNOWN"})`;
          const sourceNote = isStrictPath && baseMode !== "strict" ? " via guard.strictPaths" : "";
          process.stdout.write(
            `${JSON.stringify({
              decision: "deny",
              reason: `SDD Kit strict guard${sourceNote} blocked edit to "${relPath}" (${currentLabel}). Approve spec.md and scenarios/*.feature first.`,
            })}\n`,
          );
          return;
        }
        recordAdvisory(input, {
          reason: "unapproved_spec",
          specId: focus.spec.state?.specId || "NONE",
          phase: focus.spec.state?.phase || "UNTRACKED",
          targetPath: relPath,
        });
      } else {
        const drift = checkSpecDrift(focus.spec.specDir, focus.spec.state);
        if (drift.drifted) {
          if (mode === "strict") {
            process.stdout.write(
              `${JSON.stringify({
                decision: "deny",
                reason: `SDD Kit strict guard detected spec drift for ${focus.spec.state.specId}: spec.md or scenarios/*.feature changed after approval. Re-run sdd approve first.`,
              })}\n`,
            );
            return;
          }
          recordAdvisory(input, {
            reason: "spec_drift",
            specId: focus.spec.state.specId,
            phase: focus.spec.state.phase,
            targetPath: relPath,
          });
        }
      }
    }
  }

  process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
}

main();
