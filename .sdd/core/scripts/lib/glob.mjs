function hasGlobMeta(pattern) {
  return /[*?[\]]/.test(pattern);
}

function escapeRegExpChar(ch) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Convert a glob pattern (supporting `*`, `**`, `?`, and `[...]`) into a RegExp.
 * Paths are expected to be normalized with forward slashes (`/`).
 */
export function globToRegExp(rawPattern) {
  const pattern = String(rawPattern || "").replaceAll("\\", "/").replace(/^\.?\//, "");
  let regex = "^";
  let i = 0;

  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          regex += "(?:.*/)?";
          i += 3;
          continue;
        }
        regex += ".*";
        i += 2;
        continue;
      }
      regex += "[^/]*";
      i += 1;
      continue;
    }

    if (ch === "?") {
      regex += "[^/]";
      i += 1;
      continue;
    }

    if (ch === "[") {
      const closeIdx = pattern.indexOf("]", i + 1);
      if (closeIdx !== -1) {
        let body = pattern.slice(i + 1, closeIdx);
        if (body.startsWith("!")) {
          body = `^${body.slice(1)}`;
        }
        regex += `[${body}]`;
        i = closeIdx + 1;
        continue;
      }
    }

    regex += escapeRegExpChar(ch);
    i += 1;
  }

  regex += "$";
  return new RegExp(regex);
}

function matchSinglePattern(relPath, rawPattern) {
  const clean = String(rawPattern || "").replaceAll("\\", "/").replace(/^\.\//, "");
  if (!clean) {
    return false;
  }
  if (!hasGlobMeta(clean)) {
    if (clean.endsWith("/")) {
      return relPath === clean.slice(0, -1) || relPath.startsWith(clean);
    }
    return relPath === clean || relPath.startsWith(`${clean}/`);
  }
  try {
    return globToRegExp(clean).test(relPath);
  } catch {
    return false;
  }
}

/**
 * Evaluate a list of path patterns against a normalized relative path.
 * Supports plain directory/file prefixes, globs (`*`, `**`, `?`, `[...]`),
 * and sequential `!` negation rules (e.g., `["src/**", "!src/**\/*.test.ts"]`).
 */
export function matchesPathPatterns(rawRelPath, patterns) {
  const relPath = String(rawRelPath || "").replaceAll("\\", "/").replace(/^\.\//, "");
  if (!relPath || !Array.isArray(patterns) || patterns.length === 0) {
    return false;
  }

  let matched = false;
  for (const raw of patterns) {
    const token = String(raw || "").trim();
    if (!token) {
      continue;
    }
    if (token.startsWith("!")) {
      const negated = token.slice(1).trim();
      if (negated && matchSinglePattern(relPath, negated)) {
        matched = false;
      }
    } else if (matchSinglePattern(relPath, token)) {
      matched = true;
    }
  }
  return matched;
}
