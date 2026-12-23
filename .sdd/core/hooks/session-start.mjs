import {
  checkSpecDrift,
  listAllSpecs,
  loadProjectConfig,
  readStdinJson,
  resolveWorkspaceDir,
} from "../scripts/lib/sdd-utils.mjs";
import { discoverPlugins } from "../scripts/lib/plugins-cli.mjs";

function main() {
  const input = readStdinJson();
  const workspaceDir = resolveWorkspaceDir(input);
  const projectConfig = loadProjectConfig(workspaceDir);

  if (!projectConfig) {
    process.stdout.write(`${JSON.stringify({ injectSteps: [] })}\n`);
    return;
  }

  const projectName = projectConfig.projectName || "project";
  const idPrefix = projectConfig.idPrefix || "SDD";
  const guardMode = projectConfig.guard?.mode === "strict" ? "strict" : "advisory";
  const adapter = projectConfig.bdd?.adapter || "none";

  const specs = listAllSpecs(workspaceDir, projectConfig);
  const openSpecs = specs.filter((s) => String(s.state?.phase || "").toUpperCase() !== "DONE");
  const driftedIds = specs
    .filter((s) => checkSpecDrift(s.specDir, s.state).drifted)
    .map((s) => s.state?.specId)
    .filter(Boolean);

  let activePlugins = 0;
  let totalPlugins = 0;
  try {
    const plugins = discoverPlugins(workspaceDir, projectConfig);
    totalPlugins = plugins.length;
    activePlugins = plugins.filter((p) => p.enabled).length;
  } catch {
    // Never fail session start on plugin discovery issues
  }

  const lines = [
    `SDD Kit active for ${projectName} (prefix: ${idPrefix}, profile: ${projectConfig.profile || "standard"}, guard: ${guardMode}, adapter: ${adapter}).`,
    `Specs: ${specs.length} total, ${openSpecs.length} open${driftedIds.length > 0 ? `, drifted: ${driftedIds.join(", ")}` : ""}.`,
  ];

  if (openSpecs.length > 0) {
    const preview = openSpecs
      .slice(0, 5)
      .map((s) => {
        const taskPart = s.state?.activeTask ? `:${s.state.activeTask}` : "";
        return `${s.state.specId} (${s.state.phase}${taskPart})`;
      })
      .join(", ");
    lines.push(`Open specs: ${preview}${openSpecs.length > 5 ? `, +${openSpecs.length - 5} more` : ""}.`);
  }

  if (totalPlugins > 0) {
    lines.push(`Plugins: ${activePlugins}/${totalPlugins} enabled.`);
  }

  lines.push(
    "Session starts in Free-Form mode. Use `sdd_*` MCP tools (e.g., `sdd_focus`, `sdd_status`, `sdd_tree`, `sdd_budget`) or workflows in `.sdd/core/workflows/` (`sdd workflow list`).",
  );

  process.stdout.write(
    `${JSON.stringify({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: lines.join(" "),
          },
        },
      ],
    })}\n`,
  );
}

main();
