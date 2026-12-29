import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { readJsonSafe, writeJsonSafe } from "./sdd-utils.mjs";

export const VALID_IDE_TARGETS = ["antigravity", "claude-code", "cursor", "codex", "copilot", "windsurf"];

const START_MARKER = "<!-- sdd-kit:start -->";
const END_MARKER = "<!-- sdd-kit:end -->";

function buildManagedMarkdownBlock(config) {
  const name = config?.projectName || "this repository";
  const prefix = config?.idPrefix || "SDD";
  const profile = config?.profile || "standard";
  return `${START_MARKER}
## Spec-Driven Development (\`sdd-kit\`)

This repository uses **sdd-kit** for **${name}** (prefix: \`${prefix}\`, profile: \`${profile}\`).

- Read \`.sdd/project/constitution.md\`, \`.sdd/project/config.json\`, and \`.sdd/project/budget.json\` before changing specs or protected code.
- New chats start in **Free-Form** mode. Ask the user to confirm before binding a conversation to a spec (\`node .sdd/core/scripts/sdd.mjs focus <ID>\` or MCP \`sdd_focus\`).
- **Strict order**: update the SDD spec, tasks, and scenarios FIRST, then change code. Never edit \`src/\` or \`drizzle/\` before the SDD files describe the change. Never skip SDD because a change looks small or urgent.
- Classify entries in \`tasks.md\` and \`spec-changes.md\`: use \`--type task|bugfix|feature|hotfix|refactor|spike|chore|docs\` with \`sdd task add\` and \`sdd change\`.
- Run \`node .sdd/core/scripts/sdd.mjs help\` or use the \`sdd-kit\` MCP server (\`node .sdd/core/mcp/server.mjs\`) for specs, tasks, budgets, discovery, workflows, and verification.
- Never edit approved \`spec.md\` or \`scenarios/*.feature\` without re-running \`sdd approve\`.
${END_MARKER}`;
}

function upsertManagedMarkdown(filePath, block) {
  mkdirSync(dirname(filePath), { recursive: true });
  if (!existsSync(filePath)) {
    writeFileSync(filePath, `${block}\n`, "utf8");
    return "created";
  }
  const existing = readFileSync(filePath, "utf8");
  const startIdx = existing.indexOf(START_MARKER);
  const endIdx = existing.indexOf(END_MARKER);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existing.slice(0, startIdx);
    const after = existing.slice(endIdx + END_MARKER.length);
    writeFileSync(filePath, `${before}${block}${after}`, "utf8");
    return "updated";
  }
  writeFileSync(filePath, `${existing.trimEnd()}\n\n${block}\n`, "utf8");
  return "appended";
}

function upsertMcpJson(filePath) {
  const existing = readJsonSafe(filePath, {});
  const next = existing && typeof existing === "object" ? { ...existing } : {};
  next.mcpServers = next.mcpServers && typeof next.mcpServers === "object" ? { ...next.mcpServers } : {};
  next.mcpServers["sdd-kit"] = {
    command: "node",
    args: [".sdd/core/mcp/server.mjs"],
  };
  writeJsonSafe(filePath, next);
  return existsSync(filePath) ? "synced" : "created";
}

export function syncIdeTargets(workspaceDir, config, rawTargets = ["antigravity"]) {
  const list = Array.isArray(rawTargets)
    ? rawTargets.flatMap((t) => String(t).split(","))
    : String(rawTargets || "antigravity").split(",");
  const targets = Array.from(new Set(list.map((t) => t.trim().toLowerCase()).filter(Boolean)));
  const invalid = targets.filter((t) => !VALID_IDE_TARGETS.includes(t));
  if (invalid.length > 0) {
    throw new Error(`Unsupported IDE target(s): ${invalid.join(", ")}. Valid values: ${VALID_IDE_TARGETS.join(", ")}`);
  }

  const block = buildManagedMarkdownBlock(config);
  const written = [];

  for (const target of targets) {
    if (target === "antigravity") {
      // `.agent/plugins.json` is maintained by `syncPluginsJson`
      written.push({ target, file: ".agent/plugins.json", action: "managed" });
      continue;
    }

    if (target === "claude-code") {
      const mdPath = resolve(workspaceDir, "CLAUDE.md");
      const action = upsertManagedMarkdown(mdPath, block);
      upsertMcpJson(resolve(workspaceDir, ".mcp.json"));
      const settingsPath = resolve(workspaceDir, ".claude", "settings.json");
      const settings = readJsonSafe(settingsPath, {});
      if (!settings.sddKit) {
        settings.sddKit = { mcpServer: "sdd-kit", config: ".sdd/project/config.json" };
        writeJsonSafe(settingsPath, settings);
      }
      written.push({ target, file: "CLAUDE.md", action });
      written.push({ target, file: ".mcp.json", action: "synced" });
      written.push({ target, file: ".claude/settings.json", action: "synced" });
      continue;
    }

    if (target === "cursor") {
      const rulePath = resolve(workspaceDir, ".cursor", "rules", "sdd-kit.mdc");
      mkdirSync(dirname(rulePath), { recursive: true });
      writeFileSync(
        rulePath,
        `---\ndescription: Spec-Driven Development (sdd-kit) workflow rules\nalwaysApply: true\n---\n\n${block}\n`,
        "utf8",
      );
      upsertMcpJson(resolve(workspaceDir, ".cursor", "mcp.json"));
      written.push({ target, file: ".cursor/rules/sdd-kit.mdc", action: "written" });
      written.push({ target, file: ".cursor/mcp.json", action: "synced" });
      continue;
    }

    if (target === "codex") {
      const mdPath = resolve(workspaceDir, "AGENTS.md");
      const action = upsertManagedMarkdown(mdPath, block);
      upsertMcpJson(resolve(workspaceDir, ".mcp.json"));
      written.push({ target, file: "AGENTS.md", action });
      written.push({ target, file: ".mcp.json", action: "synced" });
      continue;
    }

    if (target === "copilot") {
      const mdPath = resolve(workspaceDir, ".github", "copilot-instructions.md");
      const action = upsertManagedMarkdown(mdPath, block);
      written.push({ target, file: ".github/copilot-instructions.md", action });
      continue;
    }

    if (target === "windsurf") {
      const rulePath = resolve(workspaceDir, ".windsurf", "rules", "sdd-kit.md");
      const action = upsertManagedMarkdown(rulePath, block);
      written.push({ target, file: ".windsurf/rules/sdd-kit.md", action });
    }
  }

  return { targets, files: written };
}
