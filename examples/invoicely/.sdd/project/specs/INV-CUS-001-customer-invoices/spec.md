# Spec `INV-CUS-001`: `Customer Invoices`

## 1. Problem Statement & Goals
Customers list, create, and download their invoices.

## 2. Data Model & Persistence Impact
Adds `invoices` and `invoice_lines`. Totals are stored in cents.

## 3. Error Contracts & Validation
`ERR_INV_INVOICE_NOT_FOUND` (404), `ERR_INV_INVALID_INVOICE` (400).

## 4. Surface & API Contracts
- `GET /api/customer/invoices` lists invoices for the session workspace.
- `POST /api/customer/invoices` creates a draft invoice.
- `GET /api/customer/invoices/[id]/pdf` streams the PDF.

## 5. Auth & Security Invariants
Every query is scoped by the workspace id from the session.

## 6. Acceptance Criteria
- Customer sees only their workspace invoices.
- Draft invoice with no lines returns 400.
