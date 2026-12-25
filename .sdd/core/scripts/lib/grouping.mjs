import { dirname } from "node:path";

import { matchesPathPatterns } from "./glob.mjs";
import { resolveWorkspaceForPath } from "./profiles.mjs";

export const DEFAULT_GROUPING_CONFIG = {
  mode: "auto",
  defaultGroup: "web",
  foundationCode: "FND",
  minGroupsToActivate: 2,
};

export const DEFAULT_GROUP_CODES = {
  foundation: "FND",
  foundations: "FND",
  admin: "ADM",
  customer: "CUS",
  web: "WEB",
  public: "PUB",
  portal: "PTL",
  mobile: "MOB",
  partner: "PRT",
  vendor: "VND",
  merchant: "MRC",
  driver: "DRV",
  ops: "OPS",
  internal: "INT",
  api: "API",
  worker: "WRK",
  shared: "SHR",
  storefront: "WEB",
};

export const KNOWN_AREA_PREFIXES = new Set([
  "admin",
  "customer",
  "portal",
  "partner",
  "vendor",
  "merchant",
  "driver",
  "ops",
  "backoffice",
  "seller",
  "buyer",
  "tenant",
  "staff",
  "console",
  "studio",
  "public",
  "web",
  "mobile",
  "internal",
]);

export const CONTENT_NON_GROUP_PREFIXES = new Set([
  "blog",
  "docs",
  "posts",
  "articles",
  "news",
  "help",
  "faq",
  "legal",
  "about",
  "pricing",
  "contact",
  "products",
  "items",
  "users",
  "orders",
  "invoices",
  "plans",
  "settings",
  "profile",
  "account",
  "auth",
  "login",
  "signup",
  "signin",
  "webhooks",
  "health",
  "healthz",
  "ready",
  "readyz",
  "status",
  "api",
  "v1",
  "v2",
  "v3",
  "graphql",
  "rpc",
  "cli",
]);

const VALID_GROUPING_MODES = new Set(["auto", "enabled", "disabled"]);
const IGNORED_PAREN_GROUPS = new Set(["dev", "root", "index", "app", "default", "main"]);
const TRANSPORT_SEGMENT_RE = /^(?:api|graphql|rpc|cli|v\d+)$/i;

function isDynamicSegment(seg) {
  return seg.startsWith("[") || seg.startsWith(":") || seg.startsWith("{") || seg === "*";
}

export function normalizeGroupName(raw) {
  const input = String(raw ?? "").trim();
  if (!input) {
    return "";
  }
  if (input.includes("/") || input.includes("\\") || input.includes("..")) {
    throw new Error(`Invalid group name "${input}". Group names must be a single slug without "/" or "..".`);
  }
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[_\s]+/g, "-")
    .replace(/[^a-z0-9-]+/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeGroupCode(raw) {
  const cleaned = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "");
  return cleaned;
}

