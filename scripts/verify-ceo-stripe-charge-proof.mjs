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
      amount, period: { start: 1897408000, end: 1900000000 } }] } };
  const payment = { status: "succeeded", livemode: false, amount_received: amount, currency: "thb",
    customer: sub.customer, latest_charge: "ch_fixture" };
  const charge = { id: invoice.charge, invoice: invoice.id, payment_intent: invoice.payment_intent,
    livemode: false, currency: "thb", customer: sub.customer, status: "succeeded",
    paid: true, captured: true, amount, amount_captured: amount, amount_refunded: 0, refunded: false };
  const session = { id: intent.session_id, metadata, client_reference_id: intent.id, livemode: false,
    mode: "subscription", invoice: invoice.id, status: "complete", payment_status: "paid", subscription: sub.id, customer: sub.customer };
  const state = { invoice, payment, charge, sub, intent, session, calls: [], applied: new Set(), refunds: [], refundPages: null,
    event: { id: "evt_fixture", type: "invoice.paid", api_version: "2025-02-24.acacia",
      livemode: false, data: { object: invoice } } };
  let handler;
  const stripe = {
    webhooks: { constructEventAsync: async (_body, sig) => {
      if (sig !== "fixture-signature") throw new Error("bad_signature");
      return state.event;
    } },
    subscriptions: { retrieve: async () => state.sub },
    invoices: { retrieve: async () => state.invoice },
    refunds: {
      retrieve: async (id) => state.refunds.find(r => r.id === id),
      list: async ({starting_after}) => state.refundPages
        ? state.refundPages[starting_after ?? "first"] : {data: state.refunds, has_more: false},
    },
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
      f.invoice.lines.data[0].period.start += 2592000; f.invoice.lines.data[0].period.end += 2592000;
      const renewal = await f.request();
      assert.equal(renewal.status, 200); assert.equal(await renewal.text(), "applied");
      assert.equal(f.applied.size, 2); assert.equal(f.calls[2].p_initial_invoice,"in_first");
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
  ["wrong price", f => { f.invoice.lines.data[0].price.id = "price_other"; }],
  ["wrong VAT", f => { f.invoice.tax -= 1; }],
  ["invalid billing period", f => { f.invoice.lines.data[0].period.start=1900000000; }],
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
