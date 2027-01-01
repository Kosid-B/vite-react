// Shared signed Stripe webhook handler for explicitly selected merchant profiles.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";
import { assertAccount, configuration, objectId, PROJECT, uuid, type Intent } from "./ceoStripe.ts";
import type { StripeProfile } from "./ceoStripeGate.ts";

type Admin = ReturnType<typeof createClient>;
const cryptoProvider = Stripe.createSubtleCryptoProvider();

async function getIntent(admin: Admin, metadata: Stripe.Metadata | null): Promise<Intent | null> {
  if (metadata?.project !== PROJECT) return null;
  if (!uuid(metadata.intent_id)) throw new Error("invalid_intent");
  const { data, error } = await admin.from("ceo_stripe_checkout_intents").select("*").eq("id", metadata.intent_id).single();
  if (error || !data) throw new Error("intent_not_found");
  const intent = data as Intent;
  if (intent.workspace_id !== metadata.workspace_id || intent.plan !== metadata.plan_id || intent.cycle !== metadata.cycle)
    throw new Error("intent_metadata_mismatch");
  return intent;
}

// Stripe delivers account-scoped events on a shared merchant. Route signed invoice
// snapshots by CEO metadata or the exact CEO price allowlist before provider readback.
// Full subscription/intent/amount proof remains mandatory below.
function sharedInvoiceMatchesProject(invoice: Stripe.Invoice, prices: Record<string, string>): boolean {
  const project = invoice.subscription_details?.metadata?.project;
  if (project) return project === PROJECT;
  const allowed = Object.values(prices);
  return invoice.lines?.data.some(line => allowed.includes(line.price?.id ?? "")) ?? false;
}

