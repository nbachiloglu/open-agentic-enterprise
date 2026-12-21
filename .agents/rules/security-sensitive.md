# Module: security-sensitive systems
Load for auth, payments, personal/health/financial data, multiple tenants or compliance.
Standards: OWASP ASVS (record the target level in PROJECT.md), NIST SP 800-63B-4.

## Identity
- Use proven providers and libraries for auth, crypto and payments; never write your own
  crypto. Secrets and tokens come from a cryptographically secure random generator.
- Password hashing per OWASP: Argon2id; scrypt if unavailable; PBKDF2 when FIPS is
  required; bcrypt only in legacy systems.
- Password policy per NIST 800-63B-4: at least 15 characters when the password is the only
  factor (8 with MFA), allow at least 64, no composition rules or forced rotation, block
  known-breached passwords.
- Offer phishing-resistant MFA (passkeys/WebAuthn) where accounts matter; rate-limit and
  lock out on auth endpoints.
- Short-lived access tokens; cookies `HttpOnly`, `Secure`, `SameSite`; rotate sessions on
  login and privilege change; compare secrets in constant time.

## Access and data
- Deny by default. Check object-level and tenant-level access on every request; test that
  cross-tenant access is refused. On an error in a security check, deny (fail closed).
- For each feature touching sensitive data, add a short threat model in `docs/security/`:
  assets, entry points, threats (STRIDE), mitigations.
- Personal-data inventory (what, where, why, retention). Encrypt in transit and at rest.
  Delete when retention ends; export and deletion paths where the law requires.
- Audit-log security events (login, permission change, data export), without secrets.
- Security headers: CSP, HSTS, `X-Content-Type-Options`, `frame-ancestors`.
- Payments: never store card numbers; use provider tokens; verify webhook signatures and
  process webhooks idempotently.

## Verification
- Every security control has a negative test proving the bad path is rejected.
- CI runs SAST (CodeQL or Semgrep), a dependency scan and a secret scan (gitleaks).
  Findings are fixed or recorded with a reason.
- Any change to how regulated data flows (GDPR, HIPAA, PCI) is a gate.
