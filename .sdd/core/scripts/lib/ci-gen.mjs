import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { detectToolchain } from "./presets.mjs";

export const VALID_CI_PROVIDERS = ["github", "gitlab", "circleci", "bitbucket", "azure"];

function buildSetupCommands(workspaceDir, config) {
  const langs = Array.isArray(config?.languages) ? config.languages.map((l) => String(l).toLowerCase()) : [];
  const toolchain = detectToolchain(workspaceDir);
  const setup = [];

  if (langs.includes("ts") || langs.includes("js") || (!langs.length && toolchain.pkgManager)) {
    if (toolchain.pkgManager === "pnpm") setup.push("pnpm install --frozen-lockfile");
    else if (toolchain.pkgManager === "yarn") setup.push("yarn install --frozen-lockfile");
    else if (toolchain.pkgManager === "bun") setup.push("bun install --frozen-lockfile");
    else if (existsSync(join(workspaceDir, "package.json"))) setup.push("npm ci");
  }
  if (langs.includes("go")) setup.push("go mod download");
  if (langs.includes("python")) {
    if (toolchain.pythonRunner?.startsWith("uv ")) setup.push("uv sync");
    else if (toolchain.pythonRunner?.startsWith("poetry ")) setup.push("poetry install");
    else if (existsSync(join(workspaceDir, "requirements.txt"))) setup.push("pip install -r requirements.txt");
  }
  if (langs.includes("rust")) setup.push("cargo fetch");

  return setup;
}

function buildVerifySteps(config) {
  const cmds = [];
  if (Array.isArray(config?.conventions?.verifyCommands)) {
    cmds.push(...config.conventions.verifyCommands);
  }
  if (typeof config?.bdd?.runCommand === "string" && config.bdd.runCommand.trim()) {
    cmds.push(config.bdd.runCommand.trim());
  }
  cmds.push("node .sdd/core/scripts/ci-check.mjs");
  return cmds;
}

function renderCiTemplate(provider, setupCmds, verifyCmds) {
  const allSteps = [...setupCmds, ...verifyCmds];

  if (provider === "github") {
    const stepYaml = allSteps
      .map((cmd) => `      - name: ${cmd.replaceAll('"', '\\"')}\n        run: ${cmd}`)
      .join("\n\n");
    return `name: SDD Kit Verification

on:
  pull_request:
  push:
    branches: [main]

jobs:
  sdd-gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22

${stepYaml}

      - name: Append SDD Summary
        if: always()
        run: node .sdd/core/scripts/sdd.mjs budget >> "$GITHUB_STEP_SUMMARY" || true
`;
  }

  if (provider === "gitlab") {
    const scriptLines = allSteps.map((c) => `    - ${c}`).join("\n");
    return `sdd_gate:
  image: node:22
  stage: test
  script:
${scriptLines}
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == "main"
`;
  }

  if (provider === "circleci") {
    const runSteps = allSteps.map((c) => `      - run: ${c}`).join("\n");
    return `version: 2.1

jobs:
  sdd-gate:
    docker:
      - image: cimg/node:22.0
    steps:
      - checkout
${runSteps}

workflows:
  verify:
    jobs:
      - sdd-gate
`;
  }

  if (provider === "bitbucket") {
    const scriptLines = allSteps.map((c) => `          - ${c}`).join("\n");
    return `image: node:22

pipelines:
  default:
    - step:
        name: SDD Kit Verification
        script:
${scriptLines}
`;
  }

  if (provider === "azure") {
    const scriptLines = allSteps.map((c) => `      ${c}`).join("\n");
    return `trigger:
  - main

pool:
  vmImage: ubuntu-latest

steps:
  - task: NodeTool@0
    inputs:
      versionSpec: '22.x'
    displayName: 'Install Node.js'

  - script: |
${scriptLines}
    displayName: 'Run SDD Kit Verification'
`;
  }

  throw new Error(`Unsupported CI provider "${provider}". Valid values: ${VALID_CI_PROVIDERS.join(", ")}`);
}

function defaultCiPath(provider) {
  switch (provider) {
    case "github":
      return ".github/workflows/sdd-check.yml";
    case "gitlab":
      return ".gitlab-ci.yml";
    case "circleci":
      return ".circleci/config.yml";
    case "bitbucket":
      return "bitbucket-pipelines.yml";
    case "azure":
      return "azure-pipelines.yml";
    default:
      throw new Error(`Unsupported CI provider: ${provider}`);
  }
}

export function installGitPrePushHook(workspaceDir) {
  const hooksDir = join(workspaceDir, ".git", "hooks");
  if (!existsSync(join(workspaceDir, ".git"))) {
    return { installed: false, reason: "No .git directory found." };
  }
  mkdirSync(hooksDir, { recursive: true });
  const hookPath = join(hooksDir, "pre-push");
  const marker = "# sdd-kit pre-push gate";
  const snippet = `\n${marker}\nnode .sdd/core/scripts/ci-check.mjs --allow-active\n`;

  if (existsSync(hookPath)) {
    const existing = readFileSync(hookPath, "utf8");
    if (existing.includes(marker)) {
      return { installed: true, file: ".git/hooks/pre-push", action: "already_present" };
    }
    writeFileSync(hookPath, `${existing.trimEnd()}\n${snippet}`, "utf8");
  } else {
    writeFileSync(hookPath, `#!/bin/sh\nset -e\n${snippet}`, "utf8");
  }
  try {
    chmodSync(hookPath, 0o755);
  } catch {
    // Ignore on filesystems that don't support chmod
  }
  return { installed: true, file: ".git/hooks/pre-push", action: "installed" };
}

export function generateCiConfig(workspaceDir, config, options = {}) {
  const provider = String(options.provider || "github").trim().toLowerCase();
  if (!VALID_CI_PROVIDERS.includes(provider)) {
    throw new Error(`Unsupported CI provider "${provider}". Valid values: ${VALID_CI_PROVIDERS.join(", ")}`);
  }

  const outRel = typeof options.out === "string" && options.out.trim() ? options.out.trim() : defaultCiPath(provider);
  const outPath = resolve(workspaceDir, outRel);
  if (existsSync(outPath) && !options.force) {
    throw new Error(`CI config already exists: ${outPath}. Pass --force to overwrite.`);
  }

  const setupCmds = buildSetupCommands(workspaceDir, config);
  const verifyCmds = buildVerifySteps(config);
  const content = renderCiTemplate(provider, setupCmds, verifyCmds);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, content, "utf8");

  const gitHookResult = options.gitHooks ? installGitPrePushHook(workspaceDir) : null;
  return {
    provider,
    file: relative(workspaceDir, outPath).replaceAll("\\", "/"),
    setupCommands: setupCmds,
    verifyCommands: verifyCmds,
    gitHook: gitHookResult,
  };
}
