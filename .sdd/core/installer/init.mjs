import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

import {
  CURRENT_CONFIG_SCHEMA_VERSION,
  LEDGER_HEADERS,
  readJsonSafe,
  writeJsonSafe,
} from "../scripts/lib/sdd-utils.mjs";

const CORE_SOURCE_DIR = resolve(import.meta.dirname, "..");
const VALID_ADAPTERS = ["playwright-bdd", "vitest-cucumber", "pytest-bdd", "godog", "none"];

function parseArgs(argv) {
  const options = {
    dir: process.cwd(),
    adapter: null,
    projectName: null,
    mode: "advisory",
    protectedPaths: ["src/"],
    protectedExplicit: false,
    force: false,
    upgradeCore: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--dir" && argv[i + 1]) {
      options.dir = resolve(argv[i + 1]);
      i += 1;
    } else if (token === "--adapter" && argv[i + 1]) {
      options.adapter = argv[i + 1];
      i += 1;
    } else if (token === "--project-name" && argv[i + 1]) {
      options.projectName = argv[i + 1];
      i += 1;
    } else if (token === "--mode" && argv[i + 1]) {
      options.mode = argv[i + 1] === "strict" ? "strict" : "advisory";
      i += 1;
    } else if (token === "--protected" && argv[i + 1]) {
      options.protectedPaths = argv[i + 1]
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      options.protectedExplicit = true;
      i += 1;
    } else if (token === "--force") {
      options.force = true;
    } else if (token === "--upgrade-core") {
      options.upgradeCore = true;
    }
  }

  return options;
}

export function detectAdapter(repoDir) {
  if (existsSync(join(repoDir, "playwright.config.ts")) || existsSync(join(repoDir, "playwright.config.js"))) {
    return "playwright-bdd";
  }
  if (existsSync(join(repoDir, "vitest.config.ts")) || existsSync(join(repoDir, "vitest.config.js"))) {
    return "vitest-cucumber";
  }
  if (existsSync(join(repoDir, "pyproject.toml")) || existsSync(join(repoDir, "pytest.ini"))) {
    return "pytest-bdd";
  }
  if (existsSync(join(repoDir, "go.mod"))) {
    return "godog";
  }
  return "none";
}

function shouldCopyCoreFile(filePath) {
  if (basename(filePath) === ".DS_Store") {
    return false;
  }
  const rel = relative(CORE_SOURCE_DIR, filePath).replaceAll("\\", "/");
  if (!rel) {
    return true;
  }
  return rel !== "installer" && !rel.startsWith("installer/");
}

function installCoreEngine(repoDir, { refresh }) {
  const coreDir = join(repoDir, ".sdd", "core");
  if (resolve(coreDir) === resolve(CORE_SOURCE_DIR)) {
    return false;
  }

  const exists = existsSync(coreDir);
  if (exists && !refresh) {
    return false;
  }

  if (exists) {
    rmSync(coreDir, { recursive: true, force: true });
  }
  mkdirSync(coreDir, { recursive: true });
  cpSync(CORE_SOURCE_DIR, coreDir, {
    recursive: true,
    filter: shouldCopyCoreFile,
  });

  return true;
}

function registerPluginEntry(repoDir) {
  const pluginsJsonPath = join(repoDir, ".agent", "plugins.json");
  const existing = readJsonSafe(pluginsJsonPath, { entries: [] });
  const existingEntries = Array.isArray(existing.entries) ? existing.entries : [];

  const filteredEntries = existingEntries.filter(
    (entry) =>
      !(
        entry?.path === "~/.sdd-plugins" &&
        Array.isArray(entry.include_only) &&
        entry.include_only.includes("sdd-kit")
      ),
  );

  const alreadyRegistered = filteredEntries.some(
    (entry) =>
      entry?.path === ".sdd" &&
      Array.isArray(entry.include_only) &&
      entry.include_only.includes("core"),
  );

  const entries = alreadyRegistered
    ? filteredEntries
    : [...filteredEntries, { path: ".sdd", include_only: ["core"] }];

  if (!alreadyRegistered || filteredEntries.length !== existingEntries.length || !existsSync(pluginsJsonPath)) {
    writeJsonSafe(pluginsJsonPath, { ...existing, entries });
  }
}

