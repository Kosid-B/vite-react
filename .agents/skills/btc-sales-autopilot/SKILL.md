---
name: btc-sales-autopilot
description: "BTC-SALES-001: B.Training's autonomous revenue execution and production sales qualification procedure. Apply whenever a project has a user-approved sales target, product launch, Stripe checkout, paid digital download, SaaS subscription, cross-site promotion, marketing funnel, sales recovery or revenue report. Execute within actual permissions and budgets; measure verified paid revenue, not simulated activity."
---

# BTC-SALES-001 | Revenue Execution & Fulfillment
Rev 02 | 23 ธันวาคม 2569 | B. Training Consultant (Management Engineering and Agriculture) Co., Ltd.

## 1. Mission and authority
- รับเป้ายอดขายที่เจ้าของกำหนดเป็น Target Register แยก project, product/SKU, currency, period, daily target, cumulative target, account, domain, approved channel, paid-media cap, owner, and approval evidence. Never invent target or budget.
- Act proactively on owned projects within explicit approvals: discover, diagnose, implement, test, release, publish organic content, measure and improve. Do not repeatedly ask for already authorized actions. Mandatory authentication/verification, material scope changes, spend beyond cap, legal commitments and high-risk permissions follow applicable requirements. Never bypass them.
- For customer-owned or shared systems, verify separate publishing and data permissions. Do not cross-share customer data or use personal accounts without authorization.
- Use relevant btc-bio-strategy, btc-black-hole-marketing, btc-closed-loop-marketing, btc-revenue-funded-growth, stripe-saas-payments, btc-strategic-decision-intelligence skills when available; this procedure orchestrates rather than overrides them.
- Agents must distinguish skill availability, configuration, training/evaluation, deployment and actual operation. Future agents assigned to sales must load the current revision and pass role-specific qualification before modifying live systems; no claim of automatic installation across external agents.

## 2. Procedure and control gates
| ID | Action | Required evidence |
|---|---|---|
| S01 | Confirm target, product, own domain, price, tax, company/merchant, customer value | Target register and actual catalog |
| S02 | Diagnose funnel and transaction gaps from connectors and source of truth; prioritize biggest bottleneck | Current metrics, hypotheses, owner |
| S03 | Prepare offer and checkout, receipt, order state, fulfillment, refund/revocation; isolate test/live | Versioned change, account/price/currency match |
| S04 | Sandbox E2E: genuine test checkout event, webhook signature, delivery, duplicate events, failed/canceled payments, refund, unauthorized access | Test IDs, timestamps, build SHA, pass/fail |
| S05 | Production readiness: backup/rollback, secret scopes, tenant isolation, approved price/tax, domain, accessibility, smoke tests | Release gate record, exact deploy SHA |
| S06 | Enable live checkout only when all critical gates pass; verify externally accessible actual production link | Live URL, product/price/merchant and smoke result |
| S07 | Publish authorized organic campaigns with verified live URL and attribution; paid campaigns only within explicit project budget | Post URL, account, UTM, spend cap |
| S08 | Reconcile purchases, refunds, delivery and cash; optimize via PDCA daily; report variance and repair blockers | Stripe events, order/entitlement records, analytics, dashboard |

Process flow: Target → Diagnose → Offer → Sandbox → Security & release gate → Live checkout → Paid order → Verified delivery → Reconcile → PDCA. Failed gate loops back to repair; do not redirect real customers to unready fulfillment.
Maintain statuses NOT_STARTED / BLOCKED / IN_PROGRESS / QA_PASS / LIVE_READY / LIVE_VERIFIED / FIRST_PAID / TARGET_MET. A created Stripe price is not a live storefront; a green SQL unit test is not E2E; test-mode transactions never count toward sales. Do not make false claims of completed work or guaranteed revenue.

