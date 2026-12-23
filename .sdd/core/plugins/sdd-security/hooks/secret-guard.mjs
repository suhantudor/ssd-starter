import { readFileSync } from "node:fs";

const SECRET_PATTERNS = [
  {
    label: "private key PEM header",
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  {
    label: "AWS access key ID",
    regex: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    label: "GitHub personal access token",
    regex: /\bghp_[A-Za-z0-9]{36}\b/,
  },
  {
    label: "Stripe live secret key",
    regex: /\bsk_live_[A-Za-z0-9]{16,}\b/,
  },
];

function readStdinJson() {
  try {
    const raw = readFileSync(0, "utf8").trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function extractTargetPath(args) {
  if (!args || typeof args !== "object") return "";
  return String(args.Path || args.TargetFile || args.path || args.file_path || "");
}

function extractWrittenContent(args) {
  if (!args || typeof args !== "object") return "";
  const parts = [];
  for (const key of ["Content", "content", "Replacement", "new_string", "CodeContent", "ReplacementContent"]) {
    if (typeof args[key] === "string") {
      parts.push(args[key]);
    }
  }
  if (Array.isArray(args.Edits)) {
    for (const edit of args.Edits) {
      if (edit && typeof edit.Replacement === "string") {
        parts.push(edit.Replacement);
      }
    }
  }
  return parts.join("\n");
}

function main() {
  const input = readStdinJson();
  const args = input?.toolCall?.args;
  const targetPath = extractTargetPath(args).toLowerCase();

  if (targetPath.endsWith(".example") || targetPath.endsWith(".sample")) {
    process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
    return;
  }

  const content = extractWrittenContent(args);
  if (content) {
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.regex.test(content)) {
        process.stdout.write(
          `${JSON.stringify({
            decision: "deny",
            reason: `SDD Security secret guard blocked write containing a potential hardcoded ${pattern.label}. Store secrets in environment variables or a secret manager instead.`,
          })}\n`,
        );
        return;
      }
    }
  }

  process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
}

main();
