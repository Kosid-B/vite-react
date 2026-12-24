// Offline regression: execute the actual Edge Function handler with synthetic
// provider/DB adapters. No Stripe API, Supabase, crypto validation, or GA calls.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { test } from "node:test";

const source = process.env.CEO_WEBHOOK_SOURCE
  ? readFileSync(process.env.CEO_WEBHOOK_SOURCE, "utf8")
  : readFileSync(new URL("../supabase/functions/_shared/ceoStripeWebhookHandler.ts", import.meta.url), "utf8")
    + "\n" + readFileSync(new URL("../supabase/functions/ceo-stripe-webhook/index.ts", import.meta.url), "utf8");
const code = stripTypeScriptTypes(source.replace(/^import .*;\r?$/gm, "").replace(/^export /gm, ""));
const project = "ceo-ai-thailand";
const intentId = "11111111-1111-4111-8111-111111111111";
const workspace = "22222222-2222-4222-8222-222222222222";
const objectId = (v) => typeof v === "string" ? v : v?.id ?? "";

function fixture(plan, cycle, amount) {
  const price = "price_fixture_" + plan + "_" + cycle;
  // Synthetic calendar periods, including nonuniform months and leap-day years.
  const periods = (cycle === "monthly"
    ? ["2030-01-31T00:00:00Z", "2030-02-28T00:00:00Z", "2030-03-31T00:00:00Z"]
    : ["2032-02-29T00:00:00Z", "2033-02-28T00:00:00Z", "2034-02-28T00:00:00Z"]
  ).map(s => Date.parse(s) / 1000);
  const metadata = { project, intent_id: intentId, workspace_id: workspace, plan_id: plan, cycle };
  const intent = { id: intentId, workspace_id: workspace, account_id: "acct_fixture",
    livemode: false, plan, cycle, price_id: price, amount_minor: amount, session_id: "cs_test_fixture" };
  const sub = { id: "sub_fixture", metadata, customer: "cus_fixture", livemode: false,
    current_period_start: periods[0], current_period_end: periods[1],
    items: { data: [{ id: "si_fixture", price: { id: price, recurring: {
      interval: cycle === "monthly" ? "month" : "year", interval_count: 1 } }, quantity: 1 }], has_more: false } };
  const invoice = { id: "in_first", subscription: sub.id, livemode: false, status: "paid", paid: true,
    billing_reason: "subscription_create",
    paid_out_of_band: false, currency: "thb", amount_paid: amount, amount_remaining: 0,
    subtotal: amount, tax: Math.round(amount * 7 / 107), customer: sub.customer,
    charge: "ch_fixture", payment_intent: "pi_fixture",
    lines: { has_more: false, data: [{ type: "subscription", subscription: sub.id,
      subscription_item: sub.items.data[0].id, price: { id: price }, quantity: 1, proration: false,
      amount, period: { start: periods[0], end: periods[1] } }] } };
  const payment = { status: "succeeded", livemode: false, amount_received: amount, currency: "thb",
    customer: sub.customer, latest_charge: "ch_fixture" };
  const charge = { id: invoice.charge, invoice: invoice.id, payment_intent: invoice.payment_intent,
    livemode: false, currency: "thb", customer: sub.customer, status: "succeeded",
    paid: true, captured: true, amount, amount_captured: amount, amount_refunded: 0, refunded: false };
  const session = { id: intent.session_id, metadata, client_reference_id: intent.id, livemode: false,
    mode: "subscription", invoice: invoice.id, status: "complete", payment_status: "paid", subscription: sub.id, customer: sub.customer };
  const state = { invoice, payment, charge, sub, intent, session, periods, calls: [], applied: new Set(), refunds: [], refundPages: null,
    sharedMerchant: false, providerReads: [], dbReads: 0,
    event: { id: "evt_fixture", type: "invoice.paid", api_version: "2025-02-24.acacia",
      livemode: false, data: { object: invoice } } };
  let handler;
  const stripe = {
    webhooks: { constructEventAsync: async (_body, sig) => {
      if (sig !== "fixture-signature") throw new Error("bad_signature");
      return state.event;
    } },
    subscriptions: { retrieve: async () => { state.providerReads.push("subscription"); return state.sub; } },
    invoices: { retrieve: async () => { state.providerReads.push("invoice"); return state.invoice; } },
    refunds: {
      retrieve: async (id) => { state.providerReads.push("refund"); return state.refunds.find(r => r.id === id); },
      list: async ({starting_after}) => state.refundPages
        ? state.refundPages[starting_after ?? "first"] : {data: state.refunds, has_more: false},
    },
    paymentIntents: { retrieve: async () => state.payment },
    charges: { retrieve: async () => { state.providerReads.push("charge"); return state.charge; } },
    checkout: { sessions: { retrieve: async () => state.session } },
  };
  const admin = {
    from: (table) => {
      state.dbReads++;
      assert.equal(table, "ceo_stripe_checkout_intents");
      const q = { select: () => q, eq: () => q, single: async () => ({ data: state.intent, error: null }) };
      return q;
    },
    rpc: async (name, args) => {
      if (name === "ceo_stripe_cancel_subscription_v2") {
        state.calls.push(args); return {data:"canceled",error:null};
      }
      assert.equal(name, "ceo_stripe_reconcile_invoice_v2");
      state.calls.push(args);
      const duplicate = state.applied.has(args.p_invoice);
      state.applied.add(args.p_invoice);
      const total = args.p_refunds.reduce((sum, r) => sum + r.amount, 0);
      return { data: args.p_subscription_canceled ? "canceled" : total === args.p_amount ? "refunded"
        : total > 0 ? "recorded" : duplicate ? "duplicate" : "applied", error: null };
    },
  };
  runInNewContext(code, {
    Promise, Set, Date, Number, Response, Request, Error,
    console: { error: () => {} }, PROJECT: project,
    objectId, uuid: (v) => v === intentId,
    Stripe: { createSubtleCryptoProvider: () => ({}) },
    configuration: () => ({ stripe, signingSecret: "fixture", account: intent.account_id, livemode: intent.livemode,
      sharedMerchant: state.sharedMerchant, prices: { [plan + "_" + cycle]: price } }),
    assertAccount: async () => { state.providerReads.push("account"); },
    createClient: () => admin,
    Deno: { env: { get: () => "fixture" }, serve: (fn) => { handler = fn; } },
    fetch: () => { throw new Error("network_forbidden"); },
  });
  state.request = (sig = "fixture-signature") => handler(new Request("https://fixture.invalid/webhook",
    { method: "POST", body: "fixture", headers: { "stripe-signature": sig } }));
  return state;
}

