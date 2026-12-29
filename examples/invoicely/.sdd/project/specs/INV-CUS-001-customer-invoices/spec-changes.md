# Change Log — `INV-CUS-001`: `customer-invoices`

---

## Change #1 (2026-12-19): Add invoice PDF download

- **Type**: Feature
- **Opened**: 2026-12-19T09:00:00.000Z
- **Reason**: Customers need a PDF copy of each invoice.
- **Previous Approved Hash**: None
- **Spec / Scenario Delta**: Add `GET /api/customer/invoices/[id]/pdf` and a PDF scenario, then run `sdd approve`.