export function toGroupLabel(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

export function deriveGroupCode(groupName, usedCodes = new Set()) {
  const name = normalizeGroupName(groupName) || "general";
  const taken = new Set(Array.from(usedCodes, (c) => String(c || "").toUpperCase()).filter(Boolean));
  const candidates = [];

  const preferred = DEFAULT_GROUP_CODES[name];
  if (preferred) {
    candidates.push(preferred);
  }

  const words = name.split("-").filter(Boolean);
  const compact = name.replace(/[^a-z0-9]/g, "").toUpperCase();

  if (words.length >= 2) {
    candidates.push(
      words
        .slice(0, 4)
        .map((w) => w[0].toUpperCase())
        .join(""),
    );
  }

  if (compact.length >= 3) {
    candidates.push(compact.slice(0, 3));
    const consonants = compact.slice(1).replace(/[AEIOU]/g, "");
    if (consonants.length >= 2) {
      candidates.push(`${compact[0]}${consonants.slice(0, 2)}`);
    }
    for (let i = 3; i < compact.length; i += 1) {
      candidates.push(`${compact.slice(0, 2)}${compact[i]}`);
    }
  } else if (compact.length >= 2) {
    candidates.push(compact);
  } else if (compact.length === 1) {
    candidates.push(`${compact}X`);
  }

  for (const cand of candidates) {
    const code = normalizeGroupCode(cand).slice(0, 8);
    if (code.length >= 2 && !taken.has(code)) {
      return code;
    }
  }

  const stem = (candidates[0] || compact || "GP").slice(0, 6);
  for (let n = 2; n <= 99; n += 1) {
    const cand = `${stem}${n}`.slice(0, 8);
    if (!taken.has(cand)) {
      return cand;
    }
  }
  return stem;
}

function normalizeScope(rawScope) {
  const s = String(rawScope ?? "").trim();
  if (!s) {
    return "";
  }
  return s.startsWith("@") ? s : `@${s}`;
}

export function normalizeGroupsConfig(projectConfig) {
  const rawGrouping = projectConfig?.grouping && typeof projectConfig.grouping === "object" ? projectConfig.grouping : {};
  const rawMode = String(rawGrouping.mode || DEFAULT_GROUPING_CONFIG.mode).trim().toLowerCase();
  const mode = VALID_GROUPING_MODES.has(rawMode) ? rawMode : DEFAULT_GROUPING_CONFIG.mode;

  let defaultGroup = DEFAULT_GROUPING_CONFIG.defaultGroup;
  if (typeof rawGrouping.defaultGroup === "string" && rawGrouping.defaultGroup.trim()) {
    try {
      defaultGroup = normalizeGroupName(rawGrouping.defaultGroup) || DEFAULT_GROUPING_CONFIG.defaultGroup;
    } catch {
      defaultGroup = DEFAULT_GROUPING_CONFIG.defaultGroup;
    }
  }

  let foundationCode = DEFAULT_GROUPING_CONFIG.foundationCode;
  if (rawGrouping.foundationCode === "" || rawGrouping.foundationCode === null || rawGrouping.foundationCode === false) {
    foundationCode = "";
  } else if (typeof rawGrouping.foundationCode === "string") {
    foundationCode = normalizeGroupCode(rawGrouping.foundationCode);
  }

  const rawMin = Number(rawGrouping.minGroupsToActivate);
  const minGroupsToActivate = Number.isFinite(rawMin) && rawMin >= 2 ? Math.floor(rawMin) : DEFAULT_GROUPING_CONFIG.minGroupsToActivate;

  const grouping = {
    mode,
    defaultGroup,
    foundationCode,
    minGroupsToActivate,
  };

  const groups = new Map();
  const byAlias = new Map();
  const byCode = new Map();
  const usedCodes = new Set();
  if (foundationCode) {
    usedCodes.add(foundationCode);
  }

  const rawGroups = projectConfig?.groups && typeof projectConfig.groups === "object" && !Array.isArray(projectConfig.groups)
    ? projectConfig.groups
    : {};

  // Reserve explicit codes first so derived codes avoid colliding with user-specified ones.
  for (const [rawKey, rawDef] of Object.entries(rawGroups)) {
    if (typeof rawDef === "string") {
      const code = normalizeGroupCode(rawDef);
      if (code) usedCodes.add(code);
    } else if (rawDef && typeof rawDef === "object" && typeof rawDef.code === "string") {
      const code = normalizeGroupCode(rawDef.code);
      if (code) usedCodes.add(code);
    }
  }

  let fallbackGroup = "";
  const assignedCodes = new Set(foundationCode ? [foundationCode] : []);

  for (const [rawKey, rawDef] of Object.entries(rawGroups)) {
    let key;
    try {
      key = normalizeGroupName(rawKey);
    } catch {
      continue;
    }
    if (!key) {
      continue;
    }

    let code = "";
    let label = toGroupLabel(key);
    let aliases = [];
    let routePrefixes = [];
    let paths = [];
    let scope = "";
    let fallback = false;

    if (typeof rawDef === "string") {
      code = normalizeGroupCode(rawDef);
    } else if (rawDef && typeof rawDef === "object") {
      code = typeof rawDef.code === "string" ? normalizeGroupCode(rawDef.code) : "";
      if (typeof rawDef.label === "string" && rawDef.label.trim()) {
        label = rawDef.label.trim();
      }
      if (Array.isArray(rawDef.aliases)) {
        aliases = rawDef.aliases
          .map((a) => {
            try {
              return normalizeGroupName(a);
            } catch {
              return "";
            }
          })
          .filter(Boolean);
      }
      if (Array.isArray(rawDef.routePrefixes)) {
        routePrefixes = rawDef.routePrefixes
          .map((p) => String(p || "").trim())
          .filter(Boolean)
          .map((p) => (p.startsWith("/") ? p : `/${p}`).replace(/\/+$/, "") || "/");
      }
      if (Array.isArray(rawDef.paths)) {
        paths = rawDef.paths.map((p) => String(p || "").trim()).filter(Boolean);
      }
      if (typeof rawDef.scope === "string" && rawDef.scope.trim()) {
        scope = normalizeScope(rawDef.scope);
      }
      fallback = Boolean(rawDef.fallback);
    }

    if (!code) {
      code = deriveGroupCode(key, assignedCodes);
    }
    assignedCodes.add(code);
    usedCodes.add(code);

    const def = {
      key,
      code,
      label,
      aliases,
      routePrefixes,
      paths,
      scope,
      fallback,
    };
    groups.set(key, def);
    byAlias.set(key, key);
    for (const alias of aliases) {
      if (!byAlias.has(alias)) {
        byAlias.set(alias, key);
      }
    }
    if (code && !byCode.has(code)) {
      byCode.set(code, key);
    }
    if (fallback && !fallbackGroup) {
      fallbackGroup = key;
    }
  }

  if (!fallbackGroup) {
    fallbackGroup = defaultGroup;
  }

  return { grouping, groups, byAlias, byCode, fallbackGroup };
}

export function validateGroupingConfig(rawConfig) {
  const errors = [];
  if (!rawConfig || typeof rawConfig !== "object") {
    return errors;
  }

  if (rawConfig.grouping !== undefined) {
    if (typeof rawConfig.grouping !== "object" || rawConfig.grouping === null || Array.isArray(rawConfig.grouping)) {
      errors.push("grouping must be an object");
    } else {
      const g = rawConfig.grouping;
      if (g.mode !== undefined && !VALID_GROUPING_MODES.has(String(g.mode).trim().toLowerCase())) {
        errors.push(`invalid grouping.mode "${g.mode}" (allowed: auto, enabled, disabled)`);
      }
      if (g.minGroupsToActivate !== undefined) {
        const n = Number(g.minGroupsToActivate);
        if (!Number.isInteger(n) || n < 2) {
          errors.push("grouping.minGroupsToActivate must be an integer >= 2");
        }
      }
      if (g.defaultGroup !== undefined) {
        if (typeof g.defaultGroup !== "string" || !g.defaultGroup.trim()) {
          errors.push("grouping.defaultGroup must be a non-empty string");
        } else if (g.defaultGroup.includes("/") || g.defaultGroup.includes("..")) {
          errors.push(`invalid grouping.defaultGroup "${g.defaultGroup}"`);
        }
      }
      if (g.foundationCode !== undefined && g.foundationCode !== "" && g.foundationCode !== null && g.foundationCode !== false) {
        if (typeof g.foundationCode !== "string") {
          errors.push("grouping.foundationCode must be a string, empty string, null, or false");
        } else {
          const code = normalizeGroupCode(g.foundationCode);
          if (code.length < 2 || code.length > 8) {
            errors.push(`invalid grouping.foundationCode "${g.foundationCode}" (must be 2-8 alphanumeric characters)`);
          }
        }
      }
    }
  }

  if (rawConfig.groups !== undefined) {
    if (typeof rawConfig.groups !== "object" || rawConfig.groups === null || Array.isArray(rawConfig.groups)) {
      errors.push("groups must be an object");
    } else {
      const seenCodes = new Map();
      const rawFoundationCode = rawConfig.grouping?.foundationCode;
      const foundationCode =
        rawFoundationCode === "" || rawFoundationCode === null || rawFoundationCode === false
          ? ""
          : normalizeGroupCode(rawFoundationCode || DEFAULT_GROUPING_CONFIG.foundationCode);
      if (foundationCode) {
        seenCodes.set(foundationCode, "grouping.foundationCode");
      }

      for (const [rawKey, rawDef] of Object.entries(rawConfig.groups)) {
        if (rawKey.includes("/") || rawKey.includes("\\") || rawKey.includes("..")) {
          errors.push(`invalid group key "${rawKey}" (must be a single slug without "/" or "..")`);
          continue;
        }
        let key;
        try {
          key = normalizeGroupName(rawKey);
        } catch (err) {
          errors.push(err.message);
          continue;
        }
        if (!key) {
          errors.push(`invalid empty group key "${rawKey}"`);
          continue;
        }

        let explicitCode = null;
        if (typeof rawDef === "string") {
          explicitCode = rawDef;
        } else if (rawDef && typeof rawDef === "object" && !Array.isArray(rawDef)) {
          if (rawDef.code !== undefined) {
            explicitCode = rawDef.code;
          }
          if (rawDef.aliases !== undefined && !Array.isArray(rawDef.aliases)) {
            errors.push(`groups.${key}.aliases must be an array`);
          }
          if (rawDef.routePrefixes !== undefined && !Array.isArray(rawDef.routePrefixes)) {
            errors.push(`groups.${key}.routePrefixes must be an array`);
          }
          if (rawDef.paths !== undefined && !Array.isArray(rawDef.paths)) {
            errors.push(`groups.${key}.paths must be an array`);
          }
        } else {
          errors.push(`groups.${key} must be a code string or an object`);
          continue;
        }

        if (explicitCode !== null) {
          const code = normalizeGroupCode(explicitCode);
          if (code.length < 2 || code.length > 8) {
            errors.push(`invalid group code "${explicitCode}" for "${key}" (must be 2-8 alphanumeric characters)`);
          } else if (seenCodes.has(code)) {
            errors.push(`duplicate group code "${code}" used by both "${seenCodes.get(code)}" and "${key}"`);
          } else {
            seenCodes.set(code, key);
          }
        }
      }
    }
  }

  return errors;
}

export function isGroupingExplicitlyActive(projectConfig) {
  const { grouping, groups } = normalizeGroupsConfig(projectConfig);
  if (grouping.mode === "disabled") {
    return false;
  }
  if (grouping.mode === "enabled") {
    return true;
  }
  return groups.size >= grouping.minGroupsToActivate;
}

export function resolveGroupMeta(projectConfig, rawGroupName) {
  const { grouping, groups, byAlias, byCode } = normalizeGroupsConfig(projectConfig);
  const rawStr = String(rawGroupName ?? "").trim();
  const slug = normalizeGroupName(rawStr);
  if (!slug) {
    return { group: "", groupCode: "", label: "", scope: "" };
  }
  if (slug === "foundation" || slug === "foundations") {
    return {
      group: "foundation",
      groupCode: grouping.foundationCode || "",
      label: "Foundations",
      scope: "",
    };
  }

  const mappedKey = byAlias.get(slug) || byCode.get(normalizeGroupCode(rawStr)) || "";
  if (mappedKey && groups.has(mappedKey)) {
    const def = groups.get(mappedKey);
    return {
      group: def.key,
      groupCode: def.code,
      label: def.label,
      scope: def.scope || "",
    };
  }

  const usedCodes = new Set(Array.from(groups.values(), (g) => g.code));
  if (grouping.foundationCode) {
    usedCodes.add(grouping.foundationCode);
  }
  return {
    group: slug,
    groupCode: deriveGroupCode(slug, usedCodes),
    label: toGroupLabel(slug),
    scope: "",
  };
}

export function resolveGroupedPrefix(projectConfig, { basePrefix = "", group = "", isFoundation = false, forceGrouped = false } = {}) {
  const prefixBase = String(basePrefix || "").trim().toUpperCase();
  const { grouping } = normalizeGroupsConfig(projectConfig);

  if (grouping.mode === "disabled") {
    return {
      prefix: prefixBase,
      group: isFoundation ? "foundation" : "",
      groupCode: "",
      scope: "",
    };
  }

  if (isFoundation) {
    const active = Boolean(grouping.foundationCode) && (forceGrouped || isGroupingExplicitlyActive(projectConfig));
    return {
      prefix: active && prefixBase ? `${prefixBase}-${grouping.foundationCode}` : prefixBase,
      group: "foundation",
      groupCode: active ? grouping.foundationCode : "",
      scope: "",
    };
  }

  if (group && String(group).trim()) {
    const meta = resolveGroupMeta(projectConfig, group);
    return {
      prefix: meta.groupCode && prefixBase ? `${prefixBase}-${meta.groupCode}` : prefixBase,
      group: meta.group,
      groupCode: meta.groupCode,
      scope: meta.scope,
    };
  }

  return {
    prefix: prefixBase,
    group: "",
    groupCode: "",
    scope: "",
  };
}

export function getEffectiveAllowedScopes(projectConfig) {
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    const s = normalizeScope(raw);
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  };
  if (Array.isArray(projectConfig?.bdd?.scopes)) {
    for (const s of projectConfig.bdd.scopes) {
      add(s);
    }
  }
  const { groups } = normalizeGroupsConfig(projectConfig);
  for (const g of groups.values()) {
    if (g.scope) {
      add(g.scope);
    }
  }
  return out;
}

