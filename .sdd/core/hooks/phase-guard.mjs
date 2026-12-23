import { isAbsolute, join, relative } from "node:path";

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
      const needsApproval =
        ["SPEC", "SCENARIOS"].includes(String(focus.spec.state?.phase || "")) &&
        focus.spec.state?.approved !== true;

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
