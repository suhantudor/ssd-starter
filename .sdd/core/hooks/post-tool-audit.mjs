import { appendFileSync, mkdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";

import { matchesPathPatterns } from "../scripts/lib/glob.mjs";
import { resolveWorkspaceForPath } from "../scripts/lib/profiles.mjs";
import {
  checkSpecDrift,
  listAllSpecs,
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

function isSpecContractFile(specDirRel, relPath) {
  const cleanSpecDir = specDirRel.replaceAll("\\", "/").replace(/\/+$/, "");
  if (!cleanSpecDir || !relPath.startsWith(`${cleanSpecDir}/`)) {
    return false;
  }
  const inner = relPath.slice(cleanSpecDir.length + 1);
  return inner === "spec.md" || (inner.startsWith("scenarios/") && inner.endsWith(".feature"));
}

function recordAdvisory(artifactDir, payload) {
  if (typeof artifactDir === "string" && artifactDir.length > 0) {
    const advisoryPath = join(artifactDir, "scratch", ".sdd_advisory.json");
    writeJsonSafe(advisoryPath, {
      ...payload,
      timestamp: new Date().toISOString(),
    });
  }
}

function appendEditAudit(workspaceDir, entry) {
  const cacheDir = join(workspaceDir, ".sdd", ".cache");
  mkdirSync(cacheDir, { recursive: true });
  const auditPath = join(cacheDir, "edit-audit.jsonl");
  appendFileSync(auditPath, `${JSON.stringify(entry)}\n`, "utf8");
}

function main() {
  const input = readStdinJson();
  const workspaceDir = resolveWorkspaceDir(input);
  const projectConfig = loadProjectConfig(workspaceDir);

  if (!projectConfig || input.error) {
    process.stdout.write("{}\n");
    return;
  }

  const targetRaw = extractTargetPath(input.toolCall);
  const relPath = normalizeRelativePath(workspaceDir, targetRaw);
  if (!relPath) {
    process.stdout.write("{}\n");
    return;
  }

  const conversationId = String(input.conversationId || "");
  const artifactDir = typeof input.artifactDirectoryPath === "string" ? input.artifactDirectoryPath : "";
  const now = new Date().toISOString();

  // Check 1: Post-edit spec drift on approved spec.md or scenarios/*.feature
  const specs = listAllSpecs(workspaceDir, projectConfig);
  for (const spec of specs) {
    const specDirRel = relative(resolve(workspaceDir), resolve(spec.specDir)).replaceAll("\\", "/");
    if (isSpecContractFile(specDirRel, relPath) && spec.state?.approved === true) {
      const drift = checkSpecDrift(spec.specDir, spec.state);
      if (drift.drifted) {
        recordAdvisory(artifactDir, {
          reason: "spec_drift_edited",
          specId: spec.state.specId,
          phase: spec.state.phase,
          targetPath: relPath,
          conversationId,
          timestamp: now,
        });
      }
      break;
    }
  }

  // Check 2: Edit audit telemetry for protected paths, strict paths, and specsDir
  const protectedPaths = Array.isArray(projectConfig.guard?.protectedPaths)
    ? projectConfig.guard.protectedPaths
    : ["src/"];
  const strictPaths = Array.isArray(projectConfig.guard?.strictPaths) ? projectConfig.guard.strictPaths : [];
  const specsDirRel = String(projectConfig.specsDir || ".sdd/project/specs").replace(/\/+$/, "") + "/";

  const ws = resolveWorkspaceForPath(projectConfig, relPath);
  const wsProtected = Array.isArray(ws?.config?.protectedPaths) ? ws.config.protectedPaths : [];
  const wsStrict = Array.isArray(ws?.config?.strictPaths) ? ws.config.strictPaths : [];
  if (
    matchesPathPatterns(relPath, protectedPaths) ||
    matchesPathPatterns(relPath, strictPaths) ||
    matchesPathPatterns(relPath, wsProtected) ||
    matchesPathPatterns(relPath, wsStrict) ||
    matchesPathPatterns(relPath, [specsDirRel])
  ) {
    const focus = resolveConversationFocus(workspaceDir, projectConfig, { conversationId, artifactDir });
    appendEditAudit(workspaceDir, {
      timestamp: now,
      conversationId,
      tool: String(input.toolCall?.name || ""),
      targetPath: relPath,
      focusMode: focus.mode,
      specId: focus.spec?.state?.specId || null,
      taskId: focus.taskId || focus.spec?.state?.activeTask || null,
    });
  }

  process.stdout.write("{}\n");
}

main();