export function parseGroupsFlag(raw) {
  const text = String(raw ?? "").trim();
  if (!text) {
    return null;
  }
  const entries = text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (entries.length === 0) {
    return null;
  }

  const out = {};
  const usedCodes = new Set();
  const rawNames = [];

  for (const entry of entries) {
    const colonIdx = entry.indexOf(":");
    const rawName = colonIdx === -1 ? entry : entry.slice(0, colonIdx);
    const rawCode = colonIdx === -1 ? "" : entry.slice(colonIdx + 1);
    const name = normalizeGroupName(rawName);
    if (!name) {
      throw new Error(`Invalid group entry "${entry}". Use format "admin,customer,web" or "admin:ADM,customer:CUS".`);
    }
    if (Object.hasOwn(out, name)) {
      throw new Error(`Duplicate group name "${name}" in --groups.`);
    }
    if (rawCode) {
      const code = normalizeGroupCode(rawCode);
      if (code.length < 2 || code.length > 8) {
        throw new Error(`Invalid group code "${rawCode}" for "${name}" (must be 2-8 alphanumeric characters).`);
      }
      if (usedCodes.has(code)) {
        throw new Error(`Duplicate group code "${code}" in --groups.`);
      }
      usedCodes.add(code);
      out[name] = code;
    } else {
      out[name] = "";
    }
    rawNames.push(name);
  }

  for (const name of rawNames) {
    if (!out[name]) {
      const code = deriveGroupCode(name, usedCodes);
      usedCodes.add(code);
      out[name] = code;
    }
  }

  return out;
}

