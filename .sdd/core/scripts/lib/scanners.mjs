import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";

import { resolveLanguageExtensions } from "./presets.mjs";

const IGNORED_DIRS = new Set(["node_modules", ".git", ".sdd", "dist", "build", ".next", "target", "__pycache__", ".venv", "venv", "vendor"]);

function normalizeRoutePath(rawPath) {
  if (!rawPath) {
    return "/";
  }
  const withoutQuery = String(rawPath).split(/[?#]/)[0].trim();
  const collapsed = withoutQuery.replace(/\/{2,}/g, "/");
  if (collapsed.length > 1 && collapsed.endsWith("/")) {
    return collapsed.slice(0, -1);
  }
  return collapsed || "/";
}

function isTestFile(name) {
  return /(?:\.test\.|\.spec\.|_test\.go$|_test\.py$|^test_.*\.py$|_test\.rs$|Tests?\.(?:java|kt|cs)$)/.test(name);
}

function collectRoots(workspaceDir, projectConfig) {
  const roots = [];
  const seen = new Set();
  const add = (rel) => {
    const clean = String(rel || "").replaceAll("\\", "/").replace(/\/+$/, "");
    if (!clean) {
      return;
    }
    const abs = resolve(workspaceDir, clean);
    if (existsSync(abs) && !seen.has(abs)) {
      seen.add(abs);
      roots.push(abs);
    }
  };

  if (Array.isArray(projectConfig?.coverage?.roots) && projectConfig.coverage.roots.length > 0) {
    for (const r of projectConfig.coverage.roots) add(r);
  } else if (Array.isArray(projectConfig?.guard?.protectedPaths) && projectConfig.guard.protectedPaths.length > 0) {
    for (const p of projectConfig.guard.protectedPaths) {
      if (!/[*?[\]!]/.test(p)) add(p);
    }
  } else {
    for (const r of ["src", "cmd", "internal", "pkg", "app", "lib", "config", "proto", "graphql", "Sources"]) {
      add(r);
    }
  }

  if (projectConfig?.workspaces && typeof projectConfig.workspaces === "object") {
    for (const ws of Object.values(projectConfig.workspaces)) {
      if (ws && typeof ws.path === "string") {
        add(ws.path);
      }
    }
  }

  if (roots.length === 0) {
    roots.push(workspaceDir);
  }
  return roots;
}

function walkFiles(dirPath, filterFn, results = []) {
  if (!existsSync(dirPath)) {
    return results;
  }
  let entries;
  try {
    entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return results;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      walkFiles(join(dirPath, entry.name), filterFn, results);
    } else if (entry.isFile() && filterFn(entry.name, join(dirPath, entry.name))) {
      results.push(join(dirPath, entry.name));
    }
  }
  return results;
}

function hasNextConfig(workspaceDir) {
  return ["next.config.js", "next.config.mjs", "next.config.ts", "next.config.cjs"].some((f) =>
    existsSync(join(workspaceDir, f)),
  );
}

function scanNextJs(workspaceDir, isIgnored, addRoute, options) {
  const includeDev = Boolean(options.includeDev);
  const candidates = [join(workspaceDir, "src", "app"), join(workspaceDir, "app")];
  let foundAny = false;

  for (const nextAppDir of candidates) {
    if (!existsSync(nextAppDir)) {
      continue;
    }
    const appEntries = [];
    const walkNext = (dirPath) => {
      let entries;
      try {
        entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      } catch {
        return;
      }
      for (const entry of entries) {
        const fullPath = join(dirPath, entry.name);
        if (entry.isDirectory()) {
          if (!includeDev && entry.name === "(dev)") continue;
          if (IGNORED_DIRS.has(entry.name)) continue;
          walkNext(fullPath);
          continue;
        }
        if (!entry.isFile()) continue;
        const isRoute = /^route\.(ts|tsx|js|jsx|mjs)$/.test(entry.name);
        const isPage = /^page\.(ts|tsx|js|jsx|mjs)$/.test(entry.name);
        if (!(isRoute || isPage)) continue;

        const relDir = relative(nextAppDir, dirPath).replaceAll("\\", "/");
        const rawSegments = relDir && relDir !== "." ? relDir.split("/") : [];
        const cleanSegments = rawSegments.filter(
          (seg) => seg.length > 0 && !/^\([^)]+\)$/.test(seg) && !seg.startsWith("@"),
        );
        const routePath = cleanSegments.length > 0 ? `/${cleanSegments.join("/")}` : "/";
        appEntries.push({
          route: routePath,
          kind: isRoute ? "api" : "page",
          file: relative(workspaceDir, fullPath).replaceAll("\\", "/"),
        });
      }
    };
    walkNext(nextAppDir);
    if (appEntries.length > 0) {
      foundAny = true;
      for (const item of appEntries) {
        if (!isIgnored(item.route)) {
          addRoute(item.route, item.kind, item.file);
        }
      }
    }
  }

  // Pages router (only if next.config.* exists or pages/api exists)
  const pagesDirs = [join(workspaceDir, "src", "pages"), join(workspaceDir, "pages")];
  for (const pagesDir of pagesDirs) {
    if (!existsSync(pagesDir)) continue;
    if (!hasNextConfig(workspaceDir) && !existsSync(join(pagesDir, "api"))) continue;
    const files = walkFiles(pagesDir, (name) => /\.(ts|tsx|js|jsx|mjs)$/.test(name) && !isTestFile(name));
    for (const file of files) {
      const rel = relative(pagesDir, file).replaceAll("\\", "/");
      const base = rel.replace(/\.(ts|tsx|js|jsx|mjs)$/, "");
      if (base.startsWith("_")) continue;
      let routePath = `/${base.replace(/\/index$/, "")}`;
      if (routePath === "/index") routePath = "/";
      const kind = base.startsWith("api/") || base === "api" ? "api" : "page";
      if (!isIgnored(routePath)) {
        foundAny = true;
        addRoute(routePath, kind, relative(workspaceDir, file).replaceAll("\\", "/"));
      }
    }
  }

  return foundAny;
}

