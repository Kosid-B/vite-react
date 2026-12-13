---
name: btc-saas-security
description: Apply BTC-SEC-001 when auditing, implementing or releasing SaaS authentication, authorization, tenant isolation, sessions, secrets, billing or webhook security.
---
# B.TC SaaS Security
Read [BTC-SEC-001](../../../docs/security/BTC-SEC-001.md) before any changes.
1. Establish scope, repository, branch, exact SHA, environment, app root and database identity. If ambiguous, stop implementation and report BLOCKED.
2. Inspect existing auth flow, credentials, session lifecycle, server guards, RBAC, RLS/RPC and integrations. Read actual code and docs; distinguish static findings from runtime evidence. Never print secrets.
3. Plan smallest safe remediation in development only. Preserve existing users, approved roles and entitlements. No cross-product identity migration, production changes or live billing without separate explicit approval.
4. Implement applicable MUST controls from the standard. Fail closed; use least privilege; validate OAuth redirects, token revocation, cookie/CSRF, tenant ownership and signed/idempotent webhooks.
5. Run build/lint/typecheck/regression and negative tests for anonymous, ordinary, admin, tenant A/B, expired/revoked session and integration replay. Use sandbox billing and synthetic data. Before migration, prove backup/isolated restore and rollback.
6. Produce G01–G12 evidence matrix: gate, status, exact SHA, environment, command, expected/actual, redacted evidence, reviewer. Never claim PASS from static code or missing tests. Record N/A rationale.
7. Create scoped development PR with risk register, test evidence, rollback and residual blockers. Never merge or deploy production automatically. Stop if source identity, permissions, data isolation or recovery evidence is missing.