function toSlugLocal(raw) {
  return (
    String(raw || "")
      .replace(/([a-z])([A-Z])/g, "$1-$2")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "general"
  );
}

function extractRouteSegments(routePath) {
  const raw = String(routePath || "")
    .split("/")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !isDynamicSegment(s));

  let startIdx = 0;
  while (startIdx < raw.length && TRANSPORT_SEGMENT_RE.test(raw[startIdx])) {
    startIdx += 1;
  }
  const meaningful = raw.slice(startIdx).map((s) => toSlugLocal(s)).filter(Boolean);
  return {
    firstSeg: meaningful[0] || "",
    restSegs: meaningful.slice(1),
  };
}

function extractPathTokens(filePath) {
  const relDir = dirname(String(filePath || "").replaceAll("\\", "/"));
  if (!relDir || relDir === ".") {
    return { tokens: [], parenGroup: "" };
  }
  const parts = relDir.split("/").filter(Boolean);
  const tokens = [];
  let parenGroup = "";
  for (const part of parts) {
    const parenMatch = /^\(([^)]+)\)$/.exec(part);
    if (parenMatch) {
      const cleanParen = toSlugLocal(parenMatch[1]);
      if (cleanParen && !IGNORED_PAREN_GROUPS.has(cleanParen)) {
        tokens.push(cleanParen);
        if (!parenGroup) {
          parenGroup = cleanParen;
        }
      }
      continue;
    }
    if (part.startsWith("@") || isDynamicSegment(part)) {
      continue;
    }
    const clean = toSlugLocal(part);
    if (clean) {
      tokens.push(clean);
    }
  }
  return { tokens, parenGroup };
}

