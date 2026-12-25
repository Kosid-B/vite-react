// stripe-cancel-subscription — ยกเลิกการต่ออายุที่ "ฝั่ง Stripe" ไม่ใช่แค่ใน JSON ของเรา
//
// 🔴 ปัญหาที่ปิด (Codex P1 · 25 ธ.ค. 2569): `Billing.cancelSub()` เดิมเขียนแค่
//    `{ autoRenew:false, status:'cancelled' }` ลง workspace_state
//    แต่ `stripe-create-checkout` สร้างเซสชัน `mode:"subscription"` ⇒ **Stripe ตัดเงินงวดถัดไปต่อ**
//    ⇒ ลูกค้าเห็นว่า "ยกเลิกแล้ว" แต่เงินยังถูกตัด = ความเสียหายที่ผู้ใช้มองไม่เห็นจนขึ้นบิล
//
// ทำไมต้องเป็น endpoint ฝั่งเซิร์ฟเวอร์: การยกเลิกต้องใช้ `STRIPE_SECRET_KEY`
// ซึ่งห้ามอยู่ในเบราว์เซอร์เด็ดขาด
//
// ⚠️ ใช้ `cancel_at_period_end` ไม่ใช่ลบทิ้งทันที — ลูกค้าจ่ายรอบนี้ไปแล้ว ต้องได้ใช้จนหมดรอบ
//    Stripe จะยิง `customer.subscription.deleted` ตอนสิ้นรอบ ⇒ webhook ดาวน์เกรดเป็น free เอง
//
// Deploy:  supabase functions deploy stripe-cancel-subscription --project-ref waigsnxhrlwtiotspaim
// Body: { workspaceId: string }
// Return: { ok:true, cancelAtPeriodEnd, subscription } | { ok:false, reason }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", ...cors } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method_not_allowed" }, 405);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData, error: authErr } = await admin.auth.getUser(jwt);
  if (authErr || !userData?.user) return json({ ok: false, reason: "unauthorized" }, 401);

  let body: { workspaceId?: string };
  try { body = await req.json(); } catch { return json({ ok: false, reason: "bad_json" }, 400); }
  const workspaceId = String(body.workspaceId ?? "");
  if (!workspaceId) return json({ ok: false, reason: "missing_workspace" }, 400);

  const { data: member } = await admin.from("workspace_members")
    .select("workspace_id").eq("workspace_id", workspaceId).eq("user_id", userData.user.id).maybeSingle();
  if (!member) return json({ ok: false, reason: "not_a_member" }, 403);

  // 🔴 อ่านต้องเช็ก error — `upsert` ส่ง data ทั้งก้อน = แทนที่ ⇒ อ่านล้มแล้วเขียนต่อ = ข้อมูลลูกค้าหาย
  const { data: row, error: selErr } = await admin
    .from("workspace_state").select("data").eq("workspace_id", workspaceId).maybeSingle();
  if (selErr) return json({ ok: false, reason: "db_error" }, 500);

  const state = ((row as { data?: Record<string, unknown> } | null)?.data ?? {}) as Record<string, unknown>;
  const sub = (state.subscription ?? {}) as Record<string, unknown>;
  const providerSubId = typeof sub.providerSubscriptionId === "string" ? sub.providerSubscriptionId : "";
  const invoices = Array.isArray(sub.invoices) ? sub.invoices as Array<Record<string, unknown>> : [];
  const paidViaStripe = invoices.some((i) => i?.provider === "stripe");

  // ── fail-closed: จ่ายผ่าน Stripe แต่ไม่มี id ให้ยกเลิก = เรายกเลิกแทนไม่ได้ ──
  //    ห้ามเขียนว่า "ยกเลิกแล้ว" เพราะเงินจะยังถูกตัด — ให้ผู้ใช้ติดต่อทีมงานแทน
  if (paidViaStripe && !providerSubId) {
    return json({ ok: false, reason: "provider_id_missing" }, 409);
  }

  if (providerSubId) {
    if (!STRIPE_SECRET_KEY) return json({ ok: false, reason: "gateway_not_configured" }, 503);
    const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: "2025-01-27.acacia" });
    try {
      await stripe.subscriptions.update(providerSubId, { cancel_at_period_end: true });
    } catch (e) {
      const msg = String((e as Error).message ?? "");
      // ถูกยกเลิก/ไม่มีอยู่แล้ว = ปลายทางถึงสถานะที่ต้องการแล้ว ⇒ เขียนสถานะของเราต่อได้
      const gone = /No such subscription|resource_missing|canceled/i.test(msg);
      if (!gone) return json({ ok: false, reason: "stripe_error", detail: msg.slice(0, 300) }, 502);
    }
  }

  // เขียนสถานะของเรา **หลัง** ปลายทางยืนยันแล้วเท่านั้น
  const nextState = {
    ...state,
    subscription: { ...sub, autoRenew: false, status: "cancelled", cancelAtPeriodEnd: true },
  };
  const { data: saved, error: upErr } = await admin.from("workspace_state")
    .upsert({ workspace_id: workspaceId, data: nextState, updated_at: new Date().toISOString() },
            { onConflict: "workspace_id" })
    .select("data").single();
  if (upErr) return json({ ok: false, reason: "save_failed", detail: upErr.message.slice(0, 200) }, 500);

  // ตอบ "ของที่ฐานเก็บจริง" ไม่ใช่ก้อนในหน่วยความจำ — trigger `trg_guard_ws_subscription`
  // เป็นคนใส่ `srvRev` ตอนเขียน (ledger #132 ข้อ ④)
  const persisted = (saved?.data ?? nextState) as Record<string, unknown>;
  return json({
    ok: true,
    cancelAtPeriodEnd: true,
    cancelledAtProvider: Boolean(providerSubId),
    subscription: persisted.subscription ?? nextState.subscription,
  });
});
