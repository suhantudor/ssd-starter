---
name: sdd-adr-authoring
description: Guide for authoring Architecture Decision Records (ADRs) under docs/adr/ linked to SDD specs and changes.
---

# SDD ADR Authoring

Create ADRs at `docs/adr/ADR-NNN-<kebab-slug>.md` whenever a spec introduces a significant architectural choice, new dependency, schema convention, or external integration.

## Template

```markdown
# ADR-NNN: <Decision Title>

- **Status**: Proposed | Accepted | Superseded
- **Date**: YYYY-MM-DD
- **Related Spec**: `<SPEC-ID>`

## Context

What problem or constraint requires a decision?

## Decision

What choice did we make and why?

## Consequences

Trade-offs, operational impact, and follow-up tasks.
```

Link the ADR from the spec's `spec.md` (or `spec-changes.md` for follow-up decisions) and refresh `sdd context`.
