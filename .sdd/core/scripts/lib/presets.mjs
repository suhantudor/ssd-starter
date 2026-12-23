import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const LANGUAGE_PRESETS = {
  ts: {
    label: "TypeScript",
    aliases: ["typescript"],
    markers: ["tsconfig.json"],
    extensions: [".ts", ".tsx", ".mts", ".cts"],
    protectedPaths: ["src/"],
    scopes: ["@web", "@api"],
    defaultAdapter: "vitest-cucumber",
    verifyCommands: ["npx tsc --noEmit"],
    nextSteps: [],
  },
  js: {
    label: "JavaScript",
    aliases: ["javascript", "node"],
    markers: ["package.json"],
    extensions: [".js", ".jsx", ".mjs", ".cjs"],
    protectedPaths: ["src/"],
    scopes: ["@web", "@api"],
    defaultAdapter: "none",
    verifyCommands: [],
    nextSteps: [],
  },
  go: {
    label: "Go",
    aliases: ["golang"],
    markers: ["go.mod"],
    extensions: [".go"],
    protectedPaths: ["cmd/", "internal/", "pkg/"],
    scopes: ["@api", "@cli", "@unit"],
    defaultAdapter: "godog",
    verifyCommands: ["go vet ./...", "go test ./..."],
    nextSteps: [
      "go get github.com/cucumber/godog@latest",
      "SDD_BASE_URL=http://localhost:8080 go test -v ./.sdd/project/bdd",
    ],
  },
  python: {
    label: "Python",
    aliases: ["py"],
    markers: ["pyproject.toml", "pytest.ini", "requirements.txt"],
    extensions: [".py"],
    protectedPaths: ["src/", "app/"],
    scopes: ["@api", "@cli"],
    defaultAdapter: "pytest-bdd",
    verifyCommands: ["pytest"],
    nextSteps: ["pip install pytest pytest-bdd", "pytest .sdd/project/bdd"],
  },
  rust: {
    label: "Rust",
    aliases: ["rs"],
    markers: ["Cargo.toml"],
    extensions: [".rs"],
    protectedPaths: ["src/"],
    scopes: ["@cli", "@api"],
    defaultAdapter: "none",
    verifyCommands: ["cargo test"],
    nextSteps: [],
  },
  java: {
    label: "Java",
    aliases: ["java"],
    markers: ["pom.xml", "build.gradle", "build.gradle.kts"],
    extensions: [".java"],
    protectedPaths: ["src/"],
    scopes: ["@api", "@unit"],
    defaultAdapter: "none",
    verifyCommands: [],
    nextSteps: [],
  },
  kotlin: {
    label: "Kotlin",
    aliases: ["kt"],
    markers: ["build.gradle.kts", "settings.gradle.kts"],
    extensions: [".kt", ".kts"],
    protectedPaths: ["src/"],
    scopes: ["@api", "@mobile", "@unit"],
    defaultAdapter: "none",
    verifyCommands: ["./gradlew test"],
    nextSteps: [],
  },
  csharp: {
    label: "C#",
    aliases: ["cs", "dotnet", "c#"],
    markers: [],
    extensions: [".cs"],
    protectedPaths: ["src/"],
    scopes: ["@api", "@unit"],
    defaultAdapter: "none",
    verifyCommands: ["dotnet test"],
    nextSteps: [],
  },
  ruby: {
    label: "Ruby",
    aliases: ["rb"],
    markers: ["Gemfile"],
    extensions: [".rb"],
    protectedPaths: ["app/", "lib/"],
    scopes: ["@web", "@api"],
    defaultAdapter: "none",
    verifyCommands: ["bundle exec rspec"],
    nextSteps: [],
  },
  php: {
    label: "PHP",
    aliases: ["laravel"],
    markers: ["composer.json"],
    extensions: [".php"],
    protectedPaths: ["app/", "src/"],
    scopes: ["@web", "@api"],
    defaultAdapter: "none",
    verifyCommands: ["vendor/bin/phpunit"],
    nextSteps: [],
  },
  swift: {
    label: "Swift",
    aliases: ["ios"],
    markers: ["Package.swift"],
    extensions: [".swift"],
    protectedPaths: ["Sources/"],
    scopes: ["@mobile", "@cli", "@unit"],
    defaultAdapter: "none",
    verifyCommands: ["swift test"],
    nextSteps: [],
  },
  dart: {
    label: "Dart / Flutter",
    aliases: ["flutter"],
    markers: ["pubspec.yaml"],
    extensions: [".dart"],
    protectedPaths: ["lib/"],
    scopes: ["@mobile", "@web", "@unit"],
    defaultAdapter: "none",
    verifyCommands: ["flutter test"],
    nextSteps: [],
  },
  elixir: {
    label: "Elixir",
    aliases: ["ex", "phoenix"],
    markers: ["mix.exs"],
    extensions: [".ex", ".exs"],
    protectedPaths: ["lib/"],
    scopes: ["@api", "@web", "@unit"],
    defaultAdapter: "none",
    verifyCommands: ["mix test"],
    nextSteps: [],
  },
  cpp: {
    label: "C / C++",
    aliases: ["c", "c++", "cxx"],
    markers: ["CMakeLists.txt"],
    extensions: [".c", ".cc", ".cpp", ".cxx", ".h", ".hpp"],
    protectedPaths: ["src/", "include/"],
    scopes: ["@cli", "@unit"],
    defaultAdapter: "none",
    verifyCommands: [],
    nextSteps: [],
  },
  terraform: {
    label: "Terraform",
    aliases: ["tf", "hcl", "iac"],
    markers: [],
    extensions: [".tf", ".tfvars"],
    protectedPaths: ["modules/", "infra/", "terraform/"],
    scopes: ["@infra"],
    defaultAdapter: "none",
    verifyCommands: ["terraform validate"],
    nextSteps: [],
  },
  sql: {
    label: "SQL / dbt",
    aliases: ["dbt"],
    markers: ["dbt_project.yml"],
    extensions: [".sql"],
    protectedPaths: ["migrations/", "models/", "sql/"],
    scopes: ["@data"],
    defaultAdapter: "none",
    verifyCommands: [],
    nextSteps: [],
  },
};

