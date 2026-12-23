import { existsSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";

function readJsonOrNull(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function emptyResult() {
  return {
    hasResults: false,
    executedScenarios: 0,
    passedScenarios: null,
    failedScenarios: null,
    skippedScenarios: null,
    executedTitles: [],
  };
}

function collectPlaywrightSpecs(suites, parentFile, parentTags, out) {
  if (!Array.isArray(suites)) {
    return;
  }

  for (const suite of suites) {
    const suiteFile = suite.file || parentFile || "";
    const suiteTags = Array.isArray(suite.tags) ? [...parentTags, ...suite.tags] : parentTags;

    if (Array.isArray(suite.specs)) {
      for (const spec of suite.specs) {
        const specTags = Array.from(new Set([...suiteTags, ...(Array.isArray(spec.tags) ? spec.tags : [])]));
        out.push({
          title: String(spec.title || ""),
          file: String(spec.file || suiteFile || ""),
          tags: specTags,
          ok: spec.ok,
          tests: Array.isArray(spec.tests) ? spec.tests : [],
        });
      }
    }

    if (Array.isArray(suite.suites)) {
      collectPlaywrightSpecs(suite.suites, suiteFile, suiteTags, out);
    }
  }
}

export function parseCucumberJsonResults(features, specId, specDir, empty = emptyResult()) {
  if (!Array.isArray(features)) {
    return empty;
  }

  const specFolderName = specDir ? basename(specDir) : "";
  const specTag = specId ? `@spec:${specId}` : "";
  const matching = [];

  for (const feature of features) {
    if (!feature || typeof feature !== "object") {
      continue;
    }
    const uri = String(feature.uri || "");
    const featureTags = Array.isArray(feature.tags) ? feature.tags.map((t) => String(t?.name || "")) : [];
    const elements = Array.isArray(feature.elements) ? feature.elements : [];

    for (const el of elements) {
      if (!el || el.type === "background") {
        continue;
      }
      const elTags = Array.isArray(el.tags) ? el.tags.map((t) => String(t?.name || "")) : [];
      const combinedTags = [...featureTags, ...elTags];
      const isMatch =
        (specTag && combinedTags.includes(specTag)) || (specFolderName && uri.includes(specFolderName));
      if (!isMatch) {
        continue;
      }
      matching.push(el);
    }
  }

  if (matching.length === 0) {
    return empty;
  }

  let passedScenarios = 0;
  let failedScenarios = 0;
  let skippedScenarios = 0;
  const executedTitles = [];

  for (const el of matching) {
    executedTitles.push(String(el.name || ""));
    const steps = Array.isArray(el.steps) ? el.steps : [];
    const statuses = steps.map((s) => String(s?.result?.status || "").toLowerCase()).filter(Boolean);

    if (statuses.some((s) => s === "failed" || s === "undefined" || s === "ambiguous")) {
      failedScenarios += 1;
    } else if (statuses.length === 0 || statuses.every((s) => s === "skipped" || s === "pending")) {
      skippedScenarios += 1;
    } else {
      passedScenarios += 1;
    }
  }

  return {
    hasResults: true,
    executedScenarios: matching.length,
    passedScenarios,
    failedScenarios,
    skippedScenarios,
    executedTitles,
  };
}

function parsePlaywrightJsonSuites(data, specId, specDir, empty = emptyResult()) {
  if (!data || !Array.isArray(data.suites)) {
    return empty;
  }

  const allSpecs = [];
  collectPlaywrightSpecs(data.suites, "", [], allSpecs);

  const specFolderName = specDir ? basename(specDir) : "";
  const specTag = specId ? `@spec:${specId}` : "";

  const matching = allSpecs.filter((item) => {
    if (specTag && (item.tags.includes(specTag) || item.title.includes(specTag))) {
      return true;
    }
    if (specFolderName && item.file.includes(specFolderName)) {
      return true;
    }
    return false;
  });

  if (matching.length === 0) {
    return empty;
  }

  let passedScenarios = 0;
  let failedScenarios = 0;
  let skippedScenarios = 0;
  const executedTitles = [];

  for (const item of matching) {
    executedTitles.push(item.title);
    const statuses = [];
    for (const testItem of item.tests) {
      const results = Array.isArray(testItem.results) ? testItem.results : [];
      const lastResult = results.at(-1);
      if (lastResult?.status) {
        statuses.push(String(lastResult.status));
      } else if (testItem.status) {
        statuses.push(String(testItem.status));
      }
    }

    if (statuses.some((s) => s === "failed" || s === "timedOut" || s === "interrupted")) {
      failedScenarios += 1;
    } else if (statuses.length > 0 && statuses.every((s) => s === "skipped")) {
      skippedScenarios += 1;
    } else if (statuses.some((s) => s === "passed" || s === "expected") || item.ok === true) {
      passedScenarios += 1;
    } else {
      skippedScenarios += 1;
    }
  }

  return {
    hasResults: true,
    executedScenarios: matching.length,
    passedScenarios,
    failedScenarios,
    skippedScenarios,
    executedTitles,
  };
}

function matchesSpecText(haystack, specId, specFolderName) {
  if (!haystack) {
    return false;
  }
  const text = String(haystack);
  if (specId && (text.includes(`@spec:${specId}`) || text.includes(specId))) {
    return true;
  }
  if (specFolderName && text.includes(specFolderName)) {
    return true;
  }
  return false;
}

export function parseCtrfResults(data, specId, specDir, empty = emptyResult()) {
  const tests = data?.results?.tests;
  if (!Array.isArray(tests)) {
    return empty;
  }

  const specFolderName = specDir ? basename(specDir) : "";
  const matching = tests.filter((t) => {
    if (!t || typeof t !== "object") {
      return false;
    }
    const tags = Array.isArray(t.tags) ? t.tags.join(" ") : "";
    const blob = [t.name, t.suite, t.filePath, tags].filter(Boolean).join(" ");
    return matchesSpecText(blob, specId, specFolderName);
  });

  if (matching.length === 0) {
    return empty;
  }

  let passedScenarios = 0;
  let failedScenarios = 0;
  let skippedScenarios = 0;
  const executedTitles = [];

  for (const t of matching) {
    executedTitles.push(String(t.name || ""));
    const status = String(t.status || "").toLowerCase();
    if (status === "passed") {
      passedScenarios += 1;
    } else if (status === "failed" || status === "broken") {
      failedScenarios += 1;
    } else {
      skippedScenarios += 1;
    }
  }

  return {
    hasResults: true,
    executedScenarios: matching.length,
    passedScenarios,
    failedScenarios,
    skippedScenarios,
    executedTitles,
  };
}

function decodeXmlAttr(value) {
  return String(value || "")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function extractXmlAttr(attrText, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i");
  const m = re.exec(attrText);
  return m ? decodeXmlAttr(m[2] ?? m[3] ?? "") : "";
}

export function parseJunitXmlResults(xmlText, specId, specDir, empty = emptyResult()) {
  if (typeof xmlText !== "string" || !xmlText.includes("<testcase")) {
    return empty;
  }

  const specFolderName = specDir ? basename(specDir) : "";
  const tcRe = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/gi;
  let passedScenarios = 0;
  let failedScenarios = 0;
  let skippedScenarios = 0;
  const executedTitles = [];

  let match = tcRe.exec(xmlText);
  while (match !== null) {
    const attrs = match[1] || "";
    const body = match[2] || "";
    const name = extractXmlAttr(attrs, "name");
    const classname = extractXmlAttr(attrs, "classname");
    const file = extractXmlAttr(attrs, "file");
    const blob = [name, classname, file, body].join(" ");
    if (matchesSpecText(blob, specId, specFolderName)) {
      executedTitles.push(name || classname);
      if (/<(?:failure|error)\b/i.test(body)) {
        failedScenarios += 1;
      } else if (/<skipped\b/i.test(body)) {
        skippedScenarios += 1;
      } else {
        passedScenarios += 1;
      }
    }
    match = tcRe.exec(xmlText);
  }

  if (executedTitles.length === 0) {
    return empty;
  }

  return {
    hasResults: true,
    executedScenarios: executedTitles.length,
    passedScenarios,
    failedScenarios,
    skippedScenarios,
    executedTitles,
  };
}

export function parseTapResults(tapText, specId, specDir, empty = emptyResult()) {
  if (typeof tapText !== "string") {
    return empty;
  }
  const specFolderName = specDir ? basename(specDir) : "";
  const lineRe = /^(ok|not ok)\s+\d*\s*(?:-\s*)?(.*)$/i;
  let passedScenarios = 0;
  let failedScenarios = 0;
  let skippedScenarios = 0;
  const executedTitles = [];

  for (const rawLine of tapText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    const m = lineRe.exec(trimmed);
    if (!m) {
      continue;
    }
    const status = m[1].toLowerCase();
    const desc = m[2].trim();
    if (!matchesSpecText(desc, specId, specFolderName)) {
      continue;
    }
    executedTitles.push(desc);
    if (/#\s*(?:skip|todo)\b/i.test(desc)) {
      skippedScenarios += 1;
    } else if (status === "ok") {
      passedScenarios += 1;
    } else {
      failedScenarios += 1;
    }
  }

  if (executedTitles.length === 0) {
    return empty;
  }

  return {
    hasResults: true,
    executedScenarios: executedTitles.length,
    passedScenarios,
    failedScenarios,
    skippedScenarios,
    executedTitles,
  };
}

export function parseGoTestJsonResults(ndjsonText, specId, specDir, empty = emptyResult()) {
  if (typeof ndjsonText !== "string" || !ndjsonText.includes('"Action"')) {
    return empty;
  }
  const specFolderName = specDir ? basename(specDir) : "";
  let passedScenarios = 0;
  let failedScenarios = 0;
  let skippedScenarios = 0;
  const executedTitles = [];

  for (const rawLine of ndjsonText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith("{")) {
      continue;
    }
    let event;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!event || typeof event.Test !== "string" || !event.Test) {
      continue;
    }
    const action = String(event.Action || "").toLowerCase();
    if (action !== "pass" && action !== "fail" && action !== "skip") {
      continue;
    }
    const blob = `${event.Package || ""} ${event.Test}`;
    if (!matchesSpecText(blob, specId, specFolderName)) {
      continue;
    }
    executedTitles.push(event.Test);
    if (action === "pass") {
      passedScenarios += 1;
    } else if (action === "fail") {
      failedScenarios += 1;
    } else {
      skippedScenarios += 1;
    }
  }

  if (executedTitles.length === 0) {
    return empty;
  }

  return {
    hasResults: true,
    executedScenarios: executedTitles.length,
    passedScenarios,
    failedScenarios,
    skippedScenarios,
    executedTitles,
  };
}

function parseSingleResultFile(filePath, specId, specDir) {
  const empty = emptyResult();
  if (!existsSync(filePath)) {
    return empty;
  }
  const raw = readFileSync(filePath, "utf8");
  const trimmed = raw.trim();
  if (!trimmed) {
    return empty;
  }

  const lower = filePath.toLowerCase();
  if (lower.endsWith(".xml") || trimmed.startsWith("<")) {
    return parseJunitXmlResults(trimmed, specId, specDir, empty);
  }
  if (lower.endsWith(".tap") || /^TAP version\s+\d+/i.test(trimmed)) {
    return parseTapResults(trimmed, specId, specDir, empty);
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const parsed = readJsonOrNull(filePath);
    if (parsed !== null) {
      if (Array.isArray(parsed)) {
        return parseCucumberJsonResults(parsed, specId, specDir, empty);
      }
      if (parsed?.results && Array.isArray(parsed.results.tests)) {
        return parseCtrfResults(parsed, specId, specDir, empty);
      }
      if (Array.isArray(parsed.suites)) {
        return parsePlaywrightJsonSuites(parsed, specId, specDir, empty);
      }
    }
    // NDJSON fallback (go test -json)
    return parseGoTestJsonResults(trimmed, specId, specDir, empty);
  }

  return parseTapResults(trimmed, specId, specDir, empty);
}

export function collectConfiguredResultFiles(projectConfig) {
  const files = new Set();
  const bdd = projectConfig?.bdd || {};
  if (typeof bdd.resultsFile === "string" && bdd.resultsFile.trim()) {
    files.add(bdd.resultsFile.trim());
  }
  if (Array.isArray(bdd.resultsFiles)) {
    for (const f of bdd.resultsFiles) {
      if (typeof f === "string" && f.trim()) {
        files.add(f.trim());
      }
    }
  }
  if (Array.isArray(bdd.adapters)) {
    for (const adapter of bdd.adapters) {
      if (adapter && typeof adapter.resultsFile === "string" && adapter.resultsFile.trim()) {
        files.add(adapter.resultsFile.trim());
      }
    }
  }
  if (files.size === 0) {
    files.add(".sdd/.cache/last-results.json");
  }
  return Array.from(files);
}

export function parseTestResults(workspaceDir, projectConfig, specId, specDir) {
  const candidateFiles = collectConfiguredResultFiles(projectConfig);
  const aggregate = {
    hasResults: false,
    executedScenarios: 0,
    passedScenarios: 0,
    failedScenarios: 0,
    skippedScenarios: 0,
    executedTitles: [],
  };

  for (const rel of candidateFiles) {
    const abs = resolve(workspaceDir, rel);
    const partial = parseSingleResultFile(abs, specId, specDir);
    if (!partial.hasResults) {
      continue;
    }
    aggregate.hasResults = true;
    aggregate.executedScenarios += partial.executedScenarios;
    aggregate.passedScenarios += partial.passedScenarios ?? 0;
    aggregate.failedScenarios += partial.failedScenarios ?? 0;
    aggregate.skippedScenarios += partial.skippedScenarios ?? 0;
    aggregate.executedTitles.push(...partial.executedTitles);
  }

  if (!aggregate.hasResults) {
    return emptyResult();
  }
  return aggregate;
}
