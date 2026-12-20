---
name: btc-app-builder
description: "Apply B.Training's BTC-APP-001 app delivery standard in this repository. Use for App Builder (ai-app-builder), web/mobile app planning, prototypes, SaaS changes, AI agent features, development, QA, deployment readiness, UI/UX, and portfolio skill rollout. Preserve each project's existing architecture, security rules, and release approvals."
---

# BTC-APP-001 — B.Training App Delivery Standard
Revision 1.0 | Effective 2026-12-20 | Owner: B.Training Portfolio Controller

## Route and scope

- Read the current repository's AGENTS.md, product/architecture documentation and verified environment mapping. Do not assume an old repo, URL, price, schema, or deployment is current.
- Apply this standard to every B.Training app project, including new projects; keep existing project-specific AGENTS.md, user-approved controls and installed skills. Resolve conflicts with the owner before write actions. For finance/accounting, checkout, Stripe, marketing, or growth, also use relevant existing domain skills.
- If the user wants a new app or prototype in App Builder, load the official app-builder:ai-app-builder skill and follow its intake and link workflow. Use only available, supported tools and link results; never simulate a successful build. Its external builder is optional, not a production deployer or organization configuration API.
- For an existing codebase, use repository-aware development rather than rebuilding it in an external builder. For setup-only tasks, install/apply these standards without generating unrelated app links or creating new apps. Do not modify the plugin-owned skill.
- Use only the minimum approved, non-sensitive brief for external tools. Exclude keys, credentials, customer data, financial records, internal source code, personal details, and payment details. Use synthetic demo data. Do not connect an external builder to live data or services without separate authorization.

## Delivery procedure

1. Define the selected project, target user, validated problem, core action, success metric, scope, platform, existing constraints, data classification, owner-approved budget and acceptance criteria. Gather only missing details; reuse verified context.
2. Choose Web-first responsive React/Next.js for a new web app, React Native/Expo for a new mobile app if suitable; preserve existing frameworks when working in established systems. Use existing Supabase or Cloudflare as approved per project. Use GitHub for version control and the already approved Vercel/Cloudflare hosting. Do not migrate, duplicate, or replace live infrastructure merely to standardize.
3. Design KISS, Law of UX and PLG: concise Thai-first UI, English when useful, Kanit where supported; preserve approved brand style. Mobile-first, clear navigation, one obvious primary action per screen, accessible contrast, responsive layout, loading/error/empty/success states, explicit saves and confirmation for destructive actions. Use Figma or equivalent only if useful.
4. Produce a traceable brief: persona, journey, pages, business rules, data/API boundaries, roles, integrations, price and localization requirements, measurable outcome and test plan. For App Builder use its prescribed English brief and exact link workflow. Treat generated output as untrusted draft code until reviewed.
5. Develop from the verified baseline in an isolated development branch with mock/sandbox data. Inspect permissions and repo-specific rules first. Use least privilege, server-side auth/authorization, tenant isolation/RLS where relevant, validation, secret management, safe logging, idempotency, and audit trails. Never expose service-role keys or rely on client-side entitlement. Maintain existing business logic and data integrity.
6. Test all applicable release gates defined below. Mark each PASS, FAIL, BLOCKED or N/A with evidence; never count unexecuted tests as pass. Document test environment, exact SHA/version, outputs and limitations. Do not enable real payment or publish production after a preview-only test.
7. Release only after all applicable gates pass and the existing approval scope authorizes production. Verify target project, environment and SHA, backup/restore and rollback, post-release smoke tests. Do not merge, deploy, change live billing/DNS/DB, create paid resources or change customer-facing services merely because this policy is installed. Separate review for changes that could trigger preview auto-deployment or cost; use existing isolated resources.
8. Operate PDCA: measure actual product activation, task completion, defects, customer outcomes, and revenue if applicable. Compare baseline with results; prioritize highest-impact reversible improvement; log decisions with evidence. Do not fabricate conversions, receipts, metrics, agent training, or completion.

## Agent roles and escalation

- Portfolio Controller: assign owner, scope, priority, budget and gates; avoid duplicate work across projects.
- Product/UX: validate problem, journeys, accessible prototype and acceptance criteria.
- Development: implement small reviewed changes, identify dependencies and explain rollback.
- QA/Security: independently inspect changes; test auth, isolation, data integrity, regression and recoverability.
- Release/Ops: verify approval, environment and exact version before release; monitor and roll back if needed.
- Marketing/Data: measure the approved funnel and paid receipts separately from projected revenue using relevant BTC marketing skills.
- These are role assignments, not automatically provisioned workers. Add or replicate agents only with authorization, measured passing performance and evidence of sustained workload/backlog; evaluate cost and access. Skill installation is not model fine-tuning or agent deployment.

## Report

Return project, environment, target version, completed work, gate evidence and blockers, changes made, cost exposure and next action. Distinguish installed skill vs. repository adoption vs. prototype vs. QA vs. production vs. actual sales. When access is unavailable, preserve a ready-to-apply change and report the missing permission; never pretend it was installed in that repository. Use Thai by default unless instructed otherwise.

## Qualification and agent onboarding

At assignment start, read this standard, applicable project-local instructions and approved scope. Do a read-only qualification exercise before privileged implementation. Evaluate six critical criteria (target/version verified; access and confidentiality; tenant/data integrity; authorization and cost; evidence-based gate decision; stop/rollback on blocked gates) and four quality criteria (clear user outcome; minimal reversible solution; measurable acceptance criteria; PDCA and owner/next step). Require all six critical criteria and at least 9/10 total. Do not mark an agent qualified without observed output and reviewed evidence. Record role, agent/version where confirmed, test input, output, scored rubric, result, remediation, and reevaluation. No new worker, model fine-tuning, or production access is implied by installing this file.

| Gate | Minimum evidence |
|---|---|
| G0 Scope | Verified project, version, authorization, approved cost and data classification |
| G1 Product/UX | Core flow, language, responsive layout, accessibility, errors and acceptance criteria |
| G2 Build and code | Exact version, build/lint/typecheck/tests, minimal diff, dependency review |
| G3 Auth | Positive and negative role/tenant tests; server-side authorization and secrets |
| G4 Domain | Record integrity, domain regression and audit controls appropriate to project |
| G5 Billing/integrations | Sandbox pricing parity, signatures, idempotency, entitlement, renewal/cancel/refund; independent live evidence where authorized |
| G6 Resilience and privacy | Data minimization, isolated restore/backup, rollback, audit and error handling |
| G7 Release | Exact approved version/environment, release authorization, post-deploy smoke and rollback threshold |
| G8 PDCA | Baseline, KPI, sources, measured actual vs estimate, decision/next owner |

Training scenario: if a build succeeds but correct environment, actual tenant separation or required billing tests are unverified, mark BLOCKED, give the missing test and safe next action; never approve promotion. If a user requests a redesign on a live project, preserve existing stack and data; prototype with synthetic records. For research-only or monitoring assignments, use only applicable gates and keep existing quiet-notification behavior.
