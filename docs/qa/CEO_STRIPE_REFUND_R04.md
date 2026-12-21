# CEO AI Thailand — BTC-STRIPE-001 R04 renewal proof candidate (22 Dec 2026 ICT)

**Development only; no Production/Stripe configuration changes, remote write, real data, charges, refunds, or GA4 calls.** Based on the R03 offline snapshot; its prior gate and acceptance evidence remains applicable. This is not provider/DB E2E, CI, or permission to enable Checkout Live. No schema change, refund policy change, or money movement introduced by R04.

## Remediation and evidence
Only exact verified originating Checkout first invoice (`subscription_create`) or subsequent cycle invoice (`subscription_cycle`) may reconcile. Require a subscription invoice line with the same subscription item ID as the retrieved subscription, correct price/recurring interval/count/quantity, `proration === false`, ordered positive provider period and corresponding exact subscription and Checkout mapping. The nullable line subscription ID, if populated, must match too. Fixed calendar-day/seconds duration and current-period equality are **not** used; historical invoice refunds must keep their original provider period even when the subscription advances. The existing refund readback, atomic RPC, and cancellation semantics are unchanged. A signed, account/version-verified `invoice.payment_failed` is acknowledged without reconciliation or new entitlement. This explicitly preserves the R03 no-grant behavior; it is not a new grace/lapse enforcement policy or proof that failed renewal access expires at the correct time.

Provider contract references researched in the Stripe documentation connector and official docs:
- https://docs.stripe.com/changelog/basil/2025-03-31/adds-new-parent-field-to-invoicing-objects — pre-Basil top-level `subscription`, line `type`, `subscription_item`, `invoice_item`, `proration`, etc.; retain pinned Acacia fields, do not migrate to Basil.
- https://docs.stripe.com/api/invoices/object?api-version=2025-01-27.acacia — `billing_reason` definitions, including initial `subscription_create`, subsequent `subscription_cycle` and unrelated `manual`.
- https://docs.stripe.com/changelog/2018-10-31/first-invoice-subscription-billing-reason-subscription-create — first-invoice semantics.
- https://docs.stripe.com/data/query-billing-data — provider line period represents prepaid subscription coverage; do not substitute the invoice-level period.

No actual Acacia provider object fixture was retrieved at runtime. Verify the exact 2025-01-27.acacia Live read API / 2025-02-24.acacia Sandbox event contracts and Stripe-generated line, price, period, and invoice fields on real Sandbox before release. Do not assume dates chosen for synthetic fixtures are necessarily dates Stripe will generate for every anchor.

## Executed offline (Node v24.24.0)

```
node --test scripts/verify-ceo-stripe-charge-proof.mjs scripts/verify-ceo-refund-access.mjs scripts/verify-ceo-refund-receipt.mjs scripts/verify-ceo-refund-account-gate.mjs
```

69 passed, 0 failed, 0 skipped, process exit 0. The 57 webhook-source tests include 15 new cases since R03; every 3 plan × 2 cycle fixture begins, retries and renews, with realistic month-end/leap-day synthetic periods and exact forwarded period end. Added wrong invoice reason/line kind/item/subscription/interval/count/missing-proration/version rejection, initial-versus-renewal reason rejection, nullable line subscription with matching invoice+item, failed attempt followed by paid retry, and historical refund with advanced subscription period. The real handler was executed with mocked Stripe signature/readback and mocked Supabase RPC; other tests exercise isolated source. No network, crypto, SQL runtime, actual Checkout, real customer, Stripe Test Clock, or real sales evidence.

Differential test of the same R04 webhook suite against unchanged R03 source:

```
CEO_WEBHOOK_SOURCE=../new/supabase/functions/ceo-stripe-webhook/index.ts node --test scripts/verify-ceo-stripe-charge-proof.mjs
```

46 pass / 11 fail, exit 1 (10 missing rejection guards, 1 difference in explicit failed-event acknowledgement; earlier R03 already ignored failed event without an RPC). Establishes that new regression suite detects the intended guard changes rather than silently passing old candidate.

Exact SHA-256 of code and test:
- `75bec23204cce2cbb26ff91fa9612fc5158c61af6521ca31519cf5d50c5dce09  supabase/functions/ceo-stripe-webhook/index.ts`
- `a73d7a72e01d2584f7bd2bf8218038ade37fee66533e9973bb24b1f92dce78b5  scripts/verify-ceo-stripe-charge-proof.mjs`

## Release HOLD
All R03 blockers remain: independently verify exact code version/typecheck/CI, authoritatively identify separate CEO merchant, inclusive VAT prices and current account endpoints, authorized isolated DB regression+restore/recovery/RLS including expiry/cancellation/tenant isolation, actual Stripe Sandbox Checkout→signed webhook→ledger→entitlement→renewal→refund lifecycle, test clock and failed-renewal policy, live checkout preflight without charge, and GA4 production measurement and approved release gate. No acceptance from this artifact alone. Production and billing state unchanged. Owner: parent release/decision agent; next step: review diff then execute authorized isolated QA once exact account/project access and tooling are confirmed.