function companyFixture() {
  const f = fixture("growth", "yearly", 1490000);
  f.sharedMerchant = true;
  for (const obj of [f.intent, f.sub, f.invoice, f.payment, f.charge, f.session, f.event]) obj.livemode = true;
  f.event.api_version = "2025-01-27.acacia";
  return f;
}

test("company Live: unrelated invoice snapshot ignored before provider or DB reads", async () => {
  const f = companyFixture();
  f.event.data.object = { id: "in_other", lines: { data: [{ price: { id: "price_other" } }] } };
  const response = await f.request();
  assert.equal(await response.text(), "ignored");
  assert.equal(f.providerReads.length, 0);
  assert.equal(f.dbReads, 0);
  assert.equal(f.calls.length, 0);
});

test("company Live: another project's subscription metadata wins over a CEO-looking price", async () => {
  const f = companyFixture();
  f.invoice.subscription_details = { metadata: { project: "other-project" } };
  const response = await f.request();
  assert.equal(await response.text(), "ignored");
  assert.equal(f.providerReads.length, 0);
  assert.equal(f.dbReads, 0);
});

test("company Live: CEO invoice price and verified provider/intent allow reconciliation", async () => {
  const f = companyFixture();
  const response = await f.request();
  assert.equal(await response.text(), "applied");
  assert.equal(f.calls.length, 1);
});

test("company Live: spoofed CEO metadata cannot grant a different price", async () => {
  const f = companyFixture();
  f.invoice.subscription_details = { metadata: { project } };
  f.invoice.lines.data[0].price.id = "price_other";
  const response = await f.request();
  assert.equal(response.status, 500);
  assert.equal(f.calls.length, 0);
});

