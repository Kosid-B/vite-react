// verify_jwt = false: dedicated Stripe signing secret, persisted checkout mapping and atomic invoice fulfillment.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";
import { assertAccount, configuration, objectId, PROJECT, totalAmount, uuid, type Intent } from "../_shared/ceoStripe.ts";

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

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method_not_allowed", { status: 405 });
  const config = configuration("webhook");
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
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let stage = "account";
  try {
    await assertAccount(config);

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
      const sub = event.data.object;
      const intent = await getIntent(admin, sub.metadata);
      if (!intent) return new Response("ignored", { status: 200 });
      if (intent.account_id !== config.account || intent.livemode !== config.livemode || sub.status !== "canceled" ||
        intent.subscription_id !== sub.id || intent.customer_id !== objectId(sub.customer)) throw new Error("subscription_mapping_mismatch");
      const { data: cancellation, error } = await admin.rpc("ceo_stripe_cancel_subscription", {
        p_intent: intent.id, p_subscription: sub.id, p_customer: objectId(sub.customer),
      });
      if (error) throw error;
      if (cancellation === "canceled" && config.livemode) {
        const { data: plan } = await admin.from("workspace_plan").select("plan").eq("workspace_id", intent.workspace_id).maybeSingle();
        if (plan?.plan === "free") await notifyOwner(admin, intent, "แพ็ก CEO AI Thailand ถูกยกเลิกแล้ว", "แพ็กของคุณถูกยกเลิกและกลับสู่ Free แล้ว");
      }
      return new Response("canceled", { status: 200 });
    }

    if (event.type === "refund.created" || event.type === "refund.updated") {
      const refund = await config.stripe.refunds.retrieve(event.data.object.id);
      const chargeId = objectId(refund.charge);
      if (!chargeId) return new Response("ignored", { status: 200 });
      const charge = await config.stripe.charges.retrieve(chargeId);
      const invoiceId = objectId(charge.invoice);
      if (!invoiceId) return new Response("ignored", { status: 200 });
      const invoice = await config.stripe.invoices.retrieve(invoiceId);
      const subId = objectId(invoice.subscription);
      if (!subId) return new Response("ignored", { status: 200 });
      const sub = await config.stripe.subscriptions.retrieve(subId);
      const intent = await getIntent(admin, sub.metadata);
      if (!intent) return new Response("ignored", { status: 200 });
      if (intent.account_id !== config.account || intent.livemode !== config.livemode ||
        charge.livemode !== config.livemode || invoice.livemode !== config.livemode ||
        sub.livemode !== config.livemode || intent.subscription_id !== sub.id ||
        intent.customer_id !== objectId(charge.customer) || intent.customer_id !== objectId(invoice.customer) ||
        intent.customer_id !== objectId(sub.customer) || objectId(invoice.payment_intent) !== objectId(charge.payment_intent) ||
        objectId(refund.payment_intent) !== objectId(charge.payment_intent) ||
        objectId(invoice.charge) !== chargeId || invoice.amount_paid !== intent.amount_minor ||
        charge.amount !== intent.amount_minor || refund.currency !== "thb" || charge.currency !== "thb" ||
        invoice.currency !== "thb" || !Number.isSafeInteger(refund.amount) || refund.amount <= 0 ||
        refund.amount > charge.amount) throw new Error("refund_mapping_mismatch");
      if (refund.status !== "succeeded") return new Response("refund_not_final", { status: 200 });
      const { data, error } = await admin.rpc("ceo_stripe_record_refund", {
        p_intent: intent.id, p_invoice: invoiceId, p_refund: refund.id, p_charge: chargeId,
        p_amount: refund.amount,
      });
      if (error) throw error;
      return new Response(data === "duplicate" ? "duplicate" : "refund_recorded", { status: 200 });
    }

    // Only the paid invoice grants an entitlement. Checkout completion never fulfills a subscription.
    if (event.type !== "invoice.paid") return new Response("ignored", { status: 200 });
    const invoice = event.data.object;
    const subscriptionId = objectId(invoice.subscription);
    if (!subscriptionId) return new Response("ignored", { status: 200 });
    const sub = await config.stripe.subscriptions.retrieve(subscriptionId);
    const intent = await getIntent(admin, sub.metadata);
    if (!intent) return new Response("ignored", { status: 200 });
    if (intent.account_id !== config.account || intent.livemode !== config.livemode || !intent.session_id ||
      invoice.livemode !== config.livemode || sub.livemode !== config.livemode ||
      invoice.status !== "paid" || !invoice.paid || invoice.paid_out_of_band || invoice.currency !== "thb" ||
      invoice.amount_paid !== intent.amount_minor || invoice.amount_paid !== totalAmount(intent.plan, intent.cycle) ||
      invoice.amount_remaining !== 0 || invoice.subtotal !== totalAmount(intent.plan, intent.cycle) ||
      invoice.tax !== Math.round(totalAmount(intent.plan, intent.cycle) * 7 / 107) ||
      objectId(invoice.customer) !== objectId(sub.customer) ||
      sub.items.data.length !== 1 || sub.items.has_more || sub.items.data[0].price.id !== intent.price_id ||
      sub.items.data[0].quantity !== 1 || invoice.lines.has_more || invoice.lines.data.length !== 1)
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
    if (paidCharge.livemode !== config.livemode || objectId(paidCharge.payment_intent) !== paymentIntentId ||
      paidCharge.amount !== intent.amount_minor || paidCharge.refunded) throw new Error("charge_refunded_or_mismatch");
    const line = invoice.lines.data[0];
    if (line.price?.id !== intent.price_id || line.quantity !== 1 || line.proration ||
      line.amount !== totalAmount(intent.plan, intent.cycle) || !line.period.end)
      throw new Error("invoice_line_mismatch");
    stage = "checkout_read";
    const session = await config.stripe.checkout.sessions.retrieve(intent.session_id);
    if (session.metadata?.project !== PROJECT || session.metadata?.intent_id !== intent.id ||
      session.client_reference_id !== intent.id || session.livemode !== config.livemode ||
      session.status !== "complete" || session.payment_status !== "paid" ||
      objectId(session.subscription) !== sub.id || objectId(session.customer) !== objectId(sub.customer))
      throw new Error("checkout_mapping_mismatch");
    stage = "invoice_rpc";
    const { data, error } = await admin.rpc("ceo_stripe_apply_invoice", {
      p_intent: intent.id, p_session: session.id, p_subscription: sub.id, p_customer: objectId(sub.customer),
      p_invoice: invoice.id, p_amount: invoice.amount_paid, p_period_end: new Date(line.period.end * 1000).toISOString(),
    });
    if (error) throw error;
    if (data === "applied" && config.livemode) {
      await Promise.allSettled([
        recordPurchase(intent, invoice.id, invoice.amount_paid / 100),
        notifyOwner(admin, intent, "ยืนยันการชำระเงิน CEO AI Thailand",
          "ชำระเงินสำเร็จ " + (invoice.amount_paid / 100).toLocaleString("th-TH") + " บาท แพ็ก " + intent.plan + " (" + intent.cycle + ") เปิดใช้งานแล้ว"),
        sendMail("support@b-tctraining.com", "[CEO AI] Stripe invoice paid", "Invoice " + invoice.id + " paid: " + (invoice.amount_paid / 100) + " THB"),
      ]);
    }
    return new Response(data === "duplicate" ? "duplicate" : "applied", { status: 200 });
  } catch (err) {
    // Retry provider/DB errors; do not tell Stripe payment was fulfilled when verification failed.
    const reason = err instanceof Error && /^[a-z_]{3,64}$/.test(err.message) ? err.message : "provider_or_db_error";
    const status = typeof err === "object" && err !== null && "statusCode" in err && typeof err.statusCode === "number" ? err.statusCode : 0;
    console.error("CEO Stripe event could not be verified or persisted", event.id, event.type, stage, reason, status);
    return new Response("not_applied", { status: 500 });
  }
});

async function recordPurchase(intent: Intent, invoiceId: string, value: number) {
  const secret = Deno.env.get("GA_API_SECRET");
  if (!secret) return;
  const measurement = Deno.env.get("GA_MEASUREMENT_ID") ?? "G-CHJ99RY1Q1";
  try {
    await fetch("https://www.google-analytics.com/mp/collect?measurement_id=" + encodeURIComponent(measurement) +
      "&api_secret=" + encodeURIComponent(secret), {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_id: intent.workspace_id, events: [{ name: "purchase", params: {
        transaction_id: invoiceId, value, currency: "THB", plan: intent.plan, cycle: intent.cycle,
        method: "stripe_subscription", items: [{ item_id: "plan_" + intent.plan + "_" + intent.cycle,
          item_name: intent.plan + " " + intent.cycle, price: value, quantity: 1 }],
      } }] }),
    });
  } catch { /* Entitlement is committed before optional analytics. */ }
}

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
