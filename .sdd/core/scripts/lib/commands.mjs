export const COMMAND_GROUPS = [
  {
    title: "Installer & Core Maintenance",
    commands: [
      {
        name: "init",
        runner: "npx github:suhantudor/ssd-starter init",
        usage:
          "npx github:suhantudor/ssd-starter init [--dir <path>] [--lang <list>] [--adapter <name>] [--prefix <PREFIX>] [--groups <list>] [--foundation-code <CODE>] [--plugins <list>] [--mode advisory|strict] [--foundations <list|all> | --no-foundations] [--discover] [--no-pkg-script] [--interactive] [--force]",
        summary:
          'Install sdd-kit into a repository, auto-detect stack/adapter/prefix, scaffold .sdd/ (including default foundation specs), and add "sdd" to package.json.',
        examples: [
          "npx github:suhantudor/ssd-starter init",
          "npx github:suhantudor/ssd-starter init --prefix APP --discover",
          "npx github:suhantudor/ssd-starter init --interactive",
        ],
      },
      {
        name: "upgrade-core",
        runner: "npx github:suhantudor/ssd-starter upgrade-core",
        usage: "npx github:suhantudor/ssd-starter upgrade-core [--dir <path>]",
        summary: "Replace .sdd/core/ and refresh .agent/plugins.json without touching .sdd/project/.",
        examples: ["npx github:suhantudor/ssd-starter upgrade-core"],
      },
      {
        name: "upgrade",
        runner: "sdd upgrade",
        usage: "sdd upgrade [--dir <path>]",
        summary: "Check config.json schemaVersion and print core upgrade instructions.",
        examples: ["node .sdd/core/scripts/sdd.mjs upgrade"],
      },
      {
        name: "doctor",
        runner: "sdd doctor",
        usage: "sdd doctor [--json]",
        summary: "Validate config.json, budget.json, constitution.md, plugins.json, hooks.json, mcp_config.json, workflows, plugins, and spec drift.",
        examples: ["node .sdd/core/scripts/sdd.mjs doctor"],
      },
    ],
  },
  {
    title: "Brownfield Discovery",
    commands: [
      {
        name: "discover",
        runner: "sdd discover",
        usage: "sdd discover [--scan | --scaffold | --enrich | --diff] [--spec <ID>] [--force] [--json]",
        summary:
          "Scan an existing codebase into foundation specs (001-005) and domain specs (006+), scaffold baseline specs under .sdd/project/specs/, emit sdd-architect enrichment briefs, or detect uncovered routes and foundation files.",
        flags: [
          "--scan       Static scan into .sdd/.cache/discovery-plan.json (default, $0 cost)",
          "--scaffold   Generate specs/<ID>-<slug>/ (state.json, spec.md, tasks.md, scenarios/) and context-map.md",
          "--enrich     Print per-spec source file briefs for sdd-architect enrichment",
          "--diff       Show newly added uncovered routes, uncovered foundation files, and suggested domains",
        ],
        examples: [
          "node .sdd/core/scripts/sdd.mjs discover --scan",
          "node .sdd/core/scripts/sdd.mjs discover --scaffold",
          "node .sdd/core/scripts/sdd.mjs discover --enrich --spec APP-001",
          "node .sdd/core/scripts/sdd.mjs discover --diff",
        ],
      },
    ],
  },
  {
    title: "Specs & Tasks",
    commands: [
      {
        name: "new",
        runner: "sdd new",
        usage: 'sdd new [<ID>] <slug> [--title "..."] [--budget <usd>] [--surfaces ...] [--template <name>] [--type feature|bugfix|hotfix|refactor|spike|chore|foundation] [--group <name>] [--domain <name>] [--owner <name>] [--tags a,b] [--workspace <name>]',
        summary:
          "Create a spec (auto-assigns <PREFIX>-001 or <PREFIX>-<CODE>-001 with --group when ID is omitted) under .sdd/project/specs/ with tasks.md and scenarios (supports --template environments|devops|database|backend|frontend).",
        examples: [
          "node .sdd/core/scripts/sdd.mjs new checkout --surfaces api,ui,flows",
          "node .sdd/core/scripts/sdd.mjs new orders --group admin --surfaces api,ui",
          'node .sdd/core/scripts/sdd.mjs new --template devops',
          'node .sdd/core/scripts/sdd.mjs new APP-001 checkout --type bugfix --domain billing',
        ],
      },
      {
        name: "archive",
        runner: "sdd archive",
        usage: "sdd archive <ID-or-dir> [--unarchive]",
        summary: "Move a completed spec between .sdd/project/specs/ and .sdd/project/archive/.",
        examples: [
          "node .sdd/core/scripts/sdd.mjs archive APP-001",
          "node .sdd/core/scripts/sdd.mjs archive APP-001 --unarchive",
        ],
      },
      {
        name: "task",
        runner: "sdd task",
        usage: "sdd task <list|add|start|done> [...]",
        summary: "Track atomic tasks inside a spec's tasks.md and attribute token spend to the active task.",
        subcommands: [
          "list [--spec <ID>] [--json]",
          "add [--type task|bugfix|feature|hotfix|refactor|spike|chore|docs] [--tag <TAG>] <title>",
          "start <T#> [--spec <ID>] [--conversation <id>]",
          "done [<T#>] [--spec <ID>]",
        ],
        examples: [
          'node .sdd/core/scripts/sdd.mjs task add --type task --tag API "Add checkout route"',
          'node .sdd/core/scripts/sdd.mjs task add --type bugfix --tag UI "Fix workspace symbol leak"',
          "node .sdd/core/scripts/sdd.mjs task start T1",
          "node .sdd/core/scripts/sdd.mjs task done T1",
        ],
      },
    ],
  },
  {
    title: "Spec Lifecycle & Verification",
    commands: [
      {
        name: "change",
        runner: "sdd change",
        usage: 'sdd change <ID-or-dir> --title "<summary>" [--reason "..."] [--type task|bugfix|feature|hotfix|refactor|spike|chore|docs]',
        summary: "Reopen a DONE spec into SPEC, append a numbered entry with a type to spec-changes.md, and preserve previousApprovedHash.",
        examples: [
          'node .sdd/core/scripts/sdd.mjs change APP-001 --title "Add refund flow"',
          'node .sdd/core/scripts/sdd.mjs change APP-001 --type bugfix --title "Fix currency rounding"',
        ],
      },
      {
        name: "approve",
        runner: "sdd approve",
        usage: "sdd approve [--spec <ID-or-dir>]",
        summary: "Run Clarify Gate (fails if [NEEDS CLARIFICATION] markers remain), set approved=true, and store SHA-256 approvedHash.",
        examples: ["node .sdd/core/scripts/sdd.mjs approve"],
      },
      {
        name: "phase",
        runner: "sdd phase",
        usage: "sdd phase <SPEC|SCENARIOS|TESTS|BUILD|VERIFY|DONE> [--spec <ID-or-dir>] [--run-checks] [--skip-verification]",
        summary: "Transition spec lifecycle phase and write verification.json on DONE.",
        examples: ["node .sdd/core/scripts/sdd.mjs phase DONE --run-checks"],
      },
      {
        name: "status",
        runner: "sdd status",
        usage: "sdd status [--spec <ID-or-dir>]",
        summary: "Show focused spec status, phase, routing tier, drift, tasks, scenarios, and spend.",
        examples: ["node .sdd/core/scripts/sdd.mjs status"],
      },
      {
        name: "audit",
        runner: "sdd audit",
        usage: "sdd audit [--spec <ID-or-dir>]",
        summary: "Validate Clarify Gate, scope/@spec tags, negative contracts, task completion, drift, and run coverage.",
        examples: ["node .sdd/core/scripts/sdd.mjs audit"],
      },
      {
        name: "verify",
        runner: "sdd verify",
        usage: "sdd verify [--spec <ID-or-dir> | --all] [--run-checks] [--json]",
        summary: "Write immutable verification.json snapshot (git commit, drift, scenario counts, optional verifyCommands).",
        examples: ["node .sdd/core/scripts/sdd.mjs verify --run-checks"],
      },
      {
        name: "pr-summary",
        runner: "sdd pr-summary",
        usage: "sdd pr-summary [--spec <ID-or-dir>]",
        summary: "Print a PR-ready Markdown summary for the focused or specified spec.",
        examples: ["node .sdd/core/scripts/sdd.mjs pr-summary"],
      },
    ],
  },
  {
    title: "Understanding & Navigation",
    commands: [
      {
        name: "explain",
        runner: "sdd explain",
        usage: "sdd explain [ID | /route | file] [--json]",
        summary: "Explain project overview, a spec, or reverse-lookup which spec owns a route or source file.",
        examples: [
          "node .sdd/core/scripts/sdd.mjs explain",
          "node .sdd/core/scripts/sdd.mjs explain APP-001",
          "node .sdd/core/scripts/sdd.mjs explain /api/plans",
        ],
      },
      {
        name: "tree",
        runner: "sdd tree",
        usage: "sdd tree [--budget] [--tasks] [--group <g>] [--flat] [--domain <d>] [--phase <p>] [--tag <t>] [--workspace <w>] [--include-archived] [--json]",
        summary: "Render ASCII tree of Project -> Foundations / Groups -> Specs -> Tasks with optional spend, checklist, and filters.",
        examples: ["node .sdd/core/scripts/sdd.mjs tree --budget --tasks"],
      },
      {
        name: "search",
        runner: "sdd search",
        usage: "sdd search <query> [--json]",
        summary: "Search specs, spec.md, and tasks.md for a keyword, ID, or route.",
        examples: ["node .sdd/core/scripts/sdd.mjs search checkout"],
      },
      {
        name: "coverage",
        runner: "sdd coverage",
        usage: "sdd coverage [--fail-under <pct>] [--include-spec-md] [--include-dev] [--json]",
        summary: "Audit discovered API/UI routes against scenarios/*.feature files.",
        examples: ["node .sdd/core/scripts/sdd.mjs coverage --fail-under 90"],
      },
      {
        name: "dashboard",
        runner: "sdd dashboard",
        usage: "sdd dashboard [--out <path> | --stdout]",
        summary: "Generate .sdd/project/dashboard.md with specs, route coverage, ad-hoc spend, and efficiency insights.",
        examples: ["node .sdd/core/scripts/sdd.mjs dashboard"],
      },
      {
        name: "ui",
        runner: "sdd ui",
        usage: "sdd ui [--port <n>] [--host <address>]",
        summary: "Start a local web dashboard (default http://127.0.0.1:4400) with specs, spec pages, daily spend, changes per day, budgets, dashboard name/logo settings, project lifecycle status, and spec development status.",
        examples: [
          "node .sdd/core/scripts/sdd.mjs ui",
          "node .sdd/core/scripts/sdd.mjs ui --port 4400",
        ],
      },
      {
        name: "context",
        runner: "sdd context",
        usage: "sdd context [--out <path> | --stdout]",
        summary: "Generate .sdd/project/context-map.md mapping specs, routes, schemas, services, and repositories.",
        examples: ["node .sdd/core/scripts/sdd.mjs context"],
      },
    ],
  },
  {
    title: "Budgets & Spend Tracking",
    commands: [
      {
        name: "budget",
        runner: "sdd budget",
        usage: "sdd budget [show | set | report | record | bypass | reset-adhoc] [--json]",
        summary: "Inspect and manage Global, Period, Limit, Ad-hoc, Default, Spec, and Task budgets from .sdd/project/budget.json.",
        subcommands: [
          "show [--json]",
          "set <global|default|adhoc|SPEC-ID> <usd>",
          "report [SPEC-ID|adhoc] [--json]",
          "record --spec <ID|adhoc> --model <name> --input <n> --output <n> [--cost <usd>]",
          "bypass <SPEC-ID> <on|off>",
          "reset-adhoc",
        ],
        examples: [
          "node .sdd/core/scripts/sdd.mjs budget",
          "node .sdd/core/scripts/sdd.mjs budget set APP-001 50",
          "node .sdd/core/scripts/sdd.mjs budget record --spec APP-001 --model claude-sonnet --input 10000 --output 2000",
        ],
      },
    ],
  },
  {
    title: "Extensions & Orchestration",
    commands: [
      {
        name: "plugin",
        runner: "sdd plugin",
        usage: "sdd plugin <list|create|enable|disable|sync> [...]",
        summary: "Manage optional core plugins (.sdd/core/plugins/) and project-owned plugins (.sdd/project/plugins/).",
        subcommands: [
          "list [--json]",
          'create <name> [--description "..."] [--with-hooks] [--with-mcp] [--with-skill] [--with-agent] [--force]',
          "enable <name>",
          "disable <name>",
          "sync",
        ],
        examples: [
          "node .sdd/core/scripts/sdd.mjs plugin list",
          "node .sdd/core/scripts/sdd.mjs plugin enable sdd-security",
          "node .sdd/core/scripts/sdd.mjs plugin create team-pack --with-hooks --with-mcp",
        ],
      },
      {
        name: "workflow",
        runner: "sdd workflow",
        usage: "sdd workflow <list|show|create|run|status|resume> [name|runId] [--spec <ID>] [--input k=v] [--run-checks] [--dry-run] [--json]",
        summary: "List, inspect, create, run, monitor, or resume portable declarative workflows.",
        subcommands: [
          "list [--json]",
          "show <name> [--json]",
          'create <name> [--mode sequential|parallel] [--description "..."] [--force]',
          "run <name> [--spec <ID>] [--input k=v] [--run-checks] [--dry-run] [--json]",
          "status [<runId>] [--json]",
          "resume <runId> [--step <id>] [--verdict PASS|CHANGES_REQUESTED|BLOCKED] [--output <text|json>] [--json]",
        ],
        examples: [
          "node .sdd/core/scripts/sdd.mjs workflow list",
          "node .sdd/core/scripts/sdd.mjs workflow create release-check --mode sequential",
          "node .sdd/core/scripts/sdd.mjs workflow run multi-angle-review --spec APP-001 --dry-run --json",
        ],
      },
      {
        name: "sync",
        runner: "sdd sync",
        usage: "sdd sync [--ide antigravity,claude-code,cursor,codex,copilot,windsurf] [--json]",
        summary: "Generate IDE-specific rule files and MCP configurations from .sdd/project/.",
        examples: ["node .sdd/core/scripts/sdd.mjs sync --ide claude-code,cursor,codex,copilot"],
      },
      {
        name: "ci-init",
        runner: "sdd ci-init",
        usage: "sdd ci-init [--provider github|gitlab|circleci|bitbucket|azure] [--out <path>] [--git-hooks] [--force] [--json]",
        summary: "Generate a stack-aware CI verification pipeline and optional git pre-push hook.",
        examples: ["node .sdd/core/scripts/sdd.mjs ci-init --provider github --git-hooks"],
      },
    ],
  },
  {
    title: "Help & Introspection",
    commands: [
      {
        name: "help",
        runner: "sdd help",
        usage: "sdd help [command]",
        summary: "Show all available commands or detailed help and examples for one command.",
        examples: ["node .sdd/core/scripts/sdd.mjs help", "node .sdd/core/scripts/sdd.mjs help budget"],
      },
      {
        name: "commands",
        runner: "sdd commands",
        usage: "sdd commands [--json]",
        summary: "Print the structured catalog of all sdd-kit commands.",
        examples: ["node .sdd/core/scripts/sdd.mjs commands --json"],
      },
    ],
  },
];