function routeMatchesPrefix(routePath, prefix) {
  const normRoute = String(routePath || "/").replace(/\/+$/, "") || "/";
  const normPrefix = String(prefix || "/").replace(/\/+$/, "") || "/";
  if (normPrefix === "/") {
    return normRoute === "/";
  }
  return normRoute === normPrefix || normRoute.startsWith(`${normPrefix}/`);
}

export function matchFileToConfiguredGroup(filePath, projectConfig) {
  const { groups, byAlias } = normalizeGroupsConfig(projectConfig);
  const rel = String(filePath || "").replaceAll("\\", "/");

  if (groups.size > 0) {
    for (const def of groups.values()) {
      if (def.paths.length > 0 && matchesPathPatterns(rel, def.paths)) {
        return def.key;
      }
    }
    const { tokens } = extractPathTokens(rel);
    for (const tok of tokens) {
      if (byAlias.has(tok)) {
        return byAlias.get(tok);
      }
    }
  }

  const ws = resolveWorkspaceForPath(projectConfig, rel);
  if (ws?.name) {
    try {
      const wsKey = normalizeGroupName(ws.name);
      if (wsKey) {
        return byAlias.get(wsKey) || wsKey;
      }
    } catch {
      // ignore invalid workspace key
    }
  }

  return "";
}