export const VALID_LANGUAGES = Object.keys(LANGUAGE_PRESETS);

const ALIAS_MAP = (() => {
  const map = new Map();
  for (const [key, preset] of Object.entries(LANGUAGE_PRESETS)) {
    map.set(key.toLowerCase(), key);
    for (const alias of preset.aliases || []) {
      map.set(alias.toLowerCase(), key);
    }
  }
  return map;
})();

const MONOREPO_CONTAINER_DIRS = ["apps", "packages", "services"];
const MONOREPO_DIRECT_DIRS = ["backend", "frontend", "api", "web", "mobile", "server", "client"];

export function normalizeLanguage(raw, customLanguages = {}) {
  if (typeof raw !== "string") {
    return null;
  }
  const key = raw.trim().toLowerCase();
  if (!key) {
    return null;
  }
  if (ALIAS_MAP.has(key)) {
    return ALIAS_MAP.get(key);
  }
  if (customLanguages && typeof customLanguages === "object") {
    for (const [customKey, preset] of Object.entries(customLanguages)) {
      if (customKey.toLowerCase() === key) {
        return customKey.toLowerCase();
      }
      if (Array.isArray(preset?.aliases) && preset.aliases.some((a) => String(a).toLowerCase() === key)) {
        return customKey.toLowerCase();
      }
    }
  }
  return null;
}

export function parseLanguages(raw, options = {}) {
  const customLanguages = options?.customLanguages && typeof options.customLanguages === "object" ? options.customLanguages : {};
  const allowCustom = Boolean(options?.allowCustom);
  const tokens = Array.isArray(raw)
    ? raw.flatMap((item) => String(item).split(","))
    : String(raw || "").split(",");
  const cleaned = tokens.map((t) => t.trim()).filter(Boolean);
  if (cleaned.length === 0) {
    return [];
  }

  const normalized = [];
  const invalid = [];
  const seen = new Set();

  for (const token of cleaned) {
    const canonical = normalizeLanguage(token, customLanguages);
    if (!canonical) {
      if (allowCustom) {
        const customKey = token.toLowerCase();
        if (!seen.has(customKey)) {
          seen.add(customKey);
          normalized.push(customKey);
        }
        continue;
      }
      invalid.push(token);
      continue;
    }
    if (!seen.has(canonical)) {
      seen.add(canonical);
      normalized.push(canonical);
    }
  }

  if (invalid.length > 0) {
    throw new Error(
      `Unsupported language(s): ${invalid.join(", ")}. Valid values: ${VALID_LANGUAGES.join(", ")}`,
    );
  }

  return normalized;
}

