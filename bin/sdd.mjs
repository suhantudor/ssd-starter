#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const argv = process.argv.slice(2);
const command = argv[0];

function extractTargetDir(args) {
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--dir" && args[i + 1]) {
      return resolve(args[i + 1]);
    }
  }
  return process.cwd();
}

function runScript(scriptPath, args) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    stdio: "inherit",
    cwd: process.cwd(),
  });
  if (result.error) {
    process.stderr.write(`${result.error.message}\n`);
    process.exit(1);
  }
  process.exit(result.status ?? 0);
}

if (command === "init") {
  runScript(join(ROOT, ".sdd", "core", "installer", "init.mjs"), argv.slice(1));
} else if (command === "upgrade-core") {
  runScript(join(ROOT, ".sdd", "core", "installer", "init.mjs"), ["--upgrade-core", ...argv.slice(1)]);
} else {
  const forwardArgs = !command ? ["help"] : argv;
  const targetDir = extractTargetDir(forwardArgs);
  const localSdd = join(targetDir, ".sdd", "core", "scripts", "sdd.mjs");
  const fallbackSdd = join(ROOT, ".sdd", "core", "scripts", "sdd.mjs");
  const scriptPath = existsSync(localSdd) ? localSdd : fallbackSdd;
  runScript(scriptPath, forwardArgs);
}