function buildBddConfig(adapter) {
  if (adapter === "playwright-bdd") {
    return {
      adapter: "playwright-bdd",
      generatedDir: ".sdd/.cache/bdd",
      resultsFile: ".sdd/.cache/last-results.json",
      scopes: ["@web", "@customer", "@admin"],
    };
  }
  if (adapter === "godog") {
    return {
      adapter: "godog",
      resultsFile: ".sdd/.cache/last-results.json",
      scopes: ["@api", "@cli", "@unit"],
      runCommand: "go test -v ./.sdd/project/bdd",
    };
  }
  return {
    adapter,
    scopes: ["@web"],
  };
}

function resolveDefaultProtectedPaths(adapter, opts) {
  if (opts.protectedExplicit) {
    return opts.protectedPaths;
  }
  if (adapter === "godog") {
    return ["cmd/", "internal/", "pkg/"];
  }
  return opts.protectedPaths;
}

function buildConventions(adapter) {
  if (adapter === "godog") {
    return {
      architectureDocs: [],
      implementationSkills: [],
      errorCodePattern: "",
      verifyCommands: ["go vet ./...", "go test ./..."],
    };
  }
  return {
    architectureDocs: [],
    implementationSkills: [],
    errorCodePattern: "",
    verifyCommands: [],
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const repoDir = opts.dir;

  if (opts.upgradeCore) {
    installCoreEngine(repoDir, { refresh: true });
    registerPluginEntry(repoDir);
    process.stdout.write(`Upgraded sdd-kit core engine in ${join(repoDir, ".sdd", "core")}\n`);
    return;
  }

  const projectName = opts.projectName || basename(repoDir);
  const adapter = opts.adapter || detectAdapter(repoDir);

  if (!VALID_ADAPTERS.includes(adapter)) {
    throw new Error(`Unsupported adapter "${adapter}". Valid values: ${VALID_ADAPTERS.join(", ")}`);
  }

  installCoreEngine(repoDir, { refresh: opts.force });
  registerPluginEntry(repoDir);

  const sddDir = join(repoDir, ".sdd");
  const projectDir = join(sddDir, "project");
  mkdirSync(join(projectDir, "specs"), { recursive: true });

  const gitignorePath = join(sddDir, ".gitignore");
  if (!existsSync(gitignorePath) || opts.force) {
    writeFileSync(gitignorePath, ".cache/\n", "utf8");
  }

  const ledgerPath = join(projectDir, "ledger.csv");
  if (!existsSync(ledgerPath) || opts.force) {
    writeFileSync(ledgerPath, `${LEDGER_HEADERS.join(",")}\n`, "utf8");
  }

  const configPath = join(projectDir, "config.json");
  if (!existsSync(configPath) || opts.force) {
    const config = {
      schemaVersion: CURRENT_CONFIG_SCHEMA_VERSION,
      version: 1,
      enabled: true,
      projectName,
      specsDir: ".sdd/project/specs",
      ledgerFile: ".sdd/project/ledger.csv",
      guard: {
        mode: opts.mode,
        protectedPaths: resolveDefaultProtectedPaths(adapter, opts),
      },
      budget: {
        defaultUsd: 5.0,
        softWarnPct: 75,
        hardStopPct: 100,
      },
      bdd: buildBddConfig(adapter),
      conventions: buildConventions(adapter),
    };
    writeJsonSafe(configPath, config);
  }

  if (adapter !== "none") {
    const templateAdapterDir = join(CORE_SOURCE_DIR, "installer", "adapters", adapter);
    const targetBddDir = join(projectDir, "bdd");
    if (existsSync(templateAdapterDir) && (!existsSync(targetBddDir) || opts.force)) {
      cpSync(templateAdapterDir, targetBddDir, { recursive: true });
    }
  }

  process.stdout.write(`Initialized sdd-kit in ${sddDir} (adapter: ${adapter}, mode: ${opts.mode})\n`);
}

main();