test("company Live: unrelated cancellation and refund metadata ignored without readback", async () => {
  for (const type of ["customer.subscription.deleted", "checkout.session.expired", "refund.created", "refund.updated"]) {
    const f = companyFixture();
    f.event.type = type;
    f.event.data.object = { id: "other_fixture", metadata: { project: "other-project" } };
    assert.equal(await (await f.request()).text(), "ignored");
    assert.equal(f.providerReads.length, 0);
    assert.equal(f.dbReads, 0);
  }
});

function advanceRenewal(f) {
  f.invoice.id = "in_renewal"; f.charge.invoice = f.invoice.id;
  f.invoice.billing_reason = "subscription_cycle";
  f.invoice.charge = "ch_renewal"; f.charge.id = f.invoice.charge;
  f.payment.latest_charge = f.charge.id;
  f.invoice.payment_intent = "pi_renewal"; f.charge.payment_intent = f.invoice.payment_intent;
  f.invoice.lines.data[0].period = { start: f.periods[1], end: f.periods[2] };
  f.sub.current_period_start = f.periods[1]; f.sub.current_period_end = f.periods[2];
}

for (const [plan, monthly] of [["starter", 79000], ["growth", 149000], ["scale", 590000]]) {
  for (const [cycle, amount] of [["monthly", monthly], ["yearly", monthly * 10]]) {
    test(plan + "/" + cycle + " initial + retry + renewal", async () => {
      const f = fixture(plan, cycle, amount);
      const first = await f.request();
      assert.equal(first.status, 200); assert.equal(await first.text(), "applied");
      assert.equal(f.calls[0].p_amount, amount); assert.equal(f.calls[0].p_intent, intentId);
      assert.equal(f.calls[0].p_customer, "cus_fixture");
      assert.equal(f.calls[0].p_period_end, new Date(f.periods[1] * 1000).toISOString());
      const retry = await f.request();
      assert.equal(await retry.text(), "duplicate"); assert.equal(f.applied.size, 1);
      advanceRenewal(f);
      const renewal = await f.request();
      assert.equal(renewal.status, 200); assert.equal(await renewal.text(), "applied");
      assert.equal(f.applied.size, 2); assert.equal(f.calls[2].p_initial_invoice,"in_first");
      assert.equal(f.calls[2].p_period_end, new Date(f.periods[2] * 1000).toISOString());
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
  ["full refund without verified list", f => { f.charge.refunded = true; f.charge.amount_refunded = f.charge.amount; }],
  ["wrong payment intent", f => { f.charge.payment_intent = "pi_other"; }],
  ["wrong charge mode", f => { f.charge.livemode = true; }],
  ["wrong event mode", f => { f.event.livemode = true; }],
  ["wrong event version", f => { f.event.api_version = "2025-03-31.basil"; }],
  ["wrong price", f => { f.invoice.lines.data[0].price.id = "price_other"; }],
  ["wrong VAT", f => { f.invoice.tax -= 1; }],
  ["invalid billing period", f => { f.invoice.lines.data[0].period.start=f.invoice.lines.data[0].period.end; }],
  ["manual billing reason", f => { f.invoice.billing_reason = "manual"; }],
  ["invoiceitem line with matching price", f => { f.invoice.lines.data[0].type = "invoiceitem"; }],
  ["wrong retrieved subscription ID", f => { f.sub.id = "sub_other"; }],
  ["wrong line subscription item", f => { f.invoice.lines.data[0].subscription_item = "si_other"; }],
  ["missing line subscription item", f => { f.invoice.lines.data[0].subscription_item = null; }],
  ["wrong line subscription", f => { f.invoice.lines.data[0].subscription = "sub_other"; }],
  ["wrong recurring interval", f => { f.sub.items.data[0].price.recurring.interval = "year"; }],
  ["wrong recurring interval count", f => { f.sub.items.data[0].price.recurring.interval_count = 2; }],
  ["missing proration status", f => { delete f.invoice.lines.data[0].proration; }],
  ["initial invoice mislabeled as cycle", f => { f.invoice.billing_reason = "subscription_cycle"; }],
  ["missing initial Checkout invoice", f => { f.session.invoice=null; }],
  ["wrong session ID", f => { f.session.id="cs_other"; }],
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
test("renewal invoice mislabeled as subscription_create cannot extend entitlement", async () => {
  const f = fixture("starter", "monthly", 79000);
  assert.equal(await (await f.request()).text(), "applied");
  advanceRenewal(f); f.invoice.billing_reason = "subscription_create";
  assert.equal((await f.request()).status, 500);
  assert.equal(f.calls.length, 1); assert.equal(f.applied.size, 1);
});
test("nullable line subscription still requires matching Acacia subscription item", async () => {
  const f = fixture("starter", "monthly", 79000);
  f.invoice.lines.data[0].subscription = null;
  assert.equal(await (await f.request()).text(), "applied");
  assert.equal(f.calls.length, 1);
});
test("failed renewal cannot extend entitlement; later successful retry can extend", async () => {
  const f = fixture("starter", "monthly", 79000);
  assert.equal(await (await f.request()).text(), "applied");
  advanceRenewal(f);
  f.event.type = "invoice.payment_failed"; f.invoice.status = "open"; f.invoice.paid = false;
  f.invoice.amount_paid = 0; f.invoice.amount_remaining = 79000; f.payment.status = "requires_payment_method";
  f.charge.status = "failed"; f.charge.paid = false; f.charge.captured = false;
  const failed = await f.request(); assert.equal(failed.status, 200);
  assert.equal(await failed.text(), "payment_failed_not_applied");
  assert.equal(f.calls.length, 1); assert.equal(f.applied.size, 1);
  f.event.type = "invoice.paid"; f.invoice.status = "paid"; f.invoice.paid = true;
  f.invoice.amount_paid = 79000; f.invoice.amount_remaining = 0; f.payment.status = "succeeded";
  f.charge.status = "succeeded"; f.charge.paid = true; f.charge.captured = true;
  assert.equal(await (await f.request()).text(), "applied");
  assert.equal(f.calls.length, 2); assert.equal(f.applied.size, 2);
  assert.equal(f.calls[1].p_period_end, new Date(f.periods[2] * 1000).toISOString());
});
test("invalid simulated signature cannot grant entitlement", async () => {
  const f = fixture("starter", "monthly", 79000);
  assert.equal((await f.request("invalid")).status, 401);
  assert.equal(f.calls.length, 0);
});

function refund(f, id, amount, status = "succeeded") {
  return { id, amount, status, charge: f.charge.id, payment_intent: f.invoice.payment_intent, currency: "thb" };
}
function setRefunds(f, refunds) {
  f.refunds = refunds;
  f.charge.amount_refunded = refunds.filter(r => r.status === "succeeded").reduce((s,r) => s + r.amount, 0);
  f.charge.refunded = f.charge.amount_refunded === f.charge.amount;
}
function refundEvent(f, id) {
  f.event = {...f.event, type: "refund.updated", data: {object: {id}}};
}
test("company Live: refund without project metadata stops at unrelated invoice", async () => {
  const f = companyFixture();
  f.invoice.subscription_details = { metadata: { project: "other-project" } };
  setRefunds(f, [refund(f, "re_other", 10000)]);
  refundEvent(f, "re_other");
  const response = await f.request();
  assert.equal(await response.text(), "ignored");
  assert.deepEqual(f.providerReads, ["account", "refund", "charge", "invoice"]);
  assert.equal(f.dbReads, 0);
  assert.equal(f.calls.length, 0);
});
test("company Live: refund before paid invoice reconciles the exact CEO charge", async () => {
  const f = companyFixture();
  setRefunds(f, [refund(f, "re_ceo", 1490000)]);
  refundEvent(f, "re_ceo");
  const response = await f.request();
  assert.equal(await response.text(), "refunded");
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].p_refunds[0].amount, 1490000);
});
test("full refund before first invoice: one atomic RPC, full refund passed, no activation outcome", async () => {
  const f = fixture("starter", "monthly", 79000);
  setRefunds(f,[refund(f,"re_full",79000)]); refundEvent(f,"re_full");
  const res = await f.request(); assert.equal(res.status,200); assert.equal(await res.text(),"refunded");
  assert.equal(f.calls.length,1); assert.equal(f.calls[0].p_refunds[0].amount,79000);
  f.event = {...f.event,type:"invoice.paid",data:{object:{id:f.invoice.id}}};
  assert.equal(await (await f.request()).text(),"refunded");
  assert.equal(f.calls[1].p_refunds[0].id,"re_full");
});
test("partial refund after paid event forwards original gross and exact refund", async () => {
  const f=fixture("growth","monthly",149000); assert.equal(await (await f.request()).text(),"applied");
  setRefunds(f,[refund(f,"re_part",10000)]); refundEvent(f,"re_part");
  assert.equal(await (await f.request()).text(),"recorded");
  assert.equal(f.calls[1].p_amount,149000); assert.equal(f.calls[1].p_refunds[0].amount,10000);
});
test("historical invoice refund uses provider line period even after subscription advances", async () => {
  const f = fixture("starter", "yearly", 790000);
  f.sub.current_period_start = f.periods[1]; f.sub.current_period_end = f.periods[2];
  setRefunds(f,[refund(f,"re_full",790000)]); refundEvent(f,"re_full");
  assert.equal(await (await f.request()).text(), "refunded");
  assert.equal(f.calls[0].p_period_end, new Date(f.periods[1] * 1000).toISOString());
});
test("cumulative partials paginate to fully refunded", async () => {
  const f=fixture("starter","monthly",79000);
  const a=refund(f,"re_a",10000), b=refund(f,"re_b",69000); setRefunds(f,[a,b]);
  f.refundPages={first:{data:[a],has_more:true},re_a:{data:[b],has_more:false}}; refundEvent(f,"re_b");
  assert.equal(await (await f.request()).text(),"refunded");
  assert.equal(f.calls[0].p_refunds.length,2);
});
test("pending refund never calls reconciliation", async () => {
  const f=fixture("starter","monthly",79000);
  setRefunds(f,[refund(f,"re_pending",79000,"pending")]); refundEvent(f,"re_pending");
  assert.equal(await (await f.request()).text(),"refund_not_final"); assert.equal(f.calls.length,0);
});
for (const [label, mutate] of [
  ["provider refund total inconsistent",f=>{f.charge.amount_refunded=20;}],
  ["refund currency mismatch",f=>{f.refunds[0].currency="usd";}],
  ["refund charge mismatch",f=>{f.refunds[0].charge="ch_wrong";}],
  ["refund PaymentIntent mismatch",f=>{f.refunds[0].payment_intent="pi_wrong";}],
  ["duplicate provider refund",f=>{f.refunds.push(f.refunds[0]);}],
  ["incomplete refund pagination",f=>{f.refundPages={first:{data:[],has_more:true}};}],
  ["refund triggering ID absent from list",f=>{f.refundPages={first:{data:[],has_more:false}};}],
]) {
  test(label+" retries and no RPC",async()=>{
    const f=fixture("starter","monthly",79000);setRefunds(f,[refund(f,"re_part",10000)]);refundEvent(f,"re_part");
    mutate(f);const res=await f.request();assert.equal(res.status,500);assert.equal(f.calls.length,0);
  });
}
test("canceled provider subscription readback is passed to atomic RPC",async()=>{
  const f=fixture("starter","monthly",79000); f.sub.status="canceled";
  assert.equal(await (await f.request()).text(),"canceled");
  assert.equal(f.calls[0].p_subscription_canceled,true);
});

test("subscription.deleted before first paid event binds verified checkout",async()=>{
  const f=fixture("starter","monthly",79000);f.sub.status="canceled";
  f.event={...f.event,type:"customer.subscription.deleted",data:{object:{id:f.sub.id}}};
  assert.equal(await (await f.request()).text(),"canceled");
  assert.equal(f.calls[0].p_session,f.session.id);assert.equal(f.calls[0].p_customer,f.sub.customer);
});
test("subscription.deleted from another checkout cannot call cancel RPC",async()=>{
  const f=fixture("starter","monthly",79000);f.sub.status="canceled";
  f.event={...f.event,type:"customer.subscription.deleted",data:{object:{id:f.sub.id}}};
  f.session.customer="cus_other";
  assert.equal((await f.request()).status,500);assert.equal(f.calls.length,0);
});