export function classifyDiscoveredRoutes(routes, projectConfig) {
  const { grouping, groups, byAlias, fallbackGroup } = normalizeGroupsConfig(projectConfig);
  if (grouping.mode === "disabled") {
    return {
      active: false,
      detectedGroups: [],
      routeAssignments: new Map(),
      groupsMeta: new Map(),
    };
  }

  const routeInfo = [];
  const prefixChildren = new Map();

  for (const r of routes) {
    const relFile = String(r.file || "").replaceAll("\\", "/");
    const routePath = String(r.route || "/");
    const { firstSeg, restSegs } = extractRouteSegments(routePath);
    const { tokens, parenGroup } = extractPathTokens(relFile);

    let explicitGroup = "";
    let matchedRoutePrefix = false;

    // 1. Explicit user-configured paths (strictly opt-in)
    for (const def of groups.values()) {
      if (def.paths.length > 0 && matchesPathPatterns(relFile, def.paths)) {
        explicitGroup = def.key;
        break;
      }
    }

    // 2. Explicit user-configured routePrefixes
    if (!explicitGroup) {
      for (const def of groups.values()) {
        if (def.routePrefixes.length > 0 && def.routePrefixes.some((p) => routeMatchesPrefix(routePath, p))) {
          explicitGroup = def.key;
          matchedRoutePrefix = true;
          break;
        }
      }
    }

    // 3. Configured group key/alias in first meaningful route segment
    if (!explicitGroup && firstSeg && byAlias.has(firstSeg)) {
      explicitGroup = byAlias.get(firstSeg);
      matchedRoutePrefix = true;
    }

    // 4. Configured group key/alias in generic file directory tokens
    if (!explicitGroup) {
      for (const tok of tokens) {
        if (byAlias.has(tok)) {
          explicitGroup = byAlias.get(tok);
          break;
        }
      }
    }

    // 5. Monorepo workspace key match
    let workspaceGroup = "";
    if (!explicitGroup) {
      const ws = resolveWorkspaceForPath(projectConfig, relFile);
      if (ws?.name) {
        try {
          const wsKey = normalizeGroupName(ws.name);
          if (wsKey) workspaceGroup = wsKey;
        } catch {
          // ignore
        }
      }
    }

    if (firstSeg && restSegs.length > 0) {
      if (!prefixChildren.has(firstSeg)) {
        prefixChildren.set(firstSeg, new Set());
      }
      prefixChildren.get(firstSeg).add(restSegs[0]);
    }

    routeInfo.push({
      routeObj: r,
      key: `${r.kind}:${routePath}`,
      firstSeg,
      restSegs,
      parenGroup,
      explicitGroup,
      matchedRoutePrefix,
      workspaceGroup,
    });
  }

  // Pass B: auto-promote unconfigured groups from generic route & path signals
  const promotedPrefixes = new Set();
  for (const [seg, children] of prefixChildren.entries()) {
    if (CONTENT_NON_GROUP_PREFIXES.has(seg)) {
      continue;
    }
    if (KNOWN_AREA_PREFIXES.has(seg) || children.size >= 2) {
      promotedPrefixes.add(seg);
    }
  }

  // Pass C: assign group + domain slug for each route
  const routeAssignments = new Map();
  const distinctGroups = new Set();
  if (grouping.mode === "enabled") {
    for (const k of groups.keys()) {
      distinctGroups.add(k);
    }
  }

  for (const info of routeInfo) {
    let assignedGroup = info.explicitGroup || info.workspaceGroup || "";
    let stripFirstSeg = info.matchedRoutePrefix;

    if (!assignedGroup && info.firstSeg && promotedPrefixes.has(info.firstSeg)) {
      assignedGroup = info.firstSeg;
      stripFirstSeg = true;
    }
    if (!assignedGroup && info.parenGroup && !CONTENT_NON_GROUP_PREFIXES.has(info.parenGroup)) {
      assignedGroup = info.parenGroup;
    }
    if (!assignedGroup) {
      assignedGroup = fallbackGroup;
    }

    distinctGroups.add(assignedGroup);

    let domainSlug = "general";
    if (stripFirstSeg) {
      domainSlug = info.restSegs[0] || "general";
    } else if (info.firstSeg && info.firstSeg !== assignedGroup) {
      domainSlug = info.firstSeg;
    } else if (info.restSegs[0]) {
      domainSlug = info.restSegs[0];
    }

    routeAssignments.set(info.key, {
      group: assignedGroup,
      domainSlug: toSlugLocal(domainSlug),
    });
  }

  // Pass D: activation gate (landing-page bypass)
  const active =
    grouping.mode === "enabled" || distinctGroups.size >= grouping.minGroupsToActivate;

  if (!active) {
    return {
      active: false,
      detectedGroups: [],
      routeAssignments: new Map(),
      groupsMeta: new Map(),
    };
  }

  const sortedGroups = Array.from(distinctGroups).sort((a, b) => a.localeCompare(b));
  const usedCodes = new Set(grouping.foundationCode ? [grouping.foundationCode] : []);
  const groupsMeta = new Map();

  // Populate configured groups first so they keep their exact configured codes
  for (const gName of sortedGroups) {
    if (groups.has(gName)) {
      const def = groups.get(gName);
      usedCodes.add(def.code);
      groupsMeta.set(gName, {
        group: def.key,
        groupCode: def.code,
        label: def.label,
        scope: def.scope || "",
      });
    }
  }
  // Then assign collision-free derived codes to any auto-detected groups
  for (const gName of sortedGroups) {
    if (groupsMeta.has(gName)) {
      continue;
    }
    const code = deriveGroupCode(gName, usedCodes);
    usedCodes.add(code);
    groupsMeta.set(gName, {
      group: gName,
      groupCode: code,
      label: toGroupLabel(gName),
      scope: "",
    });
  }

  return {
    active: true,
    detectedGroups: sortedGroups,
    routeAssignments,
    groupsMeta,
  };
}