function scanRegexPatterns(workspaceDir, roots, { extensions, patterns, kind = "api", transform }, addRoute, isIgnored) {
  const extSet = extensions ? new Set(extensions.map((e) => e.toLowerCase())) : null;
  const visited = new Set();
  for (const root of roots) {
    const files = walkFiles(root, (name) => {
      if (isTestFile(name)) return false;
      const ext = extname(name).toLowerCase();
      return extSet ? extSet.has(ext) : true;
    });
    for (const file of files) {
      if (visited.has(file)) continue;
      visited.add(file);
      let content;
      try {
        content = readFileSync(file, "utf8");
      } catch {
        continue;
      }
      const relFile = relative(workspaceDir, file).replaceAll("\\", "/");
      for (const re of patterns) {
        re.lastIndex = 0;
        let match = re.exec(content);
        while (match !== null) {
          const rawRoute = transform ? transform(match, content, relFile) : match[1];
          if (rawRoute) {
            const routePath = normalizeRoutePath(rawRoute);
            if (!isIgnored(routePath)) {
              addRoute(routePath, kind, relFile);
            }
          }
          match = re.exec(content);
        }
      }
    }
  }
}

export const SCANNER_REGISTRY = {
  nextjs: {
    name: "nextjs",
    scan(ctx) {
      return scanNextJs(ctx.workspaceDir, ctx.isIgnored, ctx.addRoute, ctx.options);
    },
  },
  "http-generic": {
    name: "http-generic",
    scan(ctx) {
      const allowedExts = resolveLanguageExtensions(ctx.projectConfig?.languages, ctx.projectConfig?.customLanguages);
      const exts = allowedExts
        ? Array.from(allowedExts)
        : [".ts", ".tsx", ".js", ".jsx", ".mjs", ".go", ".py", ".rs", ".java", ".kt", ".cs", ".rb", ".php", ".ex", ".exs"];
      scanRegexPatterns(
        ctx.workspaceDir,
        ctx.roots,
        {
          extensions: exts,
          kind: "api",
          patterns: [
            /(?:app|router|server|api|r|e|mux)\.(?:get|post|put|patch|delete|all|GET|POST|PUT|PATCH|DELETE|HandleFunc|Handle)\(\s*["'](\/[^"']*)["']/g,
            /\.(?:HandleFunc|Handle)\(\s*["'](?:\w+\s+)?(\/[^"']*)["']/g,
          ],
        },
        ctx.addRoute,
        ctx.isIgnored,
      );
    },
  },
  "python-web": {
    name: "python-web",
    scan(ctx) {
      scanRegexPatterns(
        ctx.workspaceDir,
        ctx.roots,
        {
          extensions: [".py"],
          kind: "api",
          patterns: [
            /@[A-Za-z0-9_]+\.(?:get|post|put|patch|delete|options|head|route|api_route)\(\s*["'](\/[^"']*)["']/g,
            /\b(?:re_)?path\(\s*["'](?:\^?)([^"'$]+)\$?["']/g,
          ],
          transform(match) {
            const p = match[1];
            return p.startsWith("/") ? p : `/${p}`;
          },
        },
        ctx.addRoute,
        ctx.isIgnored,
      );
    },
  },
  "jvm-dotnet": {
    name: "jvm-dotnet",
    scan(ctx) {
      scanRegexPatterns(
        ctx.workspaceDir,
        ctx.roots,
        {
          extensions: [".java", ".kt", ".cs"],
          kind: "api",
          patterns: [
            /@(?:Get|Post|Put|Delete|Patch|Request)Mapping\(\s*(?:value\s*=\s*|path\s*=\s*)?["'](\/[^"']*)["']/g,
            /\[Http(?:Get|Post|Put|Delete|Patch)\(\s*["'](\/?[^"']*)["']/g,
            /\.Map(?:Get|Post|Put|Delete|Patch)\(\s*["'](\/[^"']*)["']/g,
          ],
          transform(match) {
            const p = match[1];
            return p.startsWith("/") ? p : `/${p}`;
          },
        },
        ctx.addRoute,
        ctx.isIgnored,
      );
    },
  },
  "rust-web": {
    name: "rust-web",
    scan(ctx) {
      scanRegexPatterns(
        ctx.workspaceDir,
        ctx.roots,
        {
          extensions: [".rs"],
          kind: "api",
          patterns: [
            /\.route\(\s*["'](\/[^"']*)["']/g,
            /#\[(?:get|post|put|patch|delete)\(\s*["'](\/[^"']*)["']/g,
          ],
        },
        ctx.addRoute,
        ctx.isIgnored,
      );
    },
  },
  "ruby-php": {
    name: "ruby-php",
    scan(ctx) {
      const rubyPhpRoots = [...ctx.roots];
      const railsRoutes = resolve(ctx.workspaceDir, "config", "routes.rb");
      if (existsSync(railsRoutes) && !rubyPhpRoots.includes(resolve(ctx.workspaceDir, "config"))) {
        rubyPhpRoots.push(resolve(ctx.workspaceDir, "config"));
      }
      const laravelRoutes = resolve(ctx.workspaceDir, "routes");
      if (existsSync(laravelRoutes) && !rubyPhpRoots.includes(laravelRoutes)) {
        rubyPhpRoots.push(laravelRoutes);
      }
      scanRegexPatterns(
        ctx.workspaceDir,
        rubyPhpRoots,
        {
          extensions: [".rb", ".php"],
          kind: "api",
          patterns: [
            /\bRoute::(?:get|post|put|patch|delete|any)\(\s*["'](\/?[^"']*)["']/g,
            /^\s*(?:get|post|put|patch|delete)\s+["'](\/?[^"']*)["']/gm,
          ],
          transform(match) {
            const p = match[1];
            return p.startsWith("/") ? p : `/${p}`;
          },
        },
        ctx.addRoute,
        ctx.isIgnored,
      );
    },
  },
  graphql: {
    name: "graphql",
    scan(ctx) {
      const files = walkFiles(ctx.workspaceDir, (name) => /\.(graphql|gql)$/.test(name));
      for (const file of files) {
        let content;
        try {
          content = readFileSync(file, "utf8");
        } catch {
          continue;
        }
        const relFile = relative(ctx.workspaceDir, file).replaceAll("\\", "/");
        const blockRe = /\btype\s+(Query|Mutation|Subscription)\s*\{([^}]*)\}/g;
        let blockMatch = blockRe.exec(content);
        while (blockMatch !== null) {
          const typeName = blockMatch[1];
          const body = blockMatch[2];
          for (const rawLine of body.split(/\r?\n/)) {
            const trimmed = rawLine.trim();
            if (!trimmed || trimmed.startsWith("#")) continue;
            const fieldMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(|:)/.exec(trimmed);
            if (fieldMatch) {
              const routePath = `/graphql/${typeName}.${fieldMatch[1]}`;
              if (!ctx.isIgnored(routePath)) {
                ctx.addRoute(routePath, "graphql", relFile);
              }
            }
          }
          blockMatch = blockRe.exec(content);
        }
      }
    },
  },
  grpc: {
    name: "grpc",
    scan(ctx) {
      const files = walkFiles(ctx.workspaceDir, (name) => name.endsWith(".proto"));
      for (const file of files) {
        let content;
        try {
          content = readFileSync(file, "utf8");
        } catch {
          continue;
        }
        const relFile = relative(ctx.workspaceDir, file).replaceAll("\\", "/");
        const svcRe = /\bservice\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{([^}]*)\}/g;
        let svcMatch = svcRe.exec(content);
        while (svcMatch !== null) {
          const svcName = svcMatch[1];
          const body = svcMatch[2];
          const rpcRe = /\brpc\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
          let rpcMatch = rpcRe.exec(body);
          while (rpcMatch !== null) {
            const routePath = `/rpc/${svcName}/${rpcMatch[1]}`;
            if (!ctx.isIgnored(routePath)) {
              ctx.addRoute(routePath, "rpc", relFile);
            }
            rpcMatch = rpcRe.exec(body);
          }
          svcMatch = svcRe.exec(content);
        }
      }
    },
  },
  cli: {
    name: "cli",
    scan(ctx) {
      scanRegexPatterns(
        ctx.workspaceDir,
        ctx.roots,
        {
          extensions: [".ts", ".js", ".mjs", ".go", ".py"],
          kind: "cli",
          patterns: [
            /\.command\(\s*["']([a-zA-Z0-9_:-]+)["']/g,
            /\bUse:\s*["']([a-zA-Z0-9_:-]+)(?:\s+[^"']*)?["']/g,
            /@[A-Za-z0-9_]+\.command\(\s*(?:name\s*=\s*)?["']([a-zA-Z0-9_:-]+)["']/g,
          ],
          transform(match) {
            return `/cli/${match[1]}`;
          },
        },
        ctx.addRoute,
        ctx.isIgnored,
      );
    },
  },
};

function runCustomScanners(ctx) {
  const customList = Array.isArray(ctx.projectConfig?.discovery?.customScanners)
    ? ctx.projectConfig.discovery.customScanners
    : [];
  for (const sc of customList) {
    if (!sc || typeof sc !== "object" || !sc.pattern) {
      continue;
    }
    let re;
    try {
      re = new RegExp(sc.pattern, "gm");
    } catch {
      continue;
    }
    const roots = Array.isArray(sc.roots) && sc.roots.length > 0
      ? sc.roots.map((r) => resolve(ctx.workspaceDir, r)).filter((p) => existsSync(p))
      : ctx.roots;
    const extensions = Array.isArray(sc.extensions) && sc.extensions.length > 0
      ? sc.extensions.map((e) => (String(e).startsWith(".") ? String(e) : `.${e}`))
      : null;
    const kind = typeof sc.kind === "string" && sc.kind.trim() ? sc.kind.trim() : "api";
    const prefix = typeof sc.routePrefix === "string" ? sc.routePrefix : "";

    scanRegexPatterns(
      ctx.workspaceDir,
      roots,
      {
        extensions,
        kind,
        patterns: [re],
        transform(match) {
          const val = match[1] || match[0];
          const joined = prefix ? `${prefix}${val}` : val;
          return joined.startsWith("/") ? joined : `/${joined}`;
        },
      },
      ctx.addRoute,
      ctx.isIgnored,
    );
  }
}

export function runDiscoveryScanners(workspaceDir, projectConfig, options = {}) {
  const ignorePatterns = Array.isArray(projectConfig?.coverage?.ignore) ? projectConfig.coverage.ignore : [];
  const routes = [];
  const seen = new Set();

  const isIgnored = (routePath) =>
    ignorePatterns.some((pattern) => pattern === routePath || matchRoutePattern(pattern, routePath));

  const addRoute = (routePath, kind, file) => {
    const clean = normalizeRoutePath(routePath);
    const key = `${kind}:${clean}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    routes.push({ route: clean, kind, file });
  };

  const roots = collectRoots(workspaceDir, projectConfig);
  const ctx = { workspaceDir, projectConfig, options, roots, isIgnored, addRoute };

  const configured = projectConfig?.discovery?.scanners;
  const languages = Array.isArray(projectConfig?.languages) ? projectConfig.languages.map((l) => String(l).toLowerCase()) : [];

  if (Array.isArray(configured) && configured.length > 0) {
    for (const name of configured) {
      const scanner = SCANNER_REGISTRY[String(name).toLowerCase()];
      if (scanner) {
        scanner.scan(ctx);
      }
    }
    runCustomScanners(ctx);
    return routes.sort((a, b) => a.route.localeCompare(b.route) || a.kind.localeCompare(b.kind));
  }

  // Auto mode: run Next.js only if it actually produces Next.js routes; never blind-short-circuit other stacks!
  const foundNext = SCANNER_REGISTRY.nextjs.scan(ctx);
  if (foundNext && hasNextConfig(workspaceDir) && languages.length <= 1) {
    // Pure Next.js repo: still scan GraphQL/gRPC/custom, skip noisy generic regexes
    SCANNER_REGISTRY.graphql.scan(ctx);
    SCANNER_REGISTRY.grpc.scan(ctx);
    runCustomScanners(ctx);
    return routes.sort((a, b) => a.route.localeCompare(b.route) || a.kind.localeCompare(b.kind));
  }

  SCANNER_REGISTRY["http-generic"].scan(ctx);
  if (languages.length === 0 || languages.includes("python")) {
    SCANNER_REGISTRY["python-web"].scan(ctx);
  }
  if (languages.length === 0 || languages.some((l) => ["java", "kotlin", "csharp"].includes(l))) {
    SCANNER_REGISTRY["jvm-dotnet"].scan(ctx);
  }
  if (languages.length === 0 || languages.includes("rust")) {
    SCANNER_REGISTRY["rust-web"].scan(ctx);
  }
  if (languages.length === 0 || languages.some((l) => ["ruby", "php"].includes(l))) {
    SCANNER_REGISTRY["ruby-php"].scan(ctx);
  }
  SCANNER_REGISTRY.graphql.scan(ctx);
  SCANNER_REGISTRY.grpc.scan(ctx);
  runCustomScanners(ctx);

  return routes.sort((a, b) => a.route.localeCompare(b.route) || a.kind.localeCompare(b.kind));
}

function matchRoutePattern(routePattern, concretePath) {
  const pattern = normalizeRoutePath(routePattern);
  const candidate = normalizeRoutePath(concretePath);
  if (pattern === candidate) {
    return true;
  }
  let regexSrc = "^";
  let i = 0;
  while (i < pattern.length) {
    if (pattern.startsWith("/[[...", i)) {
      const closeIdx = pattern.indexOf("]]", i);
      if (closeIdx !== -1) {
        regexSrc += "(?:\\/.+)?";
        i = closeIdx + 2;
        continue;
      }
    }
    if (pattern.startsWith("[...", i)) {
      const closeIdx = pattern.indexOf("]", i);
      if (closeIdx !== -1) {
        regexSrc += ".+";
        i = closeIdx + 1;
        continue;
      }
    }
    if (pattern[i] === "[") {
      const closeIdx = pattern.indexOf("]", i);
      if (closeIdx !== -1) {
        regexSrc += "[^/]+";
        i = closeIdx + 1;
        continue;
      }
    }
    if (pattern[i] === ":") {
      let end = i + 1;
      while (end < pattern.length && /[A-Za-z0-9_]/.test(pattern[end])) {
        end += 1;
      }
      if (end > i + 1) {
        regexSrc += "[^/]+";
        i = end;
        continue;
      }
    }
    if (pattern[i] === "{") {
      const closeIdx = pattern.indexOf("}", i);
      if (closeIdx !== -1) {
        regexSrc += "[^/]+";
        i = closeIdx + 1;
        continue;
      }
    }
    if (pattern[i] === "*") {
      regexSrc += ".*";
      i += 1;
      continue;
    }
    regexSrc += pattern[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    i += 1;
  }
  regexSrc += "$";
  try {
    return new RegExp(regexSrc).test(candidate);
  } catch {
    return false;
  }
}
