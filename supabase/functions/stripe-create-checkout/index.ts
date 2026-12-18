// verify_jwt = true; authenticated workspace owner, server-owned catalog and purchase intent.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { assertAccount, assertPrice, configuration, isCycle, isPlan, netAmount, objectId, PROJECT, totalAmount, uuid, type Intent } from "../_shared/ceoStripe.ts";

const origin = "https://ceoaithailand.org";
const cors = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const jwt = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!jwt) return json({ error: "unauthorized" }, 401);
  const { data: auth, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !auth.user) return json({ error: "unauthorized" }, 401);
  let body;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const { plan, cycle, workspaceId } = body ?? {};
  if (!isPlan(plan) || !isCycle(cycle) || !uuid(workspaceId)) return json({ error: "invalid_request" }, 400);

  const { data: workspace, error: ownerError } = await admin.from("workspaces")
    .select("id").eq("id", workspaceId).eq("owner_id", auth.user.id).maybeSingle();
  if (ownerError) return json({ error: "checkout_unavailable" }, 503);
  if (!workspace) return json({ error: "workspace_owner_required" }, 403);
  const config = configuration();
  if (!config) return json({ error: "gateway_not_configured" }, 503);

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
        success_url: origin + "/?checkout=returned",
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
      session.mode !== "subscription" || session.currency !== "thb" || session.amount_subtotal !== netAmount(plan, cycle) ||
      session.amount_total !== totalAmount(plan, cycle) || session.status !== "open" || !session.url ||
      !session.url.startsWith("https://checkout.stripe.com/") || objectId(session.subscription)) {
      return json({ error: "checkout_not_available" }, 409);
    }
    return json({ checkout_url: session.url });
  } catch {
    console.error("CEO Stripe checkout failed verification or provider request");
    return json({ error: "checkout_unavailable" }, 503);
  }
});