function hasAnyMarker(dir, markers) {
  return markers.some((marker) => existsSync(join(dir, marker)));
}

function hasFileWithExtension(dir, exts) {
  try {
    const entries = readdirSync(dir, { withFileTypes: true });
    return entries.some((entry) => {
      if (!entry.isFile()) {
        return false;
      }
      const lower = entry.name.toLowerCase();
      return exts.some((ext) => lower.endsWith(ext));
    });
  } catch {
    return false;
  }
}

function hasDotnetRootFile(dir) {
  return hasFileWithExtension(dir, [".csproj", ".sln"]);
}

function listCandidateDirs(repoDir) {
  const dirs = [repoDir];
  for (const name of MONOREPO_DIRECT_DIRS) {
    const full = join(repoDir, name);
    if (existsSync(full)) {
      dirs.push(full);
    }
  }
  for (const container of MONOREPO_CONTAINER_DIRS) {
    const containerPath = join(repoDir, container);
    if (!existsSync(containerPath)) {
      continue;
    }
    try {
      for (const entry of readdirSync(containerPath, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules") {
          dirs.push(join(containerPath, entry.name));
        }
      }
    } catch {
      // Ignore unreadable directories
    }
  }
  return dirs;
}

export function detectToolchain(repoDir) {
  const pkgManager = existsSync(join(repoDir, "pnpm-lock.yaml"))
    ? "pnpm"
    : existsSync(join(repoDir, "yarn.lock"))
      ? "yarn"
      : existsSync(join(repoDir, "bun.lock")) || existsSync(join(repoDir, "bun.lockb"))
        ? "bun"
        : existsSync(join(repoDir, "package.json"))
          ? "npm"
          : null;

  const pythonRunner = existsSync(join(repoDir, "uv.lock"))
    ? "uv run pytest"
    : existsSync(join(repoDir, "poetry.lock"))
      ? "poetry run pytest"
      : existsSync(join(repoDir, "pyproject.toml")) || existsSync(join(repoDir, "pytest.ini")) || existsSync(join(repoDir, "requirements.txt"))
        ? "pytest"
        : null;

  const javaBuild = existsSync(join(repoDir, "pom.xml"))
    ? "maven"
    : existsSync(join(repoDir, "build.gradle")) || existsSync(join(repoDir, "build.gradle.kts"))
      ? "gradle"
      : null;

  const hasGradleWrapper = existsSync(join(repoDir, "gradlew"));

  return {
    pkgManager,
    pythonRunner,
    javaBuild,
    hasGradleWrapper,
    hasDocker: existsSync(join(repoDir, "Dockerfile")),
  };
}

export function detectLanguages(repoDir) {
  const detected = [];
  const seen = new Set();
  const add = (lang) => {
    if (!seen.has(lang)) {
      seen.add(lang);
      detected.push(lang);
    }
  };

  const scanDirs = listCandidateDirs(repoDir);
  for (const dir of scanDirs) {
    const hasTs =
      hasAnyMarker(dir, LANGUAGE_PRESETS.ts.markers) ||
      existsSync(join(dir, "playwright.config.ts")) ||
      existsSync(join(dir, "vitest.config.ts"));
    if (hasTs) {
      add("ts");
    }

    const hasJs =
      !hasTs &&
      (hasAnyMarker(dir, LANGUAGE_PRESETS.js.markers) ||
        existsSync(join(dir, "playwright.config.js")) ||
        existsSync(join(dir, "vitest.config.js")));
    if (hasJs) {
      add("js");
    }

    for (const lang of ["go", "python", "rust", "java", "ruby", "php", "swift", "dart", "elixir", "cpp", "sql"]) {
      if (hasAnyMarker(dir, LANGUAGE_PRESETS[lang].markers)) {
        add(lang);
      }
    }

    if (existsSync(join(dir, "build.gradle.kts")) && hasFileWithExtension(join(dir, "src"), [".kt"])) {
      add("kotlin");
    }
    if (hasDotnetRootFile(dir)) {
      add("csharp");
    }
    if (hasFileWithExtension(dir, [".tf"])) {
      add("terraform");
    }
  }

  // Keep root-only ts precedence when js was only picked up from a non-TS helper sub-dir? No, keep polyglot accurate.
  if (detected.includes("ts") && scanDirs.length === 1 && detected.includes("js")) {
    return detected.filter((l) => l !== "js");
  }

  return detected;
}

