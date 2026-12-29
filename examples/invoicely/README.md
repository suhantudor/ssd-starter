# Example — Normal App (Monolith): Invoicely (`INV`)

A single-deployment SaaS invoicing app. One `.sdd/` workspace, one service, everything in one repo.

- **Deployment unit**: one Next.js app (UI + API + jobs).
- **Groups**: `Foundations (FND)`, `Admin (ADM)`, `Customer (CUS)`, `Web (WEB)`.
- **Specs**:
  - `INV-FND-001` Environments (DONE)
  - `INV-FND-002` Backend Shell & Auth (DONE)
  - `INV-ADM-001` Admin Users (BUILD, active task `T2`)
  - `INV-CUS-001` Customer Invoices (DONE, with post-DONE `spec-changes.md` Change #1 and per-change cost)
  - `INV-WEB-001` Public Pricing (SPEC draft, not approved)

## Try it

```bash
node .sdd/core/scripts/sdd.mjs tree --budget --tasks --dir examples/invoicely
node .sdd/core/scripts/sdd.mjs explain INV-CUS-001 --dir examples/invoicely
node .sdd/core/scripts/sdd.mjs budget --dir examples/invoicely
node .sdd/core/scripts/sdd.mjs ui --dir examples/invoicely --port 4415
```