const CLI_COMMANDS = new Map();
for (const group of COMMAND_GROUPS) {
  for (const cmd of group.commands) {
    CLI_COMMANDS.set(cmd.name, { ...cmd, group: group.title });
  }
}

export function listCommandNames() {
  return Array.from(CLI_COMMANDS.keys()).filter((name) => name !== "init" && name !== "upgrade-core");
}

export function formatHelpOverview() {
  const lines = [
    "sdd-kit CLI — Spec-Driven Development",
    "",
    "Usage:",
    "  node .sdd/core/scripts/sdd.mjs <command> [args] [flags]",
    "  npm run sdd -- <command> [args] [flags]   (or: yarn sdd <command>)",
    "",
  ];

  for (const group of COMMAND_GROUPS) {
    lines.push(`${group.title}:`);
    for (const cmd of group.commands) {
      lines.push(`  ${cmd.name.padEnd(14)} ${cmd.summary}`);
    }
    lines.push("");
  }

  lines.push("Run `sdd help <command>` for detailed usage and examples.");
  lines.push("Full command reference: .sdd/core/COMMANDS.md");
  return `${lines.join("\n")}\n`;
}

export function formatCommandHelp(name) {
  const key = String(name || "").trim().toLowerCase();
  const cmd = CLI_COMMANDS.get(key);
  if (!cmd) {
    return null;
  }

  const lines = [`${cmd.name} (${cmd.group})`, "", cmd.summary, "", `Usage: ${cmd.usage}`];

  if (Array.isArray(cmd.subcommands) && cmd.subcommands.length > 0) {
    lines.push("", "Subcommands:");
    for (const sub of cmd.subcommands) {
      lines.push(`  ${cmd.name} ${sub}`);
    }
  }
  if (Array.isArray(cmd.flags) && cmd.flags.length > 0) {
    lines.push("", "Key Flags:");
    for (const flag of cmd.flags) {
      lines.push(`  ${flag}`);
    }
  }
  if (Array.isArray(cmd.examples) && cmd.examples.length > 0) {
    lines.push("", "Examples:");
    for (const ex of cmd.examples) {
      lines.push(`  ${ex}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
