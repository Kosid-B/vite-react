// Shared authenticated Checkout, receipt and subscription handler for explicitly selected merchant profiles.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { assertAccount, assertPrice, configuration, isCycle, isPlan, objectId, PROJECT, totalAmount, uuid, type Intent } from "./ceoStripe.ts";
import { CEO_STRIPE_QA_PROJECT_URL, verifiedPreviewOrigin } from "./ceoStripePreviewOrigin.ts";
import { stripeEnvironmentName, type StripeProfile } from "./ceoStripeGate.ts";

const productionOrigin = "https://ceoaithailand.org";
const receiptPendingOrigin = "https://ceo-checkout.invalid";

function siteOrigin(profile: StripeProfile) {
  const mode = Deno.env.get(stripeEnvironmentName(profile, "MODE"));
  if (profile === "dedicated-qa" && mode !== "test") return receiptPendingOrigin;
  if (mode !== "test") return productionOrigin;
  if (Deno.env.get("SUPABASE_URL") !== CEO_STRIPE_QA_PROJECT_URL) return receiptPendingOrigin;
  return verifiedPreviewOrigin(Deno.env.get(stripeEnvironmentName(profile, "PREVIEW_ORIGIN"))) ?? receiptPendingOrigin;
}

export const ceoStripeCheckoutHandler = (profile: StripeProfile) => async (req: Request) => {
  const origin = siteOrigin(profile);
  const requestOrigin = req.headers.get("Origin");
  const cors = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors } });
  // In test mode the exact authorized deployment origin is mandatory even for
  // a headerless/API request (otherwise Hosted Checkout could redirect to an invalid origin).
  if (origin === receiptPendingOrigin) return json({ error: "qa_origin_not_configured" }, 503);
  if (requestOrigin && requestOrigin !== origin &&
    !(origin === productionOrigin && requestOrigin === "https://www.ceoaithailand.org")) {
    return json({ error: "origin_not_allowed" }, 403);
  }
  if (requestOrigin === "https://www.ceoaithailand.org" && origin === productionOrigin) {
    cors["Access-Control-Allow-Origin"] = requestOrigin;
  }
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const jwt = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!jwt) return json({ error: "unauthorized" }, 401);
  const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: "Bearer " + jwt } } });
  const { data: auth, error: authError } = await client.auth.getUser(jwt);
  if (authError || !auth.user) return json({ error: "unauthorized" }, 401);
  let body;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  if (body?.action === "purchase_status") {
    const intentId = body.intentId;
    if (!uuid(intentId)) return json({ error: "invalid_request" }, 400);
    const config = configuration("webhook", profile);
    if (!config) return json({ error: "gateway_not_configured" }, 503);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: intent, error: lookupError } = await admin.from("ceo_stripe_checkout_intents")
      .select("id,workspace_id,plan,cycle,amount_minor")
      .eq("id", intentId).eq("owner_id", auth.user.id).eq("account_id", config.account)
      .eq("livemode", config.livemode).maybeSingle();
    if (lookupError) return json({ error: "receipt_unavailable" }, 503);
    if (!intent) return json({ error: "receipt_not_found" }, 404);
    const { data: ownsWorkspace, error: ownerError } = await client.rpc("ceo_stripe_is_workspace_owner", {
      p_workspace: intent.workspace_id,
    });
    if (ownerError) return json({ error: "receipt_unavailable" }, 503);
    if (ownsWorkspace !== true) return json({ error: "receipt_not_found" }, 404);
    // Only invoices already verified and committed by the webhook can become purchases.
    const { data: firstInvoice, error: invoiceError } = await admin.rpc("ceo_stripe_purchase_receipt_v2", { p_intent: intentId });
    if (invoiceError) return json({ error: "receipt_unavailable" }, 503);
    if (!firstInvoice) return json({ status: "pending" });
    if (!isPlan(intent.plan) || !isCycle(intent.cycle) ||
      firstInvoice.amount_minor !== intent.amount_minor ||
      !Number.isSafeInteger(firstInvoice.refund_minor) || firstInvoice.refund_minor < 0 ||
      firstInvoice.refund_minor > intent.amount_minor) {
      return json({ error: "receipt_unavailable" }, 503);
    }
    // No new gross purchase analytics from a receipt already reversed in whole or part.
    if (firstInvoice.refund_minor > 0) return json({
      status: firstInvoice.refund_minor === intent.amount_minor ? "refunded" : "partially_refunded",
      livemode: config.livemode,
    });
    return json({
      status: "paid",
      transactionId: "ceo_stripe_" + intent.id,
      amountMinor: intent.amount_minor,
      taxMinor: Math.round(intent.amount_minor * 7 / 107),
      plan: intent.plan,
      cycle: intent.cycle,
      livemode: config.livemode,
    });
  }
  // Owner-only subscription management. No client-supplied Stripe object IDs are trusted.
  // The cancellation gate is independent of checkout and defaults to OFF pending provider E2E.
  if (body?.action === "subscription_status" || body?.action === "cancel_at_period_end") {
    const { workspaceId } = body;
    const wantsCancel = body.action === "cancel_at_period_end";
    if (!uuid(workspaceId) || (wantsCancel && body.confirm !== true)) return json({ error: "invalid_request" }, 400);
    const { data: ownsWorkspace, error: ownerError } = await client.rpc("ceo_stripe_is_workspace_owner", { p_workspace: workspaceId });
    if (ownerError) return json({ error: "subscription_unavailable" }, 503);
    if (ownsWorkspace !== true) return json({ error: "workspace_owner_required" }, 403);
    const cancellationEnabled = Deno.env.get(stripeEnvironmentName(profile, "OWNER_CANCELLATION_ENABLED")) === "true";
    if (wantsCancel && !cancellationEnabled) return json({ error: "cancellation_not_enabled" }, 503);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    // Inspect all open mappings for this workspace before filtering account/mode. An old or
    // misconfigured mapping must fail closed instead of allowing a competing payment path.
    const { data: intent, error: lookupError } = await admin.from("ceo_stripe_checkout_intents")
      .select("id,workspace_id,owner_id,account_id,livemode,plan,cycle,price_id,amount_minor,state,session_id,subscription_id,customer_id,paid_through,entitlement_updated_at")
      .eq("workspace_id", workspaceId).in("state", ["pending", "active"]).maybeSingle();
    if (lookupError) return json({ error: "subscription_unavailable" }, 503);
    if (!intent) return wantsCancel ? json({ error: "subscription_not_found" }, 404) : json({ status: "none" });
    const config = configuration("webhook", profile);
    if (!config || intent.workspace_id !== workspaceId || intent.owner_id !== auth.user.id ||
      intent.account_id !== config.account || intent.livemode !== config.livemode ||
      !isPlan(intent.plan) || !isCycle(intent.cycle)) return json({ error: "subscription_unavailable" }, 503);
    if (intent.state === "pending") {
      if (wantsCancel) return json({ error: "subscription_pending" }, 409);
      return json({ status: "pending", plan: intent.plan, cycle: intent.cycle });
    }
    if (intent.state !== "active" || !intent.session_id || !intent.subscription_id || !intent.customer_id ||
      !/^cs_/.test(intent.session_id) || !/^sub_/.test(intent.subscription_id) || !/^cus_/.test(intent.customer_id)) {
      return json({ error: "subscription_unavailable" }, 503);
    }
    try {
      // R04 server-side entitlement provenance and first Checkout invoice proof: stale JSON
      // fields, a competing entitlement, and an unprocessed initial invoice are not authority.
      const { data: planProof, error: planError } = await admin.from("workspace_plan")
        .select("plan,updated_at").eq("workspace_id", workspaceId).maybeSingle();
      const { data: receipt, error: receiptError } = await admin.rpc("ceo_stripe_purchase_receipt_v2", { p_intent: intent.id });
      if (planError || receiptError || !planProof || !intent.entitlement_updated_at ||
        planProof.updated_at !== intent.entitlement_updated_at || ![intent.plan, "free"].includes(planProof.plan) ||
        !receipt || receipt.amount_minor !== intent.amount_minor || !Number.isSafeInteger(receipt.refund_minor) ||
        receipt.refund_minor < 0 || receipt.refund_minor > intent.amount_minor ||
        (planProof.plan !== "free" && (typeof intent.paid_through !== "string" || !Number.isFinite(Date.parse(intent.paid_through))))) throw new Error("provenance_mismatch");
      await assertAccount(config, "webhook");
      const session = await config.stripe.checkout.sessions.retrieve(intent.session_id);
      const matchesMetadata = (metadata: Record<string, string> | null) =>
        metadata?.project === PROJECT && metadata.intent_id === intent.id && metadata.workspace_id === workspaceId &&
        metadata.plan_id === intent.plan && metadata.cycle === intent.cycle;
      if (session.id !== intent.session_id || session.livemode !== config.livemode || session.mode !== "subscription" ||
        session.status !== "complete" || session.payment_status !== "paid" || !matchesMetadata(session.metadata) ||
        session.client_reference_id !== intent.id || objectId(session.subscription) !== intent.subscription_id ||
        objectId(session.customer) !== intent.customer_id) throw new Error("session_mapping_mismatch");
      const verifySubscription = (subscription: Awaited<ReturnType<typeof config.stripe.subscriptions.retrieve>>) => {
        if (subscription.id !== intent.subscription_id || subscription.livemode !== config.livemode ||
          objectId(subscription.customer) !== intent.customer_id || !matchesMetadata(subscription.metadata) ||
          subscription.items.has_more || subscription.items.data.length !== 1 ||
          subscription.items.data[0].price.id !== intent.price_id || subscription.items.data[0].quantity !== 1 ||
          !Number.isSafeInteger(subscription.current_period_end) || subscription.current_period_end <= 0 ||
          typeof subscription.cancel_at_period_end !== "boolean") throw new Error("subscription_mapping_mismatch");
      };
      let subscription = await config.stripe.subscriptions.retrieve(intent.subscription_id);
      verifySubscription(subscription);
      const supported = () => ["active", "trialing", "past_due", "unpaid"].includes(subscription.status);
      if (wantsCancel && !subscription.cancel_at_period_end && subscription.status !== "canceled") {
        if (!supported() || subscription.cancel_at != null || subscription.current_period_end * 1000 <= Date.now()) {
          return json({ error: "cancellation_requires_support" }, 409);
        }
        // Recheck ownership immediately before mutation. Never change local paid-through, refund,
        // cancel immediately, or touch account-wide settings. Same period request is idempotent.
        const { data: stillOwner, error: checkError } = await client.rpc("ceo_stripe_is_workspace_owner", { p_workspace: workspaceId });
        if (checkError || stillOwner !== true) return json({ error: "workspace_owner_required" }, 403);
        await config.stripe.subscriptions.update(intent.subscription_id,
          { cancel_at_period_end: true, proration_behavior: "none" },
          { idempotencyKey: "ceo-cancel-period-" + intent.id + "-" + subscription.current_period_end });
        subscription = await config.stripe.subscriptions.retrieve(intent.subscription_id);
        verifySubscription(subscription);
        if (!subscription.cancel_at_period_end && subscription.status !== "canceled") throw new Error("cancellation_readback_failed");
      }
      return json({ status: "stripe", providerStatus: subscription.status, cycle: intent.cycle,
        entitlementPlan: planProof.plan, paidThrough: planProof.plan === "free" ? null : intent.paid_through,
        cancelAtPeriodEnd: subscription.cancel_at_period_end,
        customCancellationScheduled: subscription.cancel_at != null && !subscription.cancel_at_period_end,
        periodEnd: new Date(subscription.current_period_end * 1000).toISOString(),
        canCancel: cancellationEnabled && supported() && !subscription.cancel_at_period_end && subscription.cancel_at == null &&
          subscription.current_period_end * 1000 > Date.now() });
    } catch {
      console.error("CEO Stripe subscription management could not verify provider or entitlement mapping");
      return json({ error: wantsCancel ? "cancellation_unconfirmed" : "subscription_unavailable" }, 503);
    }
  }
  if (body?.action !== undefined) return json({ error: "invalid_request" }, 400);
  const { plan, cycle, workspaceId } = body ?? {};
  if (!isPlan(plan) || !isCycle(cycle) || !uuid(workspaceId)) return json({ error: "invalid_request" }, 400);

  const { data: ownsWorkspace, error: ownerError } = await client.rpc("ceo_stripe_is_workspace_owner", { p_workspace: workspaceId });
  if (ownerError) {
    console.error("CEO Stripe owner lookup failed", ownerError.code);
    return json({ error: "checkout_unavailable" }, 503);
  }
  if (ownsWorkspace !== true) return json({ error: "workspace_owner_required" }, 403);
  const config = configuration("checkout", profile);
  if (!config) return json({ error: "gateway_not_configured" }, 503);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    await assertAccount(config);
    const priceId = await assertPrice(config, plan, cycle);
    const { data, error } = await admin.rpc("ceo_stripe_reserve_checkout", {
      p_workspace: workspaceId, p_owner: auth.user.id, p_account: config.account, p_live: config.livemode,
      p_plan: plan, p_cycle: cycle, p_price: priceId, p_amount: totalAmount(plan, cycle),
    });
    if (error) {
      const conflict = ["checkout_already_exists", "existing_paid_plan"].includes(error.message);
      return json({ error: conflict ? error.message : "checkout_unavailable" }, conflict ? 409 : 503);
    }
    const intent = data as Intent;
    const metadata = { project: PROJECT, intent_id: intent.id, workspace_id: workspaceId, plan_id: plan, cycle };
    let session;
    if (intent.session_id) {
      session = await config.stripe.checkout.sessions.retrieve(intent.session_id);
    } else {
      const created = Math.floor(Date.parse(intent.created_at) / 1000);
      // A failed request stays reserved, preventing a second charge after the idempotency window.
      if (Date.now() / 1000 - created > 3600) return json({ error: "checkout_requires_reconciliation" }, 409);
      session = await config.stripe.checkout.sessions.create({
        mode: "subscription", line_items: [{ price: priceId, quantity: 1, tax_rates: [config.taxRate] }],
        client_reference_id: intent.id, metadata, subscription_data: { metadata },
        expires_at: created + 7200,
        success_url: origin + "/#checkout_intent=" + intent.id,
        cancel_url: origin + "/?paid=0",
      }, { idempotencyKey: "ceo-checkout-" + intent.id });
      const { data: bound, error: bindError } = await admin.from("ceo_stripe_checkout_intents")
        .update({ session_id: session.id }).eq("id", intent.id).eq("state", "pending").is("session_id", null).select("id");
      if (bindError) throw new Error("session_bind_failed");
      if (!bound?.length) {
        const { data: existing } = await admin.from("ceo_stripe_checkout_intents").select("session_id").eq("id", intent.id).single();
        if (existing?.session_id !== session.id) throw new Error("session_bind_conflict");
      }
    }
    if (session.livemode !== config.livemode || session.metadata?.intent_id !== intent.id ||
      session.mode !== "subscription" || session.currency !== "thb" || session.amount_subtotal !== totalAmount(plan, cycle) ||
      session.amount_total !== totalAmount(plan, cycle) || session.total_details?.amount_tax !== Math.round(totalAmount(plan, cycle) * 7 / 107) || session.status !== "open" || !session.url ||
      !session.url.startsWith("https://checkout.stripe.com/") || objectId(session.subscription)) {
      return json({ error: "checkout_not_available" }, 409);
    }
    return json({ checkout_url: session.url });
  } catch {
    console.error("CEO Stripe checkout failed verification or provider request");
    return json({ error: "checkout_unavailable" }, 503);
  }
};