function getPreset(canonical, customLanguages = {}) {
  if (customLanguages && typeof customLanguages === "object") {
    for (const [k, v] of Object.entries(customLanguages)) {
      if (k.toLowerCase() === canonical && v && typeof v === "object") {
        return { ...(LANGUAGE_PRESETS[canonical] || {}), ...v };
      }
    }
  }
  return LANGUAGE_PRESETS[canonical] || null;
}

export function resolveLanguageExtensions(languages, customLanguages = {}) {
  if (!Array.isArray(languages) || languages.length === 0) {
    return null;
  }

  const exts = new Set();
  for (const raw of languages) {
    const canonical = normalizeLanguage(raw, customLanguages);
    const preset = canonical ? getPreset(canonical, customLanguages) : null;
    if (preset && Array.isArray(preset.extensions)) {
      for (const ext of preset.extensions) {
        const lower = String(ext).toLowerCase();
        exts.add(lower.startsWith(".") ? lower : `.${lower}`);
      }
    }
  }

  return exts.size > 0 ? exts : null;
}

export function formatLanguagesLabel(languages, customLanguages = {}) {
  if (!Array.isArray(languages) || languages.length === 0) {
    return "Not specified";
  }
  return languages
    .map((raw) => {
      const canonical = normalizeLanguage(raw, customLanguages) || raw;
      const preset = getPreset(canonical, customLanguages);
      return preset && preset.label ? `${preset.label} (${canonical})` : String(raw);
    })
    .join(", ");
}

export function mergeLanguagePresets(languages, customLanguages = {}, repoDir = null) {
  const protectedPaths = [];
  const scopes = [];
  const verifyCommands = [];
  const nextSteps = [];

  const seenProtected = new Set();
  const seenScopes = new Set();
  const seenVerify = new Set();
  const seenNext = new Set();

  const toolchain = repoDir ? detectToolchain(repoDir) : null;
  let defaultAdapter = "none";

  for (const raw of Array.isArray(languages) ? languages : []) {
    const canonical = normalizeLanguage(raw, customLanguages) || String(raw).toLowerCase();
    const preset = getPreset(canonical, customLanguages);
    if (!preset) {
      continue;
    }

    if (defaultAdapter === "none" && preset.defaultAdapter && preset.defaultAdapter !== "none") {
      defaultAdapter = preset.defaultAdapter;
    }

    for (const item of preset.protectedPaths || []) {
      if (!seenProtected.has(item)) {
        seenProtected.add(item);
        protectedPaths.push(item);
      }
    }
    for (const item of preset.scopes || []) {
      if (!seenScopes.has(item)) {
        seenScopes.add(item);
        scopes.push(item);
      }
    }

    let cmds = Array.isArray(preset.verifyCommands) ? [...preset.verifyCommands] : [];
    if (toolchain) {
      if (canonical === "ts" && toolchain.pkgManager && toolchain.pkgManager !== "npm") {
        cmds = cmds.map((c) => (c === "npx tsc --noEmit" ? `${toolchain.pkgManager} tsc --noEmit` : c));
      } else if (canonical === "python" && toolchain.pythonRunner) {
        cmds = [toolchain.pythonRunner];
      } else if (canonical === "java" && toolchain.javaBuild) {
        if (toolchain.javaBuild === "maven") {
          cmds = ["mvn test"];
        } else {
          cmds = [toolchain.hasGradleWrapper ? "./gradlew test" : "gradle test"];
        }
      }
    }

    for (const item of cmds) {
      if (!seenVerify.has(item)) {
        seenVerify.add(item);
        verifyCommands.push(item);
      }
    }
    for (const item of preset.nextSteps || []) {
      if (!seenNext.has(item)) {
        seenNext.add(item);
        nextSteps.push(item);
      }
    }
  }

  return {
    protectedPaths: protectedPaths.length > 0 ? protectedPaths : ["src/"],
    scopes: scopes.length > 0 ? scopes : ["@web"],
    defaultAdapter,
    verifyCommands,
    nextSteps,
  };
}
