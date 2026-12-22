---
name: sdd-discover
description: Maps an existing codebase into domain specs under .sdd/project/specs/ and baseline Gherkin coverage using sdd discover (--scan, --scaffold, --enrich, --diff).
---

# SDD Brownfield Discovery (`sdd discover`)

Use `sdd discover` to onboard an existing repository into structured specs under `.sdd/project/specs/` — or to detect newly added uncovered routes later.

## Workflow

1. **Static Scan (zero token cost)**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --scan
   ```
   Writes `.sdd/.cache/discovery-plan.json` grouping routes, schemas (Drizzle, Prisma), services, repositories, integrations, auth libraries, and error codes into candidate specs (`<PREFIX>-001`, ...).
2. **Review & Scaffold (zero token cost)**:
   Edit `.sdd/.cache/discovery-plan.json` if you want to rename/merge domains, then run:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --scaffold
   ```
   Creates `.sdd/project/specs/<ID>-<slug>/` (`state.json`, `spec.md`, `tasks.md`, `scenarios/`), updates `.sdd/project/budget.json`, and refreshes `.sdd/project/context-map.md`.
3. **Agent Enrichment (`sdd-architect`)**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --enrich [--spec <ID>]
   ```
   Prints per-spec file briefs for `sdd-architect` to read actual handlers/services/schemas and fill in contracts and negative Gherkin scenarios.
4. **Ongoing Drift Check**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --diff
   ```
   Lists newly added uncovered routes and suggests which domain owns them.
