# Tasks — `<ID>`: `<Feature Title>`

Break the approved spec into small, dependency-ordered slices tied to files and executable scenarios.

Task lines carry a classification: `**T1 [Task] [DB / Schema]**: ...`. Supported types: Feature, Task, Bug fix, Hotfix, Refactor, Spike, Chore, Docs. Add tasks with `sdd task add --type <type> [--tag <area>] "<title>"`.

- [ ] **T1 [Task] [DB / Schema]**: Define or update database schemas and migrations
- [ ] **T2 [Task] [API / Validation]**: Implement endpoint(s), request validation, auth wrapper, and `ERR_*` codes (`scenarios/api.feature`)
- [ ] **T3 [Task] [Service / Logic]**: Implement pure domain, entitlement, validation, and error-mapping logic
- [ ] **T4 [Task] [UI / Flow]**: Implement UI views and stateful user journeys (`scenarios/ui.feature` / `scenarios/flows.feature`)
- [ ] **T5 [Task] [Review & Verify]**: Run `sdd-reviewer` audit against `.sdd/project/constitution.md`, verify coverage, run `conventions.verifyCommands`, and finish with `sdd phase DONE`
