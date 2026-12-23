---
name: sdd-discover
description: Maps an existing codebase (16 languages, HTTP, GraphQL, gRPC, CLI, custom scanners) into domain specs under .sdd/project/specs/ using sdd discover (--scan, --scaffold, --enrich, --diff).
---

# SDD Brownfield Discovery (`sdd discover`)

Use `sdd discover` to onboard an existing repository into structured specs under `.sdd/project/specs/` — or to detect newly added uncovered surfaces later.

## Pluggable Scanners

Auto-mode detects **Next.js** (only when Next routes actually exist — never short-circuiting Python/Rails/Laravel `app/`), **Express/Fastify/Hono/Go `net/http`**, **FastAPI/Flask/Django**, **Spring/ASP.NET**, **Axum/Actix**, **Rails/Laravel**, **GraphQL**, and **gRPC**, plus opt-in `cli` and user-defined `config.discovery.customScanners[]`.

## Workflow

1. **Static Scan (zero token cost)**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --scan
   ```
   Writes `.sdd/.cache/discovery-plan.json` grouping discovered surfaces, schemas (Drizzle, Prisma, Python models, migrations), services, repositories, integrations, multi-stack auth libraries, and error codes into candidate specs (`<PREFIX>-001`, ...).
2. **Review & Scaffold (zero token cost)**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --scaffold
   ```
   Creates `.sdd/project/specs/<ID>-<slug>/` (`state.json`, `spec.md`, `tasks.md`, `scenarios/`), updates `.sdd/project/budget.json`, and refreshes `.sdd/project/context-map.md`.
3. **Agent Enrichment (`sdd-architect`)**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --enrich [--spec <ID>]
   ```
4. **Ongoing Drift Check**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --diff
   ```
