import { isAbsolute, join, relative } from "node:path";

import {
  checkSpecDrift,
  findActiveSpec,
  loadProjectConfig,
  readStdinJson,
  resolveWorkspaceDir,
  writeJsonSafe,
} from "./lib/sdd-utils.mjs";

function extractTargetPath(toolCall) {
  const args = toolCall?.args;
  if (!args || typeof args !== "object") {
    return null;
  }
  return args.Path || args.TargetFile || args.path || args.file_path || null;
}

function normalizeRelativePath(workspaceDir, rawPath) {
  if (!rawPath || typeof rawPath !== "string") {
    return "";
  }
  const absPath = isAbsolute(rawPath) ? rawPath : join(workspaceDir, rawPath);
  return relative(workspaceDir, absPath).replaceAll("\\", "/");
}

function matchesProtectedPath(relPath, protectedPaths) {
  if (!relPath) {
    return false;
  }
  return protectedPaths.some((prefix) => {
    const cleanPrefix = String(prefix).replaceAll("\\", "/");
    return relPath === cleanPrefix || relPath.startsWith(cleanPrefix);
  });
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
  const baseMode = projectConfig.guard?.mode === "strict" ? "strict" : "advisory";

  const targetRaw = extractTargetPath(input.toolCall);
  const relPath = normalizeRelativePath(workspaceDir, targetRaw);

  if (matchesProtectedPath(relPath, protectedPaths) || matchesProtectedPath(relPath, strictPaths)) {
    const isStrictPath = matchesProtectedPath(relPath, strictPaths);
    const mode = baseMode === "strict" || isStrictPath ? "strict" : "advisory";
    const activeSpec = findActiveSpec(workspaceDir, projectConfig);
    const needsApproval =
      !activeSpec ||
      (["SPEC", "SCENARIOS"].includes(String(activeSpec.state?.phase || "")) && activeSpec.state?.approved !== true);

    if (needsApproval) {
      if (mode === "strict") {
        const currentLabel = activeSpec
          ? `${activeSpec.state?.specId || "ACTIVE"} (${activeSpec.state?.phase || "UNKNOWN"})`
          : "no active spec";
        const sourceNote = isStrictPath && baseMode !== "strict" ? " via guard.strictPaths" : "";
        process.stdout.write(
          `${JSON.stringify({
            decision: "deny",
            reason: `SDD Kit strict guard${sourceNote} blocked edit to "${relPath}" (${currentLabel}). Approve .sdd/project/specs/<ID>-<slug>/spec.md and scenarios/*.feature first.`,
          })}\n`,
        );
        return;
      }

      recordAdvisory(input, {
        reason: "unapproved_spec",
        specId: activeSpec?.state?.specId || "NONE",
        phase: activeSpec?.state?.phase || "UNTRACKED",
        targetPath: relPath,
      });
    } else if (activeSpec) {
      const drift = checkSpecDrift(activeSpec.specDir, activeSpec.state);
      if (drift.drifted) {
        if (mode === "strict") {
          process.stdout.write(
            `${JSON.stringify({
              decision: "deny",
              reason: `SDD Kit strict guard detected spec drift for ${activeSpec.state.specId}: spec.md or scenarios/*.feature changed after approval. Re-run sdd approve first.`,
            })}\n`,
          );
          return;
        }

        recordAdvisory(input, {
          reason: "spec_drift",
          specId: activeSpec.state.specId,
          phase: activeSpec.state.phase,
          targetPath: relPath,
        });
      }
    }
  }

  process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
}

main();
