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

export function normalizeLanguage(raw) {
  if (typeof raw !== "string") {
    return null;
  }
  const key = raw.trim().toLowerCase();
  if (!key) {
    return null;
  }
  return ALIAS_MAP.get(key) || null;
}

export function parseLanguages(raw) {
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
    const canonical = normalizeLanguage(token);
    if (!canonical) {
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

function hasAnyMarker(repoDir, markers) {
  return markers.some((marker) => existsSync(join(repoDir, marker)));
}

function hasDotnetRootFile(repoDir) {
  try {
    const entries = readdirSync(repoDir, { withFileTypes: true });
    return entries.some(
      (entry) => entry.isFile() && (entry.name.endsWith(".csproj") || entry.name.endsWith(".sln")),
    );
  } catch {
    return false;
  }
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

  const hasTs =
    hasAnyMarker(repoDir, LANGUAGE_PRESETS.ts.markers) ||
    existsSync(join(repoDir, "playwright.config.ts")) ||
    existsSync(join(repoDir, "vitest.config.ts"));
  if (hasTs) {
    add("ts");
  }

  const hasJs =
    !hasTs &&
    (hasAnyMarker(repoDir, LANGUAGE_PRESETS.js.markers) ||
      existsSync(join(repoDir, "playwright.config.js")) ||
      existsSync(join(repoDir, "vitest.config.js")));
  if (hasJs) {
    add("js");
  }

  for (const lang of ["go", "python", "rust", "java", "ruby"]) {
    if (hasAnyMarker(repoDir, LANGUAGE_PRESETS[lang].markers)) {
      add(lang);
    }
  }

  if (hasDotnetRootFile(repoDir)) {
    add("csharp");
  }

  return detected;
}

export function resolveLanguageExtensions(languages) {
  if (!Array.isArray(languages) || languages.length === 0) {
    return null;
  }

  const exts = new Set();
  for (const raw of languages) {
    const canonical = normalizeLanguage(raw);
    const preset = canonical ? LANGUAGE_PRESETS[canonical] : null;
    if (preset) {
      for (const ext of preset.extensions) {
        exts.add(ext.toLowerCase());
      }
    }
  }

  return exts.size > 0 ? exts : null;
}

export function formatLanguagesLabel(languages) {
  if (!Array.isArray(languages) || languages.length === 0) {
    return "Not specified";
  }
  return languages
    .map((raw) => {
      const canonical = normalizeLanguage(raw) || raw;
      const preset = LANGUAGE_PRESETS[canonical];
      return preset ? `${preset.label} (${canonical})` : String(raw);
    })
    .join(", ");
}

export function mergeLanguagePresets(languages) {
  const protectedPaths = [];
  const scopes = [];
  const verifyCommands = [];
  const nextSteps = [];

  const seenProtected = new Set();
  const seenScopes = new Set();
  const seenVerify = new Set();
  const seenNext = new Set();

  let defaultAdapter = "none";

  for (const raw of Array.isArray(languages) ? languages : []) {
    const canonical = normalizeLanguage(raw);
    const preset = canonical ? LANGUAGE_PRESETS[canonical] : null;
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
    for (const item of preset.verifyCommands || []) {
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