export const ceoStripeWebhookHandler = (profile: StripeProfile) => async (req: Request) => {
  if (req.method !== "POST") return new Response("method_not_allowed", { status: 405 });
  const config = configuration("webhook", profile);
  if (!config) return new Response("not_configured", { status: 503 });
  let event: Stripe.Event;
  try {
    event = await config.stripe.webhooks.constructEventAsync(await req.text(), req.headers.get("stripe-signature") ?? "",
      config.signingSecret, undefined, cryptoProvider);
  } catch { return new Response("bad_signature", { status: 401 }); }
  // The Sandbox dashboard exposes the February Acacia release, a non-breaking monthly update.
  // Keep the live webhook pinned to the original API version until live acceptance testing.
  const expectedEventVersion = config.livemode ? "2025-01-27.acacia" : "2025-02-24.acacia";
  if (event.api_version !== expectedEventVersion || event.livemode !== config.livemode ||
    (event.account && event.account !== config.account))
    return new Response("wrong_account_or_mode", { status: 400 });
  if (config.sharedMerchant) {
    if (event.type === "invoice.paid" && !sharedInvoiceMatchesProject(event.data.object, config.prices))
      return new Response("ignored", { status: 200 });
    if ((event.type === "customer.subscription.deleted" || event.type === "checkout.session.expired") &&
      event.data.object.metadata?.project !== PROJECT) return new Response("ignored", { status: 200 });
    if ((event.type === "refund.created" || event.type === "refund.updated") &&
      event.data.object.metadata?.project && event.data.object.metadata.project !== PROJECT)
      return new Response("ignored", { status: 200 });
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let stage = "account";
  try {
    await assertAccount(config, "webhook");

    // A failed attempt cannot extend paid_through or grant an entitlement. A later
    // successful retry is reconciled only through invoice.paid. Server-side lapse
    // enforcement and the existing grace-period policy are separate release gates.
    if (event.type === "invoice.payment_failed") {
      return new Response("payment_failed_not_applied", { status: 200 });
    }

    if (event.type === "checkout.session.expired") {
      const session = event.data.object;
      const intent = await getIntent(admin, session.metadata);
      if (!intent) return new Response("ignored", { status: 200 });
      if (intent.account_id !== config.account || intent.livemode !== config.livemode ||
        intent.session_id !== session.id || session.status !== "expired" || session.payment_status === "paid")
        throw new Error("session_mapping_mismatch");
      const { error } = await admin.from("ceo_stripe_checkout_intents").update({ state: "expired" })
        .eq("id", intent.id).eq("state", "pending").eq("session_id", session.id);
      if (error) throw error;
      return new Response("expired", { status: 200 });
    }

    if (event.type === "customer.subscription.deleted") {
      const sub = await config.stripe.subscriptions.retrieve(event.data.object.id);
      if (sub.id !== event.data.object.id) throw new Error("subscription_mapping_mismatch");
      const intent = await getIntent(admin, sub.metadata);
      if (!intent) return new Response("ignored", { status: 200 });
      if (intent.account_id !== config.account || intent.livemode !== config.livemode || sub.livemode !== config.livemode ||
          sub.status !== "canceled" || !intent.session_id ||
          (intent.subscription_id && intent.subscription_id !== sub.id) ||
          (intent.customer_id && intent.customer_id !== objectId(sub.customer))) throw new Error("subscription_mapping_mismatch");
      const session = await config.stripe.checkout.sessions.retrieve(intent.session_id);
      if (session.id !== intent.session_id || session.metadata?.project !== PROJECT ||
          session.metadata?.intent_id !== intent.id || session.client_reference_id !== intent.id ||
          session.livemode !== config.livemode || session.status !== "complete" ||
          objectId(session.subscription) !== sub.id || objectId(session.customer) !== objectId(sub.customer))
        throw new Error("checkout_mapping_mismatch");
      const { data: cancellation, error } = await admin.rpc("ceo_stripe_cancel_subscription_v2", {
        p_intent: intent.id, p_account: config.account, p_live: config.livemode,
        p_session: session.id, p_subscription: sub.id, p_customer: objectId(sub.customer),
      });
      if (error) throw error;
      if (cancellation === "canceled" && config.livemode) {
        const { data: plan } = await admin.from("workspace_plan").select("plan").eq("workspace_id", intent.workspace_id).maybeSingle();
        if (plan?.plan === "free") await notifyOwner(admin, intent, "แพ็ก CEO AI Thailand ถูกยกเลิกแล้ว", "แพ็กของคุณถูกยกเลิกและกลับสู่ Free แล้ว");
      }
      return new Response("canceled", { status: 200 });
    }

    // Both events reconcile the same invoice and successful refunds atomically.
    // Never issue a refund from this handler; Stripe has already processed it.
    let invoice: Stripe.Invoice;
    let triggeringRefund: Stripe.Refund | null = null;
    if (event.type === "refund.created" || event.type === "refund.updated") {
      triggeringRefund = await config.stripe.refunds.retrieve(event.data.object.id);
      if (triggeringRefund.id !== event.data.object.id) throw new Error("refund_id_mismatch");
      if (triggeringRefund.status !== "succeeded") return new Response("refund_not_final", { status: 200 });
      const chargeId = objectId(triggeringRefund.charge);
      if (!chargeId) throw new Error("refund_missing_charge");
      const charge = await config.stripe.charges.retrieve(chargeId);
      if (charge.id !== chargeId || charge.livemode !== config.livemode) throw new Error("refund_charge_mismatch");
      const invoiceId = objectId(charge.invoice);
      if (!invoiceId) return new Response("ignored", { status: 200 });
      invoice = await config.stripe.invoices.retrieve(invoiceId);
      if (invoice.id !== invoiceId) throw new Error("refund_invoice_mismatch");
    } else if (event.type === "invoice.paid") {
      // Read current provider state: a delayed event may predate a refund.
      invoice = await config.stripe.invoices.retrieve(event.data.object.id);
      if (invoice.id !== event.data.object.id) throw new Error("invoice_id_mismatch");
    } else {
      return new Response("ignored", { status: 200 });
    }
    // A refund can precede invoice.paid and lack metadata. Read its charge/invoice
    // linkage, then stop here for unrelated invoices before subscription or DB reads.
    if (config.sharedMerchant && !sharedInvoiceMatchesProject(invoice, config.prices))
      return new Response("ignored", { status: 200 });
    const subscriptionId = objectId(invoice.subscription);
    if (!subscriptionId) return new Response("ignored", { status: 200 });
    const sub = await config.stripe.subscriptions.retrieve(subscriptionId);
    if (sub.id !== subscriptionId) throw new Error("subscription_mapping_mismatch");
    const intent = await getIntent(admin, sub.metadata);
    if (!intent) return new Response("ignored", { status: 200 });
    // Keep the amount agreed at Checkout for existing subscriptions when the catalog changes.
    if (intent.account_id !== config.account || intent.livemode !== config.livemode || !intent.session_id ||
      invoice.livemode !== config.livemode || sub.livemode !== config.livemode ||
      invoice.status !== "paid" || !invoice.paid || invoice.paid_out_of_band || invoice.currency !== "thb" ||
      invoice.amount_paid !== intent.amount_minor ||
      invoice.amount_remaining !== 0 || invoice.subtotal !== intent.amount_minor ||
      invoice.tax !== Math.round(intent.amount_minor * 7 / 107) ||
      objectId(invoice.customer) !== objectId(sub.customer) ||
      sub.items.data.length !== 1 || sub.items.has_more || sub.items.data[0].price.id !== intent.price_id ||
      sub.items.data[0].quantity !== 1 || invoice.lines.has_more || invoice.lines.data.length !== 1 ||
      (invoice.billing_reason !== "subscription_create" && invoice.billing_reason !== "subscription_cycle"))
      throw new Error("invoice_verification_failed");
    const paymentIntentId = objectId(invoice.payment_intent);
    if (!paymentIntentId) throw new Error("missing_payment_intent");
    stage = "payment_intent";
    const payment = await config.stripe.paymentIntents.retrieve(paymentIntentId);
    if (payment.status !== "succeeded" || payment.livemode !== config.livemode ||
      payment.amount_received !== intent.amount_minor || payment.currency !== "thb" ||
      objectId(payment.customer) !== objectId(sub.customer)) throw new Error("payment_proof_mismatch");
    const paidChargeId = objectId(payment.latest_charge);
    if (!paidChargeId) throw new Error("missing_charge");
    stage = "charge_read";
    const paidCharge = await config.stripe.charges.retrieve(paidChargeId);
    // A paid invoice alone is insufficient: require its exact captured charge.
    if (objectId(invoice.charge) !== paidChargeId || paidCharge.id !== paidChargeId ||
      objectId(paidCharge.invoice) !== invoice.id || paidCharge.livemode !== config.livemode ||
      objectId(paidCharge.payment_intent) !== paymentIntentId ||
      objectId(paidCharge.customer) !== objectId(sub.customer) || paidCharge.currency !== "thb" ||
      paidCharge.status !== "succeeded" || paidCharge.paid !== true || paidCharge.captured !== true ||
      paidCharge.amount !== intent.amount_minor || paidCharge.amount_captured !== intent.amount_minor) throw new Error("charge_refunded_or_mismatch");
    const line = invoice.lines.data[0];
    const item = sub.items.data[0];
    // Acacia identifies the originating subscription item on the line itself.
    // A nullable line.subscription cannot replace the mandatory invoice->subscription
    // and line->subscription item bindings; if present it must also agree.
    if (line.type !== "subscription" || typeof item.id !== "string" || !item.id.startsWith("si_") ||
      objectId(line.subscription_item) !== item.id ||
      (line.subscription != null && objectId(line.subscription) !== sub.id) ||
      item.price.recurring?.interval !== (intent.cycle === "yearly" ? "year" : "month") ||
      item.price.recurring?.interval_count !== 1 ||
      line.price?.id !== intent.price_id || line.quantity !== 1 || line.proration !== false ||
      line.amount !== intent.amount_minor || !Number.isSafeInteger(line.period.start) ||
      !Number.isSafeInteger(line.period.end) || line.period.start >= line.period.end || line.period.start <= 0)
      throw new Error("invoice_line_mismatch");
    stage = "checkout_read";
    const session = await config.stripe.checkout.sessions.retrieve(intent.session_id);
    if (session.id !== intent.session_id || session.mode !== "subscription" || !objectId(session.invoice) ||
      session.metadata?.project !== PROJECT || session.metadata?.intent_id !== intent.id ||
      session.client_reference_id !== intent.id || session.livemode !== config.livemode ||
      session.status !== "complete" || session.payment_status !== "paid" ||
      objectId(session.subscription) !== sub.id || objectId(session.customer) !== objectId(sub.customer))
      throw new Error("checkout_mapping_mismatch");
    // The fixed-price, no-proration purchase policy allows exactly the initial
    // Checkout invoice or a regular renewal. Do not confuse a manual/update invoice
    // with a renewal or infer first payment from event order.
    if (invoice.billing_reason !== (invoice.id === objectId(session.invoice) ? "subscription_create" : "subscription_cycle"))
      throw new Error("invoice_billing_reason_mismatch");
    stage = "refund_read";
    const refunds: { id: string; amount: number }[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;
    // Paginate explicitly. An incomplete snapshot must retry, never grant on a guess.
    for (let page = 0; ; page++) {
      if (page >= 10) throw new Error("refund_pagination_limit");
      const list = await config.stripe.refunds.list({ charge: paidChargeId, limit: 100,
        ...(cursor ? { starting_after: cursor } : {}) });
      for (const refund of list.data) {
        if (!/^re_/.test(refund.id) || seen.has(refund.id) ||
            objectId(refund.charge) !== paidChargeId || objectId(refund.payment_intent) !== paymentIntentId ||
            refund.currency !== "thb" || !Number.isSafeInteger(refund.amount) || refund.amount <= 0 ||
            refund.amount > intent.amount_minor) throw new Error("refund_mapping_mismatch");
        seen.add(refund.id);
        if (refund.status === "succeeded") refunds.push({ id: refund.id, amount: refund.amount });
      }
      if (!list.has_more) break;
      cursor = list.data.at(-1)?.id;
      if (!cursor) throw new Error("refund_pagination_missing_cursor");
    }
    const refundTotal = refunds.reduce((sum, refund) => sum + refund.amount, 0);
    if (refundTotal !== paidCharge.amount_refunded || refundTotal > intent.amount_minor ||
        paidCharge.refunded !== (refundTotal === intent.amount_minor) ||
        (triggeringRefund && (!refunds.some(r => r.id === triggeringRefund!.id && r.amount === triggeringRefund!.amount) ||
         objectId(triggeringRefund.charge) !== paidChargeId ||
         objectId(triggeringRefund.payment_intent) !== paymentIntentId || triggeringRefund.currency !== "thb"))) {
      throw new Error("refund_snapshot_mismatch");
    }
    stage = "invoice_rpc";
    const { data, error } = await admin.rpc("ceo_stripe_reconcile_invoice_v2", {
      p_intent: intent.id, p_account: config.account, p_live: config.livemode,
      p_session: session.id, p_subscription: sub.id, p_customer: objectId(sub.customer),
      p_invoice: invoice.id, p_charge: paidChargeId, p_amount: invoice.amount_paid,
      p_period_end: new Date(line.period.end * 1000).toISOString(), p_refunds: refunds,
      p_subscription_canceled: sub.status === "canceled", p_initial_invoice: objectId(session.invoice),
    });
    if (error) throw error;
    if (data === "applied" && config.livemode) {
      await Promise.allSettled([
        notifyOwner(admin, intent, "ยืนยันการชำระเงิน CEO AI Thailand",
          "ชำระเงินสำเร็จ " + (invoice.amount_paid / 100).toLocaleString("th-TH") + " บาท แพ็ก " + intent.plan + " (" + intent.cycle + ") เปิดใช้งานแล้ว"),
        sendMail("support@b-tctraining.com", "[CEO AI] Stripe invoice paid", "Invoice " + invoice.id + " paid: " + (invoice.amount_paid / 100) + " THB"),
      ]);
    }
    if (!["applied", "duplicate", "recorded", "refunded", "canceled"].includes(data))
      throw new Error("unexpected_reconciliation_result");
    return new Response(data, { status: 200 });
  } catch (err) {
    // Retry provider/DB errors; do not tell Stripe payment was fulfilled when verification failed.
    const reason = err instanceof Error && /^[a-z_]{3,64}$/.test(err.message) ? err.message : "provider_or_db_error";
    const status = typeof err === "object" && err !== null && "statusCode" in err && typeof err.statusCode === "number" ? err.statusCode : 0;
    console.error("CEO Stripe event could not be verified or persisted", event.id, event.type, stage, reason, status);
    return new Response("not_applied", { status: 500 });
  }
};

async function notifyOwner(admin: Admin, intent: Intent, subject: string, body: string) {
  try {
    const { data: workspace } = await admin.from("workspaces").select("owner_id").eq("id", intent.workspace_id).maybeSingle();
    if (workspace?.owner_id !== intent.owner_id) return;
    const { data } = await admin.auth.admin.getUserById(intent.owner_id);
    if (data?.user?.email) await sendMail(data.user.email, subject, body);
  } catch { /* The invoice is already persisted; email failure cannot reverse fulfillment. */ }
}

async function sendMail(to: string, subject: string, body: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "CEO AI Thailand <noreply@ceoaithailand.org>", to: [to], subject, text: body }),
    });
  } catch { /* Transactional notifications are best effort. */ }
}
