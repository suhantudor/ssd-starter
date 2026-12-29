# SDD Docs & ADR Pack Rules

While `sdd-docs` is enabled:

1. Keep `README.md`, API documentation, and `.sdd/project/context-map.md` (via `sdd context`) synchronized when public routes, CLI commands, or configuration fields change.
2. Record non-trivial architectural trade-offs as Architecture Decision Records under `docs/adr/ADR-NNN-<slug>.md` linked from the relevant spec's `spec.md` or `spec-changes.md`.