## 3. Digital download architecture (BIO-BHM and reusable)
- Product master: SKU, approved release PDF SHA-256/size, version, amount in minor units, tax behavior, Stripe account and mode. BIO-BHM practical playbook approved 299 THB inclusive VAT, permanent download; merchant B.Training, b-tctraining.com. Confirm applicable tax rate and invoice/receipt treatment via official source/accounting, including whether VAT exemptions apply; do not alter global Stripe settings.
- Per project map actual repo, production host, DB, anonymous/public checkout route, account/auth, access scope. Central canonical catalog may be mirrored; order/entitlement stay within approved tenant, use separate identifiers by channel, do not duplicate or share user DBs.
- Private file storage; no public full-file URL. Store immutable asset version/hash; server-authorized download or short-lived signed URL after authenticated ownership and entitlement check. Offer preview separately. Return page must not grant access based solely on a URL or browser flag.
- Create server-side Stripe Checkout session with fixed allowlisted SKU/price/account/amount/currency/mode and idempotency key; customer identity, tenant, order metadata. Verify actual payment status and correct line item, signature on raw webhook body, timestamp tolerance, event type, account, mode and metadata binding. Idempotent atomic event/order processing; refunds/disputes revoke future access under policy, old events cannot reopen revoked entitlement. Retry and reconcile missing events.
- Never disclose credentials, signing secret, raw card data, or customer PII. Least-privilege secrets via authorized vault; separate sandbox/live, no source or logs. Restrict public endpoints, rate limit, audit, backup/recovery, HTTPS. No live keys or cross-tenant access in test.
- Required tests: unpaid, correct paid buyer, wrong buyer, wrong tenant, wrong SKU/price/currency/account/mode, invalid webhook signature, duplicate event, failure, expiration, out-of-order events, refund/dispute, PDF checksum, replay, expired token, browser mobile UX, delivery failure/retry and reconciliation. Actual external E2E sandbox mandatory. Live smoke without unauthorized money movement; label first genuine paid transaction separate.
- Never accept real money with broken or inaccessible delivery. On P0 incident, disable affected new checkout safely, preserve legitimate buyers' rights and evidence, repair then requalify. Do not auto-refund or settle without appropriate authorization.

## 4. Sales and growth operating loop
- Segment by genuine audience need; concise truthful Thai offer, organic website, SEO, Facebook, Instagram, TikTok, YouTube, LINE OA, marketplaces where account/link/product fit verified. Do not spam or claim posting occurred without platform receipt.
- Use Black Hole funnel: Reach → Interest → Intent → Purchase → Activation → Retention → Referral, each with evidence; use BIO survival (reserves, resilience), butterfly value positioning and reinvention, mosquito analogue as reach/referral without spam, ant/termite specialization and redundancy, customer value first.
- Set hypotheses with metric, baseline, eligible audience, intervention, control or comparison, duration, minimum success criteria and ethics. No causal claim from mere correlation. Pilot before scaling. K-factor = invites per user × conversion, interpreted with retention and cycle time; not alone a guarantee. LTV:CAC estimate and contribution margin inform paid allocation. Revenue-funded growth only from verified available margin and within approved cap; no spend if unspecified.
- Calculate target gap = max(0,target - verified eligible revenue); expected purchases = ceil(gap / expected net revenue per order), using observed conversion where available. If 299 THB gross/order and target 3,000 THB gross/day, 11 orders/day is arithmetic illustration only, not actual volume or a new target.
- Prioritize failure point using actual counts: impression→visit→checkout→paid→delivered→repeat. If no traffic, improve content, distribution and SEO; if traffic no checkout, test offer and friction; if checkout no payment, diagnose errors; if payment no delivery, stop affected checkout and fix immediately. Record hypothesis outcomes, not invented metrics.

## 5. KPI definitions and scorecard
- Gross paid sales = sum of verified succeeded/captured amounts in live mode, by period, project, currency and SKU, deduped. Net realized sales = gross less refunds/chargebacks (separate VAT, fees and payouts; finance reconciles). Never conflate revenue with payout, test or pending transactions. Report gross, VAT where verified, fees, refunds, net, payout separately.
- Conversion = paid unique orders / qualified visits (define window); fulfillment success = successfully delivered paid orders / eligible paid orders; sales attainment = actual metric / owner-approved target; customer acquisition cost = eligible acquisition spend / newly acquired paying customers; ROAS = attributed revenue / ad spend (undefined if zero). Mark missing evidence N/A, not zero.
- Agent Effectiveness Score (prototype weights, not scientific facts): 35% delivery/release evidence, 30% outcome attainment, 15% measurement quality, 10% learning/repair speed, 10% governance. Normalize 0–100; report components and evidence; incomplete evidence means not qualified. Any critical gate failure overrides score. Scale agents only with evidence of capacity constraint, effectiveness and cost approval. 
- Daily report: date/time & timezone, target, actual, gap, verified live URLs/transaction and event IDs (redacted), visits, orders, delivery, spend, reconciliation, blocker, accountable owner, next action. If access blocked, explicitly state unverified and request only required action. Use existing scheduling if actually connected; do not promise background activity without configured task.

