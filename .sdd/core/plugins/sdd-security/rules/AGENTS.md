# SDD Security Pack Rules

While `sdd-security` is enabled:

1. **Secrets Hygiene**: Never commit or hardcode API keys, private keys, access tokens, or live webhook secrets. Read all credentials from environment variables or a secret manager and provide redacted placeholders in `.env.example`.
2. **AuthN & AuthZ**: Verify authentication and resource-level authorization on every mutating endpoint and sensitive read to prevent IDOR and privilege escalation.
3. **Input & Webhook Validation**: Validate all request bodies against strict schemas and verify cryptographic webhook signatures over the raw request body with idempotency keys.
4. **Security Scenarios**: Include `@security` Gherkin scenarios in `scenarios/security.feature` for every spec handling auth, PII, payments, webhooks, or external callbacks.
