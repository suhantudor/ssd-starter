---
name: sdd-discover
description: Maps an existing codebase (16 languages, HTTP, GraphQL, gRPC, CLI, custom scanners) into domain specs under .sdd/project/specs/ using sdd discover (--scan, --scaffold, --enrich, --diff).
---

# SDD Brownfield Discovery (`sdd discover`)

Use `sdd discover` to onboard an existing repository into structured specs under `.sdd/project/specs/` — or to detect newly added uncovered surfaces later.

## Pluggable Scanners

Auto-mode detects **Next.js** (only when Next routes actually exist — never short-circuiting Python/Rails/Laravel `app/`), **Express/Fastify/Hono/Go `net/http`**, **FastAPI/Flask/Django**, **Spring/ASP.NET**, **Axum/Actix**, **Rails/Laravel**, **GraphQL**, and **gRPC**, plus opt-in `cli` and user-defined `config.discovery.customScanners[]`.

## Two-Pass Discovery, Spec-ID Grouping & Foundations

- **Pass 1 — Foundation Specs (`001`–`005` or `<PREFIX>-FND-001`–`005` when grouped)**: Auto-detects `environments`, `devops`, `database`, `backend`, and `frontend` files (configured via `config.discovery.foundations` / `customFoundations`), attaches `/health` probes to `backend`, and records `ownedPaths` in `state.json`.
- **Pass 2 — Vertical Domain Specs (`006+` or `<PREFIX>-<CODE>-001+` when grouped)**: Groups remaining routes, schemas, services, repositories, and integrations into product domain specs without duplicating foundation files.
- **Stack-Agnostic Spec-ID Grouping (`grouping.mode: "auto"`)**: Detects multiple app areas (e.g., `admin`, `customer`, `web`, or any custom names like `merchant`, `driver`) from generic route segments, directory tokens, and `config.groups` with zero nested folders. **Landing pages stay flat** (`<PREFIX>-<NNN>`) whenever fewer than `minGroupsToActivate` (default `2`) groups are detected.

## Workflow

1. **Static Scan (zero token cost)**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --scan
   ```
   Writes `.sdd/.cache/discovery-plan.json` with foundation specs (`001`–`005`) and candidate domain specs (`006+`).
2. **Review & Scaffold (zero token cost)**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --scaffold
   ```
   Creates missing `.sdd/project/specs/<ID>-<slug>/` (`state.json`, `spec.md`, `tasks.md`, `scenarios/`), updates `.sdd/project/budget.json`, and refreshes `.sdd/project/context-map.md` (with `## Foundation Specs`).
3. **Agent Enrichment (`sdd-architect`)**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --enrich [--spec <ID>]
   ```
4. **Ongoing Drift Check**:
   ```bash
   node .sdd/core/scripts/sdd.mjs discover --diff
   ```
   Reports both `uncoveredRoutes` and `uncoveredFoundationFiles`.
