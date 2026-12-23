import { existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { runPluginLifecycleHooks } from "./lib/plugins-cli.mjs";
import { isScenariosRequired, resolveProfile } from "./lib/profiles.mjs";
import {
  checkSpecDrift,
  findUnresolvedClarifications,
  inspectFeatureFiles,
  listAllSpecs,
  loadProjectConfig,
  readJsonSafe,
  resolveProjectConfigPath,
  scanSurfaceCoverage,
} from "./lib/sdd-utils.mjs";

function parseFlags(argv) {
  const flags = {
    dir: process.cwd(),
    allowActive: false,
    maxBudget: null,
    requireVerified: false,
    minCoverage: null,
    workspace: "",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--dir" && argv[i + 1]) {
      flags.dir = resolve(argv[i + 1]);
      i += 1;
    } else if (token === "--workspace" && argv[i + 1]) {
      flags.workspace = argv[i + 1];
      i += 1;
    } else if (token === "--allow-active") {
      flags.allowActive = true;
    } else if (token === "--max-budget" && argv[i + 1]) {
      flags.maxBudget = Number(argv[i + 1]);
      i += 1;
    } else if (token === "--require-verified") {
      flags.requireVerified = true;
    } else if (token === "--min-coverage" && argv[i + 1]) {
      flags.minCoverage = Number(argv[i + 1]);
      i += 1;
    }
  }
  return flags;
}

function main() {
  const flags = parseFlags(process.argv.slice(2));
  const workspaceDir = flags.dir;
  const configPath = resolveProjectConfigPath(workspaceDir);

  if (!existsSync(configPath)) {
    process.stderr.write(`CI Gate FAILED: Missing ${configPath}\n`);
    process.exitCode = 1;
    return;
  }

  const config = loadProjectConfig(workspaceDir);
  if (!config) {
    process.stderr.write(`CI Gate FAILED: Invalid or disabled ${configPath}\n`);
    process.exitCode = 1;
    return;
  }

  const failures = [];
  const profile = resolveProfile(config);
  const specs = listAllSpecs(workspaceDir, config, flags.workspace ? { workspace: flags.workspace } : {});
  const allowedScopes = Array.isArray(config.bdd?.scopes) ? config.bdd.scopes : [];

  for (const { specDir, state } of specs) {
    const label = `${state.specId || basename(specDir)} (${basename(specDir)})`;

    if (!flags.allowActive && state.active === true) {
      failures.push(
        `${label}: spec is still marked active=true (phase ${state.phase}). Finish and transition to DONE before merging.`,
      );
    }

    const drift = checkSpecDrift(specDir, state);
    if (drift.drifted) {
      failures.push(`${label}: spec drift detected (spec.md or scenarios/*.feature modified after approval).`);
    }

    const featureSummary = inspectFeatureFiles(specDir, allowedScopes, state.specId);
    if (isScenariosRequired(config, state) && featureSummary.totalScenarios === 0) {
      failures.push(`${label}: no Gherkin scenarios found (required by profile/type).`);
    }
    if (featureSummary.missingScopeTags.length > 0) {
      failures.push(`${label}: ${featureSummary.missingScopeTags.length} scenario(s) missing project scope tag.`);
    }
    if (featureSummary.missingSpecTags.length > 0) {
      failures.push(`${label}: ${featureSummary.missingSpecTags.length} scenario(s) missing @spec:${state.specId} tag.`);
    }
    if (profile.requireNegativeTags && featureSummary.hasHappyPath && featureSummary.negativeTagsFound.length === 0) {
      failures.push(`${label}: strict profile requires negative contract tags alongside @happy-path.`);
    }
    const clarifications = findUnresolvedClarifications(specDir);
    if (clarifications.length > 0) {
      failures.push(`${label}: ${clarifications.length} unresolved [NEEDS CLARIFICATION] marker(s).`);
    }

    if (flags.maxBudget !== null && Number.isFinite(flags.maxBudget)) {
      const report = readJsonSafe(join(specDir, "expense-report.json"), null);
      const spent = Number(report?.totals?.costUsd ?? 0);
      if (spent > flags.maxBudget) {
        failures.push(`${label}: spend $${spent.toFixed(4)} exceeds CI max-budget $${flags.maxBudget.toFixed(2)}.`);
      }
    }

    if ((flags.requireVerified || profile.requireVerification) && String(state.phase || "").toUpperCase() === "DONE") {
      const verification = readJsonSafe(join(specDir, "verification.json"), null);
      if (!verification) {
        failures.push(`${label}: DONE spec is missing verification.json (run sdd verify or phase DONE).`);
      } else if (verification.verdict !== "verified") {
        failures.push(`${label}: verification verdict is "${verification.verdict}" (expected "verified").`);
      }
    }
  }

  const hookResults = runPluginLifecycleHooks(workspaceDir, config, "onCiCheck", {
    specsCount: specs.length,
    failuresCount: failures.length,
  });
  for (const hr of hookResults) {
    if (hr.exitCode !== 0) {
      failures.push(`Plugin "${hr.plugin}" onCiCheck hook failed (exit ${hr.exitCode}): ${hr.stderr || hr.stdout}`);
    }
  }

  if (flags.minCoverage !== null && Number.isFinite(flags.minCoverage)) {
    const coverage = scanSurfaceCoverage(workspaceDir, config);
    if (coverage.coveragePct < flags.minCoverage) {
      failures.push(
        `Surface coverage ${coverage.coveragePct.toFixed(1)}% (${coverage.covered}/${coverage.total}) is below required ${flags.minCoverage.toFixed(1)}%.`,
      );
    }
  }

  if (failures.length > 0) {
    for (const msg of failures) {
      process.stderr.write(`CI Gate FAILED: ${msg}\n`);
    }
    process.exitCode = 1;
    return;
  }

  process.stdout.write(`SDD CI Gate passed (${specs.length} spec(s) verified).\n`);
}

main();
