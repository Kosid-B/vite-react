// Offline regression: execute the actual Edge Function handler with synthetic
// provider/DB adapters. No Stripe API, Supabase, crypto validation, or GA calls.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { test } from "node:test";

const source = readFileSync(process.env.CEO_WEBHOOK_SOURCE ??
  new URL("../supabase/functions/ceo-stripe-webhook/index.ts", import.meta.url), "utf8");
const code = stripTypeScriptTypes(source.replace(/^import .*;\r?$/gm, ""));
const project = "ceo-ai-thailand";
const intentId = "11111111-1111-4111-8111-111111111111";
const workspace = "22222222-2222-4222-8222-222222222222";
const objectId = (v) => typeof v === "string" ? v : v?.id ?? "";

function fixture(plan, cycle, amount) {
  const price = "price_fixture_" + plan + "_" + cycle;
  const metadata = { project, intent_id: intentId, workspace_id: workspace, plan_id: plan, cycle };
  const intent = { id: intentId, workspace_id: workspace, account_id: "acct_fixture",
    livemode: false, plan, cycle, price_id: price, amount_minor: amount, session_id: "cs_test_fixture" };
  const sub = { id: "sub_fixture", metadata, customer: "cus_fixture", livemode: false,
    items: { data: [{ price: { id: price }, quantity: 1 }], has_more: false } };
  const invoice = { id: "in_first", subscription: sub.id, livemode: false, status: "paid", paid: true,
    paid_out_of_band: false, currency: "thb", amount_paid: amount, amount_remaining: 0,
    subtotal: amount, tax: Math.round(amount * 7 / 107), customer: sub.customer,
    charge: "ch_fixture", payment_intent: "pi_fixture",
    lines: { has_more: false, data: [{ price: { id: price }, quantity: 1, proration: false,
      amount, period: { end: 1900000000 } }] } };
  const payment = { status: "succeeded", livemode: false, amount_received: amount, currency: "thb",
    customer: sub.customer, latest_charge: "ch_fixture" };
  const charge = { id: invoice.charge, invoice: invoice.id, payment_intent: invoice.payment_intent,
    livemode: false, currency: "thb", customer: sub.customer, status: "succeeded",
    paid: true, captured: true, amount, amount_captured: amount, refunded: false };
  const session = { id: intent.session_id, metadata, client_reference_id: intent.id, livemode: false,
    status: "complete", payment_status: "paid", subscription: sub.id, customer: sub.customer };
  const state = { invoice, payment, charge, sub, intent, session, calls: [], applied: new Set(),
    event: { id: "evt_fixture", type: "invoice.paid", api_version: "2025-02-24.acacia",
      livemode: false, data: { object: invoice } } };
  let handler;
  const stripe = {
    webhooks: { constructEventAsync: async (_body, sig) => {
      if (sig !== "fixture-signature") throw new Error("bad_signature");
      return state.event;
    } },
    subscriptions: { retrieve: async () => state.sub },
    paymentIntents: { retrieve: async () => state.payment },
    charges: { retrieve: async () => state.charge },
    checkout: { sessions: { retrieve: async () => state.session } },
  };
  const admin = {
    from: (table) => {
      assert.equal(table, "ceo_stripe_checkout_intents");
      const q = { select: () => q, eq: () => q, single: async () => ({ data: state.intent, error: null }) };
      return q;
    },
    rpc: async (name, args) => {
      assert.equal(name, "ceo_stripe_apply_invoice");
      state.calls.push(args);
      const duplicate = state.applied.has(args.p_invoice);
      state.applied.add(args.p_invoice);
      return { data: duplicate ? "duplicate" : "applied", error: null };
    },
  };
  runInNewContext(code, {
    Promise, Set, Date, Number, Response, Request, Error,
    console: { error: () => {} }, PROJECT: project,
    objectId, uuid: (v) => v === intentId,
    Stripe: { createSubtleCryptoProvider: () => ({}) },
    configuration: () => ({ stripe, signingSecret: "fixture", account: intent.account_id, livemode: false }),
    assertAccount: async () => {},
    createClient: () => admin,
    Deno: { env: { get: () => "fixture" }, serve: (fn) => { handler = fn; } },
    fetch: () => { throw new Error("network_forbidden"); },
  });
  state.request = (sig = "fixture-signature") => handler(new Request("https://fixture.invalid/webhook",
    { method: "POST", body: "fixture", headers: { "stripe-signature": sig } }));
  return state;
}

for (const [plan, monthly] of [["starter", 79000], ["growth", 149000], ["scale", 590000]]) {
  for (const [cycle, amount] of [["monthly", monthly], ["yearly", monthly * 10]]) {
    test(plan + "/" + cycle + " initial + retry + renewal", async () => {
      const f = fixture(plan, cycle, amount);
      const first = await f.request();
      assert.equal(first.status, 200); assert.equal(await first.text(), "applied");
      assert.equal(f.calls[0].p_amount, amount); assert.equal(f.calls[0].p_intent, intentId);
      assert.equal(f.calls[0].p_customer, "cus_fixture");
      const retry = await f.request();
      assert.equal(await retry.text(), "duplicate"); assert.equal(f.applied.size, 1);
      f.invoice.id = "in_renewal"; f.charge.invoice = f.invoice.id;
      f.invoice.charge = "ch_renewal"; f.charge.id = f.invoice.charge;
      f.payment.latest_charge = f.charge.id;
      f.invoice.payment_intent = "pi_renewal"; f.charge.payment_intent = f.invoice.payment_intent;
      f.invoice.lines.data[0].period.end += 2592000;
      const renewal = await f.request();
      assert.equal(renewal.status, 200); assert.equal(await renewal.text(), "applied");
      assert.equal(f.applied.size, 2);
    });
  }
}

const mismatches = [
  ["invoice different charge", f => { f.invoice.charge = "ch_other"; }],
  ["retrieved different charge ID", f => { f.charge.id = "ch_other"; }],
  ["charge belongs to other invoice", f => { f.charge.invoice = "in_other"; }],
  ["customer mismatch", f => { f.charge.customer = "cus_other"; }],
  ["currency mismatch", f => { f.charge.currency = "usd"; }],
  ["charge still pending", f => { f.charge.status = "pending"; }],
  ["charge not paid", f => { f.charge.paid = false; }],
  ["charge not captured", f => { f.charge.captured = false; }],
  ["partial capture", f => { f.charge.amount_captured -= 100; }],
  ["wrong captured amount", f => { f.charge.amount_captured += 100; }],
  ["wrong charge amount", f => { f.charge.amount -= 100; }],
  ["fully refunded", f => { f.charge.refunded = true; }],
  ["wrong payment intent", f => { f.charge.payment_intent = "pi_other"; }],
  ["wrong charge mode", f => { f.charge.livemode = true; }],
  ["wrong event mode", f => { f.event.livemode = true; }],
  ["wrong price", f => { f.invoice.lines.data[0].price.id = "price_other"; }],
  ["wrong VAT", f => { f.invoice.tax -= 1; }],
  ["outside Stripe payment", f => { f.invoice.paid_out_of_band = true; }],
];
for (const [label, change] of mismatches) {
  test(label + " cannot grant entitlement", async () => {
    const f = fixture("starter", "monthly", 79000);
    change(f);
    const response = await f.request();
    assert.ok(response.status >= 400);
    assert.equal(f.calls.length, 0);
  });
}
test("invalid simulated signature cannot grant entitlement", async () => {
  const f = fixture("starter", "monthly", 79000);
  assert.equal((await f.request("invalid")).status, 401);
  assert.equal(f.calls.length, 0);
});
