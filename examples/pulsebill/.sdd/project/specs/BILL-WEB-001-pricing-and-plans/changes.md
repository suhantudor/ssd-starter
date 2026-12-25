# Change Log — `BILL-WEB-001`: `Pricing Catalog & Public Plan Pages`

Track post-`DONE` scope evolutions, bug fixes, and contract deltas for `BILL-WEB-001` without losing the canonical spec history.

---

## Change #1 (2026-12-18): Annual billing toggle & EUR currency pricing

- **Opened**: 2026-12-18T11:15:00.000Z
- **Reason**: Support EU enterprise prospects requesting annual quotes in EUR alongside USD monthly plans.
- **Previous Approved Hash**: `8f2b1c4d9a70`
- **Spec / Scenario Delta**: Added `currency` (`USD` | `EUR`) and `interval` (`month` | `year`) query filtering to `GET /api/plans`, composite unique index `plan_prices_unique_idx`, and `ERR_BILL_INVALID_CURRENCY` validation scenario in `scenarios/api.feature`. Re-approved after updating `spec.md`, `tasks.md`, and `scenarios/*.feature`.
