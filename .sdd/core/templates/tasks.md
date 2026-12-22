# Tasks — `<ID>`: `<Feature Title>`

Break the approved spec into small, dependency-ordered slices tied to files and executable scenarios.

- [ ] **T1 [DB / Schema]**: Define or update database schemas and migrations
- [ ] **T2 [API / Validation]**: Implement endpoint(s), request validation, auth wrapper, and `ERR_*` codes (`scenarios/api.feature`)
- [ ] **T3 [Service / Logic]**: Implement pure domain, entitlement, validation, and error-mapping logic
- [ ] **T4 [UI / Flow]**: Implement UI views and stateful user journeys (`scenarios/ui.feature` / `scenarios/flows.feature`)
- [ ] **T5 [Review & Verify]**: Run `sdd-reviewer` audit against `.sdd/project/constitution.md`, verify coverage, run `conventions.verifyCommands`, and finish with `sdd phase DONE`
