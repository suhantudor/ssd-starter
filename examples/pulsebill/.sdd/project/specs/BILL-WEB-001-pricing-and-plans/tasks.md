# Tasks — `BILL-WEB-001`: `Pricing Catalog & Public Plan Pages`

Break the approved spec into small, dependency-ordered slices tied to files and executable scenarios.

- [x] **T1 [DB / Schema]**: Create `plans` and `plan_prices` Drizzle schemas, migrations, and uniqueness indexes (updated in Change #1 for EUR + annual pricing)
- [x] **T2 [API / Validation]**: Implement `GET /api/plans`, `GET /api/plans/[slug]`, `POST /api/admin/plans`, Zod validation, and `ERR_BILL_*` error codes (`scenarios/api.feature`)
- [x] **T3 [Service / Logic]**: Implement `planService.ts` currency/interval filtering and duplicate slug conflict mapping
- [x] **T4 [UI / SEO / A11y]**: Build `/pricing`, `/pricing/[slug]`, legacy `/plans` redirect, JSON-LD metadata, and accessible inquiry form (`scenarios/ui.feature`, `scenarios/a11y.feature`, `scenarios/seo.feature`)
- [x] **T5 [Review & Verify]**: Run `sdd-reviewer` audit against `.sdd/project/constitution.md`, verify `playwright-bdd` suite (13/13), run `conventions.verifyCommands`, and finish with `sdd phase DONE`
