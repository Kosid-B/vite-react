// verify_jwt = true; authenticated workspace owner, server-owned catalog and purchase intent.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { assertAccount, assertPrice, configuration, isCycle, isPlan, objectId, PROJECT, totalAmount, uuid, type Intent } from "../_shared/ceoStripe.ts";

const productionOrigin = "https://ceoaithailand.org";
const receiptPendingOrigin = "https://ceo-checkout.invalid";

function siteOrigin() {
  if (Deno.env.get("CEO_STRIPE_MODE") !== "test") return productionOrigin;
  const previewOrigin = Deno.env.get("CEO_STRIPE_PREVIEW_ORIGIN")?.trim() ?? "";
  return /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(previewOrigin)
    ? previewOrigin
    : receiptPendingOrigin;
}

Deno.serve(async (req) => {
  const origin = siteOrigin();
  const requestOrigin = req.headers.get("Origin");
  const cors = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors } });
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
    const config = configuration("webhook");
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
  const { plan, cycle, workspaceId } = body ?? {};
  if (!isPlan(plan) || !isCycle(cycle) || !uuid(workspaceId)) return json({ error: "invalid_request" }, 400);

  const { data: ownsWorkspace, error: ownerError } = await client.rpc("ceo_stripe_is_workspace_owner", { p_workspace: workspaceId });
  if (ownerError) {
    console.error("CEO Stripe owner lookup failed", ownerError.code);
    return json({ error: "checkout_unavailable" }, 503);
  }
  if (ownsWorkspace !== true) return json({ error: "workspace_owner_required" }, 403);
  const config = configuration("checkout");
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
});