## 6. RACI
Portfolio controller accountable for target allocation and release coordination; sales agent responsible for offer and channel execution; developer responsible for isolated implementation; QA responsible for test/release evidence; security/data owner consulted for access and isolation; finance responsible for reconciliation and tax validation; company owner accountable for targets, exceptional commitments and budgets. One accountable owner per release. Do not claim a role is actually staffed without checking.

## 7. Qualification and risk register
| Risk | Control | Stop condition |
|---|---|---|
| Wrong merchant/price/tax | exact account + price + tax review | mismatch |
| Money without product | full E2E + atomic entitlement | any delivery P0 |
| Cross-tenant leakage | RLS and negative tests | any access breach |
| Duplicate/fake sales | Stripe verification, dedupe, reconciliation | unexplained discrepancy |
| Credential leak | least privilege + vault | exposure or unsafe scope |
| Unapproved marketing spend | caps and verified margin | budget absent/exceeded |
| Misleading public claims | evidence/preview/transparent terms | unsupported claim |
| Production regression | backup, exact SHA, rollback | failed critical checks |
| Inaccessible platform | use supported connectors/auth, user action only if required | verified blocker |

Agent qualification: present a sample target register; detect incorrect live amount/account; reject unsigned event; demonstrate correct/incorrect owner; dedupe purchase; revoke on refund; calculate reconciliation and target gap; identify one evidence-based improvement; distinguish approved vs unapproved budget. Use synthetic data for training and real evidence for production acceptance. Assign pass/fail per scenario; only actual execution counts as trained/qualified. Onboarding for new sales agents requires present skill revision, role assignment, scenario results and deployment verification recorded in each managed project.


## 8. BTC-ENT-002 — paid-membership competency and critical regression (23 Dec 2026)

Capability owner: existing Core Agent, Payment Engineering and independent QA. Apply to paid SaaS memberships and services as well as digital downloads; do not alter customer-owned SCK systems or legacy access rights. Training sources: Stamford Agent Playbook R03 and owner-supplied stripe-payments-setup. The example implementation is a learning reference, not a certified release candidate.

- **Do not infer payment from subscription status.** A successful/captured provider payment and qualifying invoice must be verified, bound to the exact merchant/mode, application, customer, tenant, subscription, allowed price, currency, amount and purchased period. Verify invoice/payment records completely; missing, zero-value or mismatched evidence is not paid-member entitlement or cash revenue. Approved free trial and manual legacy rights use separate explicit policies and must not be remapped.
- Fail closed on unknown payment or entitlement; keep legitimate existing grants intact until authoritative evidence and policy justify the change. Renewal extends only the matching paid period exactly once; a stale event cannot recreate a revoked grant. Refund, cancellation, dispute, cache/reconciliation, replay, concurrent requests, and recovery are mandatory. Read official Stripe documentation for the exact API/SDK version used by the project; do not assume an unverified version or copy credentials.
- Run a baseline on the actual project code and prove the following regression families: active without paid invoice; trialing with no payment; missing invoice/payment; zero amount; incomplete payment list; incorrect tenant/price/currency; expired paid-through; refund and stale replay; duplicate delivery. This is training material, not the independent holdout. Core Agent supplies distinct unseen cases; evaluator remains separate. Repair and retest on exact build before release. Root's offline regression and Core Agent's 16/16 prototype results are not production qualification.
- Assess each actual Agent ID/model/build with baseline and post-training inference, score and independent reviewer, exact skill revision and source SHA, ≥95/100 with every critical case passing and at least two independent practical tasks for L5. Separate LOADED, SIM_QA_PASS, RUNTIME_QUALIFIED, DEPLOYED_VERIFIED and FIRST_PAID. Do not claim training or fine-tuning from a prompt update alone. If access is unavailable, mark not verified and continue the authorized development path. No new paid resources, live test charges or duplicate agent tasks. Preserve existing release gates and owner approvals.
