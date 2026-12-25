import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";

import { generateCiConfig, VALID_CI_PROVIDERS } from "../scripts/lib/ci-gen.mjs";
import {
  FOUNDATION_SLUGS,
  parseFoundationsFlag,
  scaffoldFoundationSpecs,
} from "../scripts/lib/foundations.mjs";
import {
  DEFAULT_GROUPING_CONFIG,
  normalizeGroupCode,
  parseGroupsFlag,
} from "../scripts/lib/grouping.mjs";
import { syncIdeTargets, VALID_IDE_TARGETS } from "../scripts/lib/ide-sync.mjs";
import { syncPluginsJson } from "../scripts/lib/plugins-cli.mjs";
import {
  detectLanguages,
  formatLanguagesLabel,
  mergeLanguagePresets,
  parseLanguages,
  VALID_LANGUAGES,
} from "../scripts/lib/presets.mjs";
import { VALID_PROFILES } from "../scripts/lib/profiles.mjs";
import {
  buildContextMap,
  CURRENT_CONFIG_SCHEMA_VERSION,
  deriveIdPrefix,
  LEDGER_HEADERS,
  readJsonSafe,
  renderContextMapMarkdown,
  writeJsonSafe,
} from "../scripts/lib/sdd-utils.mjs";

const CORE_SOURCE_DIR = resolve(import.meta.dirname, "..");
const VALID_ADAPTERS = [
  "playwright-bdd",
  "vitest-cucumber",
  "pytest-bdd",
  "godog",
  "cucumber-jvm",
  "cucumber-rs",
  "reqnroll",
  "behat",
  "junit",
  "ctrf",
  "multi",
  "none",
];

function listAvailableCorePlugins() {
  const pluginsDir = join(CORE_SOURCE_DIR, "plugins");
  if (!existsSync(pluginsDir)) {
    return [];
  }
  return readdirSync(pluginsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(pluginsDir, d.name, "plugin.json")))
    .map((d) => d.name)
    .sort();
}

