# Spec `INV-ADM-001`: `Admin Users`

## 1. Problem Statement & Goals
Admins list workspace users and invite new users by email.

## 2. Data Model & Persistence Impact
Adds `users` and `user_invites` tables.

## 3. Error Contracts & Validation
`ERR_INV_INVALID_INVITE` (400), `ERR_INV_USER_EXISTS` (409).

## 4. Surface & API Contracts
- `GET /api/admin/users` lists users for the admin workspace.
- `POST /api/admin/users/invite` sends an invite.

## 5. Auth & Security Invariants
Only admins can read or invite users.

## 6. Acceptance Criteria
- Admin sees only users from their workspace.
- Duplicate invite returns 409.
