---
name: sdd-security-audit
description: Threat-modeling checklist and @security Gherkin scenario authoring guide for SDD specs.
---

# SDD Security Audit

Use this skill when designing specs, reviewing diffs, or authoring `scenarios/security.feature`.

## Checklist

1. **Authentication & Sessions**: Unauthenticated requests fail closed (`401`); expired/revoked tokens are rejected.
2. **Authorization & IDOR**: Cross-tenant or cross-user access returns `403`/`404` without leaking object existence.
3. **Input Validation & Injection**: Enforce schema bounds, parameterized queries, and safe output encoding.
4. **Webhooks & External Callbacks**: Verify HMAC/signature over raw body, reject stale timestamps, and handle duplicate event IDs idempotently.
5. **Secrets & Logging**: Ensure no secrets, raw tokens, or PII appear in source code, fixtures, or logs.

## Mapping to Gherkin

Tag every security test with `@<scope> @security @spec:<ID>` and appropriate behavior tags (`@auth`, `@validation`, `@security`).