function parsePluginsFlag(raw) {
  if (!raw || typeof raw !== "string") {
    return [];
  }
  const requested = Array.from(
    new Set(
      raw
        .split(",")
        .map((p) => p.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  if (requested.length === 0) {
    return [];
  }
  const available = listAvailableCorePlugins();
  const invalid = requested.filter((name) => !available.includes(name));
  if (invalid.length > 0) {
    throw new Error(
      `Unsupported core plugin(s): ${invalid.join(", ")}. Available: ${available.join(", ") || "(none)"}`,
    );
  }
  return requested;
}

function printHelp() {
  process.stdout.write(`Usage: node .sdd/core/installer/init.mjs [options]

Options:
  --dir <path>            Target repository directory (default: CWD)
  --lang <list>           Comma-separated languages (${VALID_LANGUAGES.join(", ")})
  --adapter <name>        BDD adapter (${VALID_ADAPTERS.join(" | ")})
  --mode <advisory|strict>
                          Guard mode for protected paths (default: advisory)
  --protected <paths>     Comma-separated protected path prefixes
  --project-name <name>   Override projectName in .sdd/project/config.json
  --prefix <PREFIX>       Project ID prefix for Specs (e.g., GK, CC, APP)
  --groups <list>         Optional spec-ID groups (e.g., admin,customer,web or merchant:MRC,driver:DRV,web:WEB)
  --foundation-code <ID>  Code for foundation specs when grouping is active (default: FND)
  --plugins <list>        Comma-separated core plugins to enable (e.g., sdd-security,sdd-docs)
  --profile <name>        Rigor profile (${VALID_PROFILES.join(" | ")}) (default: standard)
  --ide <list>            Comma-separated IDE targets (${VALID_IDE_TARGETS.join(", ")})
  --ci <provider>         Generate CI config (${VALID_CI_PROVIDERS.join(" | ")})
  --allow-custom-lang     Allow custom language identifiers not in built-in presets
  --foundations <list>    Comma-separated foundation specs (${FOUNDATION_SLUGS.join(", ")}, all)
  --no-foundations        Skip default foundation specs and disable foundation discovery
  --discover              Run \`sdd discover --scan\` immediately after setup
  --no-pkg-script         Do not add "sdd" script to target package.json
  -i, --interactive       3-question guided setup using detected defaults
  --force                 Overwrite existing starter files in .sdd/project/
  --upgrade-core          Refresh .sdd/core/ and .agent/plugins.json only
  -h, --help              Show this help message

Examples:
  npx github:suhantudor/ssd-starter init
  npx github:suhantudor/ssd-starter init --prefix APP --discover
  node .sdd/core/installer/init.mjs --lang ts,go --mode strict
  node .sdd/core/installer/init.mjs --interactive
`);
}

function parseArgs(argv) {
  const options = {
    dir: process.cwd(),
    langRaw: null,
    adapter: null,
    projectName: null,
    prefix: null,
    groupsRaw: null,
    foundationCodeRaw: null,
    pluginsRaw: null,
    profile: "standard",
    ideRaw: null,
    ciProvider: null,
    allowCustomLang: false,
    foundationsRaw: null,
    noFoundations: false,
    discover: false,
    noPkgScript: false,
    mode: "advisory",
    protectedPaths: ["src/"],
    protectedExplicit: false,
    interactive: false,
    help: false,
    force: false,
    upgradeCore: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--dir" && argv[i + 1]) {
      options.dir = resolve(argv[i + 1]);
      i += 1;
    } else if ((token === "--lang" || token === "--languages") && argv[i + 1]) {
      options.langRaw = argv[i + 1];
      i += 1;
    } else if (token === "--adapter" && argv[i + 1]) {
      options.adapter = argv[i + 1];
      i += 1;
    } else if (token === "--project-name" && argv[i + 1]) {
      options.projectName = argv[i + 1];
      i += 1;
    } else if (token === "--prefix" && argv[i + 1]) {
      options.prefix = argv[i + 1].trim().toUpperCase();
      i += 1;
    } else if (token === "--groups" && argv[i + 1]) {
      options.groupsRaw = argv[i + 1];
      i += 1;
    } else if (token === "--foundation-code" && argv[i + 1]) {
      options.foundationCodeRaw = argv[i + 1];
      i += 1;
    } else if (token === "--plugins" && argv[i + 1]) {
      options.pluginsRaw = argv[i + 1];
      i += 1;
    } else if (token === "--profile" && argv[i + 1]) {
      options.profile = argv[i + 1].trim().toLowerCase();
      i += 1;
    } else if (token === "--ide" && argv[i + 1]) {
      options.ideRaw = argv[i + 1];
      i += 1;
    } else if (token === "--ci" && argv[i + 1]) {
      options.ciProvider = argv[i + 1].trim().toLowerCase();
      i += 1;
    } else if (token === "--allow-custom-lang") {
      options.allowCustomLang = true;
    } else if (token === "--foundations" && argv[i + 1]) {
      options.foundationsRaw = argv[i + 1];
      i += 1;
    } else if (token === "--no-foundations") {
      options.noFoundations = true;
    } else if (token === "--discover") {
      options.discover = true;
    } else if (token === "--no-pkg-script") {
      options.noPkgScript = true;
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
    } else if (token === "-i" || token === "--interactive") {
      options.interactive = true;
    } else if (token === "-h" || token === "--help") {
      options.help = true;
    } else if (token === "--force") {
      options.force = true;
    } else if (token === "--upgrade-core") {
      options.upgradeCore = true;
    }
  }

  return options;
}

export function detectAdapter(repoDir, languages = []) {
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
  if (Array.isArray(languages) && languages.length > 0) {
    return mergeLanguagePresets(languages).defaultAdapter;
  }
  return "none";
}

async function promptInteractive(defaults) {
  if (!process.stdin.readable) {
    return defaults;
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const defaultLangStr = defaults.languages.join(",") || "none";
    const langAnswer = (
      await rl.question(`Languages (${VALID_LANGUAGES.join(",")}) [${defaultLangStr}]: `)
    ).trim();
    const languages =
      langAnswer === ""
        ? defaults.languages
        : langAnswer.toLowerCase() === "none"
          ? []
          : parseLanguages(langAnswer);

    const suggestedAdapter = defaults.adapterExplicit
      ? defaults.adapter
      : detectAdapter(defaults.repoDir, languages);
    const adapterAnswer = (
      await rl.question(`BDD adapter (${VALID_ADAPTERS.join("|")}) [${suggestedAdapter}]: `)
    ).trim();
    const adapter = adapterAnswer || suggestedAdapter;

    const modeAnswer = (
      await rl.question(`Guard mode (advisory|strict) [${defaults.mode}]: `)
    ).trim();
    const mode = modeAnswer === "strict" ? "strict" : modeAnswer === "advisory" ? "advisory" : defaults.mode;

    return { ...defaults, languages, adapter, mode };
  } finally {
    rl.close();
  }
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
  syncPluginsJson(repoDir);
}

function uniqueItems(items) {
  return Array.from(new Set(items));
}

function buildBddConfig(adapter, languages) {
  const merged = mergeLanguagePresets(languages);
  const polyglot = languages.length > 1;

  if (adapter === "playwright-bdd") {
    const baseScopes = ["@web", "@customer", "@admin"];
    return {
      adapter: "playwright-bdd",
      generatedDir: ".sdd/.cache/bdd",
      resultsFile: ".sdd/.cache/last-results.json",
      scopes: polyglot ? uniqueItems([...baseScopes, ...merged.scopes]) : baseScopes,
    };
  }
  if (adapter === "godog") {
    const baseScopes = ["@api", "@cli", "@unit"];
    return {
      adapter: "godog",
      resultsFile: ".sdd/.cache/last-results.json",
      scopes: polyglot ? uniqueItems([...baseScopes, ...merged.scopes]) : baseScopes,
      runCommand: "go test -v ./.sdd/project/bdd",
    };
  }
  return {
    adapter,
    scopes: languages.length > 0 ? merged.scopes : ["@web"],
  };
}

function resolveDefaultProtectedPaths(adapter, languages, opts) {
  if (opts.protectedExplicit) {
    return opts.protectedPaths;
  }
  if (languages.length > 0) {
    return mergeLanguagePresets(languages).protectedPaths;
  }
  if (adapter === "godog") {
    return ["cmd/", "internal/", "pkg/"];
  }
  return opts.protectedPaths;
}

function buildConventions(adapter, languages, repoDir) {
  const merged = mergeLanguagePresets(languages, {}, repoDir);
  const verifyCommands = [...merged.verifyCommands];
  if (adapter === "godog") {
    for (const cmd of ["go vet ./...", "go test ./..."]) {
      if (!verifyCommands.includes(cmd)) {
        verifyCommands.push(cmd);
      }
    }
  }
  return { verifyCommands };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const repoDir = opts.dir;

  if (opts.upgradeCore) {
    installCoreEngine(repoDir, { refresh: true });
    registerPluginEntry(repoDir);

  if (opts.ideRaw) {
    syncIdeTargets(repoDir, activeConfig, opts.ideRaw);
  }

  if (opts.ciProvider) {
    generateCiConfig(repoDir, activeConfig, { provider: opts.ciProvider, force: opts.force });
  }
    process.stdout.write(`Upgraded sdd-kit core engine in ${join(repoDir, ".sdd", "core")}\n`);
    return;
  }

  const projectName = opts.projectName || basename(repoDir);
  let languages =
    opts.langRaw !== null
      ? parseLanguages(opts.langRaw, { allowCustom: opts.allowCustomLang })
      : detectLanguages(repoDir);
  let adapter = opts.adapter || detectAdapter(repoDir, languages);
  let mode = opts.mode;

  if (!VALID_PROFILES.includes(opts.profile)) {
    throw new Error(`Unsupported profile "${opts.profile}". Valid values: ${VALID_PROFILES.join(", ")}`);
  }

  if (opts.interactive) {
    const answered = await promptInteractive({
      repoDir,
      languages,
      adapter,
      adapterExplicit: Boolean(opts.adapter),
      mode,
    });
    languages = answered.languages;
    adapter = answered.adapter;
    mode = answered.mode;
  }

  if (!VALID_ADAPTERS.includes(adapter)) {
    throw new Error(`Unsupported adapter "${adapter}". Valid values: ${VALID_ADAPTERS.join(", ")}`);
  }

  const coreEnabled = parsePluginsFlag(opts.pluginsRaw);
  const parsedGroups = opts.groupsRaw ? parseGroupsFlag(opts.groupsRaw) : null;
  const foundationCode =
    opts.foundationCodeRaw !== null
      ? opts.foundationCodeRaw === "" || opts.foundationCodeRaw.toLowerCase() === "none"
        ? ""
        : normalizeGroupCode(opts.foundationCodeRaw)
      : DEFAULT_GROUPING_CONFIG.foundationCode;
  if (parsedGroups && foundationCode && Object.values(parsedGroups).includes(foundationCode)) {
    throw new Error(`Foundation code "${foundationCode}" collides with a group code in --groups.`);
  }
  const parsedFoundations = opts.noFoundations ? false : parseFoundationsFlag(opts.foundationsRaw);
  const foundationsConfig = opts.noFoundations
    ? false
    : Array.isArray(parsedFoundations)
      ? parsedFoundations
      : "auto";

  installCoreEngine(repoDir, { refresh: opts.force });

  const sddDir = join(repoDir, ".sdd");
  const projectDir = join(sddDir, "project");
  mkdirSync(join(projectDir, "specs"), { recursive: true });
  mkdirSync(join(projectDir, "plugins"), { recursive: true });
  const pluginsGitkeep = join(projectDir, "plugins", ".gitkeep");
  if (!existsSync(pluginsGitkeep)) {
    writeFileSync(pluginsGitkeep, "", "utf8");
  }

  const idPrefix = opts.prefix || deriveIdPrefix(projectName);

  const gitignorePath = join(sddDir, ".gitignore");
  if (!existsSync(gitignorePath) || opts.force) {
    writeFileSync(gitignorePath, ".cache/\n", "utf8");
  }

  const ledgerPath = join(projectDir, "ledger.csv");
  if (!existsSync(ledgerPath) || opts.force) {
    writeFileSync(ledgerPath, `${LEDGER_HEADERS.join(",")}\n`, "utf8");
  }

  const constitutionPath = join(projectDir, "constitution.md");
  const constitutionTemplatePath = join(CORE_SOURCE_DIR, "templates", "constitution.md");
  if ((!existsSync(constitutionPath) || opts.force) && existsSync(constitutionTemplatePath)) {
    const constitutionText = readFileSync(constitutionTemplatePath, "utf8")
      .replaceAll("<Project Name>", projectName)
      .replaceAll("<Languages>", languages.length > 0 ? formatLanguagesLabel(languages) : "Not specified");
    writeFileSync(constitutionPath, constitutionText, "utf8");
  }

  const protectedPaths = resolveDefaultProtectedPaths(adapter, languages, opts);
  const conventions = buildConventions(adapter, languages, repoDir);

  const configPath = join(projectDir, "config.json");
  let activeConfig = readJsonSafe(configPath, null);
  if (!existsSync(configPath) || opts.force) {
    const config = {
      schemaVersion: CURRENT_CONFIG_SCHEMA_VERSION,
      enabled: true,
      projectName,
      idPrefix,
      profile: opts.profile,
      languages,
      specsDir: ".sdd/project/specs",
      archiveDir: ".sdd/project/archive",
      budgetFile: ".sdd/project/budget.json",
      ledgerFile: ".sdd/project/ledger.csv",
      focus: {
        requireConfirmation: true,
      },
      lifecycle: {
        allowConcurrentSpecs: false,
      },
      plugins: {
        coreEnabled,
        projectDisabled: [],
      },
      ...(parsedGroups
        ? {
            grouping: {
              ...DEFAULT_GROUPING_CONFIG,
              defaultGroup: Object.hasOwn(parsedGroups, "web")
                ? "web"
                : Object.keys(parsedGroups)[Object.keys(parsedGroups).length - 1],
              foundationCode,
            },
            groups: parsedGroups,
          }
        : opts.foundationCodeRaw !== null
          ? {
              grouping: {
                ...DEFAULT_GROUPING_CONFIG,
                foundationCode,
              },
            }
          : {}),
      discovery: {
        foundations: foundationsConfig,
        customFoundations: [],
      },
      guard: {
        mode: opts.profile === "strict" ? "strict" : mode,
        protectedPaths,
        strictPaths: [],
        guardShellCommands: opts.profile === "strict",
      },
      routing: {
        SPEC: "pro",
        SCENARIOS: "pro",
        TESTS: "fast",
        BUILD: "fast",
        VERIFY: "fast",
        REVIEW: "pro",
      },
      bdd: buildBddConfig(adapter, languages),
      conventions,
    };
    writeJsonSafe(configPath, config);
    activeConfig = config;
  }

  const budgetPath = join(projectDir, "budget.json");
  if (!existsSync(budgetPath) || opts.force) {
    writeJsonSafe(budgetPath, {
      schemaVersion: 2,
      currency: "USD",
      note: "Single source of truth for SDD budgets. Edit global, adhoc, defaults, or specs here — all SDD hooks and CLI commands read this file.",
      defaults: {
        budgetUsd: 20.0,
        taskSoftWarnUsd: 5.0,
        softWarnPct: 75,
        hardStopPct: 100,
        hardCapBypass: false,
      },
      global: {
        maxTotalUsd: 500.0,
        softWarnPct: 75,
        hardStopPct: 100,
        enforce: false,
      },
      adhoc: {
        trackSpend: true,
        warnAtUsd: 10.0,
        enforce: false,
      },
      specs: {},
    });
  }

  let foundationSummary = "disabled";
  if (!opts.noFoundations) {
    const foundationResult = scaffoldFoundationSpecs(repoDir, activeConfig, {
      force: opts.force,
      foundations: Array.isArray(parsedFoundations) ? parsedFoundations : undefined,
      coreDir: CORE_SOURCE_DIR,
    });
    const contextMap = buildContextMap(repoDir, activeConfig);
    writeFileSync(join(projectDir, "context-map.md"), renderContextMapMarkdown(contextMap), "utf8");
    foundationSummary =
      foundationResult.createdSpecs.length > 0
        ? `${foundationResult.createdSpecs.join(", ")}`
        : `${foundationResult.skippedSpecs.length} existing (preserved)`;
  }

  if (!opts.noPkgScript) {
    const pkgPath = join(repoDir, "package.json");
    if (existsSync(pkgPath)) {
      const pkg = readJsonSafe(pkgPath, null);
      if (pkg && typeof pkg === "object") {
        if (!pkg.scripts || typeof pkg.scripts !== "object") {
          pkg.scripts = {};
        }
        if (!pkg.scripts.sdd) {
          pkg.scripts.sdd = "node .sdd/core/scripts/sdd.mjs";
          writeJsonSafe(pkgPath, pkg);
        }
      }
    }
  }

  registerPluginEntry(repoDir);

  if (opts.ideRaw) {
    syncIdeTargets(repoDir, activeConfig, opts.ideRaw);
  }

  if (opts.ciProvider) {
    generateCiConfig(repoDir, activeConfig, { provider: opts.ciProvider, force: opts.force });
  }

  if (adapter !== "none") {
    const templateAdapterDir = join(CORE_SOURCE_DIR, "installer", "adapters", adapter);
    const targetBddDir = join(projectDir, "bdd");
    if (existsSync(templateAdapterDir) && (!existsSync(targetBddDir) || opts.force)) {
      cpSync(templateAdapterDir, targetBddDir, { recursive: true });
    }
  }

  const nextSteps = [...mergeLanguagePresets(languages).nextSteps];
  if (adapter === "playwright-bdd" && nextSteps.length === 0) {
    nextSteps.push("Wire createSddBddProjects() from ./.sdd/project/bdd/playwright into playwright.config.ts");
  }

  const lines = [
    `Initialized sdd-kit in ${sddDir}`,
    `  Prefix:      ${idPrefix} | Languages: ${languages.join(", ") || "unspecified"} | Adapter: ${adapter} | Mode: ${mode}`,
    `  Foundations: ${foundationSummary}`,
    `  Protected:   ${protectedPaths.join(", ")}`,
    `  Verify:      ${conventions.verifyCommands.length > 0 ? conventions.verifyCommands.join(" ; ") : "(none configured)"}`,
    `  Next:        node .sdd/core/scripts/sdd.mjs discover --scan`,
    `  Next:        node .sdd/core/scripts/sdd.mjs explain`,
    `  Next:        node .sdd/core/scripts/sdd.mjs budget`,
  ];
  for (const step of nextSteps) {
    lines.push(`  Next:      ${step}`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);

  if (opts.discover) {
    const { spawnSync } = await import("node:child_process");
    spawnSync(process.execPath, [join(repoDir, ".sdd", "core", "scripts", "sdd.mjs"), "discover", "--scan", "--dir", repoDir], {
      stdio: "inherit",
    });
  }
}

await main();
