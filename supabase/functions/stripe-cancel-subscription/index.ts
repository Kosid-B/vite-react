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
// 🔴 สองด่านที่ Codex จับได้บน PR #525 เอง (ปิดแล้วทั้งคู่):
//  ① **`providerSubscriptionId` มาจาก JSON ที่สมาชิกเขียนเองได้** (`ws_save_state` รับ data ทั้งก้อน)
//     ⇒ ใส่ id ของ workspace อื่นแล้วกดยกเลิก = **ยกเลิกแพ็กที่คนอื่นจ่ายเงิน** ด้วยคีย์ระดับบัญชีของเรา
//     ⇒ ต้อง **ถามเจ้าของจาก Stripe** (`subscription.metadata.workspace_id` ที่ checkout ติดมาให้)
//        แล้วเทียบกับ workspace ที่ผู้เรียกเป็นสมาชิก · ไม่ตรง/ไม่มี metadata = ปฏิเสธ (fail-closed)
//  ② **`upsert` ส่ง data ทั้งก้อน = ทับงานที่เพื่อนร่วมทีมเซฟระหว่างเรารอ Stripe**
//     ⇒ เขียนแบบ compare-and-set + อ่านใหม่แล้วลองซ้ำ
//     🔴 **ยาม CAS ต้องเป็น `updated_at` ไม่ใช่ `data->>rev`** — `invoice.paid` ของ webhook
//        **คง `rev` เดิมไว้** แล้วเปลี่ยนแค่ `subscription` ⇒ ยาม `rev` มองไม่เห็นการจ่ายเงินที่เพิ่งลง
//        ⇒ จะทับใบเสร็จ/แพ็ก/วันครบรอบที่เพิ่งบันทึกหายไป (Codex P1 รอบสาม)
//        `updated_at` จับได้ทุกการเขียน เพราะผู้เขียนทุกทาง (rpc `ws_save_state` · webhook · verify-slip)
//        ตั้งค่านี้เสมอ · `srvRev` ใช้แทนไม่ได้ เพราะ trigger ที่ใส่มันยังไม่ถูก apply ลง production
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

const SAVE_ATTEMPTS = 4;
const isGone = (msg: string) => /No such subscription|resource_missing|canceled/i.test(msg);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method_not_allowed" }, 405);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData, error: authErr } = await admin.auth.getUser(jwt);
  if (authErr || !userData?.user) return json({ ok: false, reason: "unauthorized" }, 401);

  let body: { workspaceId?: string; immediate?: boolean };
  try { body = await req.json(); } catch { return json({ ok: false, reason: "bad_json" }, 400); }
  const workspaceId = String(body.workspaceId ?? "");
  // 🔴 `immediate` = ใช้ตอน **ลบเวิร์กสเปซ** เท่านั้น (Codex P1 · ตระกูลเดียวกับ ledger #141)
  //    ลบแล้ว `providerSubscriptionId` หายไปพร้อมแถว ⇒ ไม่มีใครยกเลิกได้อีกเลย
  //    ⇒ ที่นั่นต้องหยุด **ทันที** ไม่ใช่สิ้นรอบ — เก็บเงินต่อทั้งที่เข้าใช้ไม่ได้แล้ว = เก็บค่าของที่ไม่ได้ส่งมอบ
  //    ปุ่ม "ยกเลิกแพ็ก" ปกติยังเป็น `cancel_at_period_end` เหมือนเดิม (ลูกค้าจ่ายรอบนี้ไปแล้ว)
  const immediate = body.immediate === true;
  if (!workspaceId) return json({ ok: false, reason: "missing_workspace" }, 400);

  const { data: member } = await admin.from("workspace_members")
    .select("workspace_id").eq("workspace_id", workspaceId).eq("user_id", userData.user.id).maybeSingle();
  if (!member) return json({ ok: false, reason: "not_a_member" }, 403);

  // 🔴 อ่านต้องเช็ก error — เขียนทับโดยที่อ่านล้ม = ข้อมูลลูกค้าหาย
  const { data: row, error: selErr } = await admin
    .from("workspace_state").select("data, updated_at").eq("workspace_id", workspaceId).maybeSingle();
  if (selErr) return json({ ok: false, reason: "db_error" }, 500);

  const rowExists = Boolean(row);
  const state = ((row as { data?: Record<string, unknown> } | null)?.data ?? {}) as Record<string, unknown>;
  let seenAt = (row as { updated_at?: string | null } | null)?.updated_at ?? null;
  const sub = (state.subscription ?? {}) as Record<string, unknown>;
  const providerSubId = typeof sub.providerSubscriptionId === "string" ? sub.providerSubscriptionId : "";
  const invoices = Array.isArray(sub.invoices) ? sub.invoices as Array<Record<string, unknown>> : [];
  const paidViaStripe = invoices.some((i) => i?.provider === "stripe");

  // ── fail-closed: จ่ายผ่าน Stripe แต่ไม่มี id ให้ยกเลิก = เรายกเลิกแทนไม่ได้ ──
  //    ห้ามเขียนว่า "ยกเลิกแล้ว" เพราะเงินจะยังถูกตัด — ให้ผู้ใช้ติดต่อทีมงานแทน
  if (paidViaStripe && !providerSubId) {
    return json({ ok: false, reason: "provider_id_missing" }, 409);
  }

  let cancelledAtProvider = false;
  if (providerSubId) {
    if (!STRIPE_SECRET_KEY) return json({ ok: false, reason: "gateway_not_configured" }, 503);
    const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: "2025-01-27.acacia" });

    // ① ถามเจ้าของจาก Stripe ก่อนแตะต้อง — id ในฐานเราเชื่อไม่ได้ (สมาชิกเขียนเองได้)
    let owner = "";
    try {
      const remote = await stripe.subscriptions.retrieve(providerSubId);
      owner = String((remote.metadata ?? {})["workspace_id"] ?? "");
    } catch (e) {
      const msg = String((e as Error).message ?? "");
      if (!isGone(msg)) return json({ ok: false, reason: "stripe_error", detail: msg.slice(0, 300) }, 502);
      // ไม่มีอยู่แล้ว = ไม่มีอะไรให้ยกเลิกที่ปลายทาง ⇒ เขียนสถานะของเราต่อได้
      owner = workspaceId;
    }
    if (owner !== workspaceId) {
      // ไม่ตรง หรือไม่มี metadata เลย = พิสูจน์ความเป็นเจ้าของไม่ได้ ⇒ ห้ามแตะ
      return json({ ok: false, reason: "subscription_owner_mismatch" }, 403);
    }

    try {
      if (immediate) await stripe.subscriptions.cancel(providerSubId);
      else await stripe.subscriptions.update(providerSubId, { cancel_at_period_end: true });
      cancelledAtProvider = true;
    } catch (e) {
      const msg = String((e as Error).message ?? "");
      if (!isGone(msg)) return json({ ok: false, reason: "stripe_error", detail: msg.slice(0, 300) }, 502);
    }
  }

  // ② เขียนสถานะของเรา **หลัง** ปลายทางยืนยันแล้ว และต้องไม่ทับงานที่คนอื่นเพิ่งเซฟ
  //    compare-and-set บน `updated_at` ที่อ่านมา · ชนกัน = อ่านใหม่แล้วแปะเฉพาะฟิลด์ยกเลิกทับของล่าสุด
  let latest = state;
  let exists = rowExists;
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      const re = await admin.from("workspace_state").select("data, updated_at")
        .eq("workspace_id", workspaceId).maybeSingle();
      if (re.error) return json({ ok: false, reason: "db_error", cancelledAtProvider }, 500);
      exists = Boolean(re.data);
      latest = ((re.data as { data?: Record<string, unknown> } | null)?.data ?? {}) as Record<string, unknown>;
      seenAt = (re.data as { updated_at?: string | null } | null)?.updated_at ?? null;
    }
    const latestSub = (latest.subscription ?? {}) as Record<string, unknown>;
    // 🔴 ของล่าสุดอาจเป็น **คนละ subscription** — `invoice.paid` ของการสมัครรอบใหม่
    //    เขียนทับ `providerSubscriptionId` ได้ระหว่างที่เรารอ · ถ้าแปะ "ยกเลิกแล้ว" ลงไป
    //    = ปุ่มยกเลิกหายไปจากหน้าจอ ทั้งที่ตัวใหม่ยังถูกตัดเงินอยู่ (Codex P1 รอบสี่)
    const latestId = typeof latestSub.providerSubscriptionId === "string" ? latestSub.providerSubscriptionId : "";
    if (latestId !== providerSubId) {
      return json({ ok: false, reason: "subscription_changed", cancelledAtProvider }, 409);
    }
    const nextState = {
      ...latest,
      // 🔴 **ห้ามเขียน `status:"cancelled"` ตรงนี้** (Codex P1 รอบห้า)
      //    `cancelled` ในรีโปนี้คือ **สถานะปลายทาง** = จบแล้ว ดาวน์เกรดเป็น free แล้ว
      //    (`billing-cron` เป็นคนตั้งพร้อม `plan:"free"`) · `access.baseRank()` ให้สิทธิ์เฉพาะ
      //    `active`/`past_due` และ `isExpired()` ถือ `cancelled` = หมดอายุ **ไม่ดู currentPeriodEnd**
      //    ⇒ แปะลงไปขณะที่ยังถือแพ็กอยู่ = **ตัดสิทธิ์ทันที** ทั้งที่กล่องยืนยันสัญญาว่า
      //      "ใช้ได้จนถึงวันครบรอบบิลปัจจุบัน" และลูกค้าจ่ายรอบนี้ไปแล้ว
      //    ⇒ ที่ถูก: คงสถานะเดิมไว้ ปิดแค่การต่ออายุ · ใครเป็นคนปิดท้าย:
      //      Stripe ยิง `customer.subscription.deleted` ตอนสิ้นรอบ → webhook ดาวน์เกรด
      //      (สำรอง: `billing-cron` เห็น `autoRenew:false` แล้วดาวน์เกรดเมื่อพ้น grace)
      subscription: { ...latestSub, autoRenew: false, cancelAtPeriodEnd: true },
    };
    const payload = { workspace_id: workspaceId, data: nextState, updated_at: new Date().toISOString() };

    if (!exists) {
      const ins = await admin.from("workspace_state").insert(payload).select("data").maybeSingle();
      if (!ins.error && ins.data) return done(ins.data, nextState, cancelledAtProvider);
      continue; // แถวถูกสร้างโดยคนอื่นระหว่างทาง → รอบหน้าไปทาง update
    }

    // ยามหลัก = `updated_at` (จับทุกการเขียน) · ยามรอง = `rev` (เผื่อผู้เขียนที่ลืมตั้ง updated_at)
    let q = admin.from("workspace_state").update(payload).eq("workspace_id", workspaceId);
    q = seenAt ? q.eq("updated_at", seenAt) : q.is("updated_at", null);
    const rev = latest.rev;
    q = typeof rev === "number" || typeof rev === "string"
      ? q.eq("data->>rev", String(rev))
      : q.is("data->rev", null);
    const upd = await q.select("data").maybeSingle();
    if (upd.error) return json({ ok: false, reason: "save_failed", detail: upd.error.message.slice(0, 200), cancelledAtProvider }, 500);
    if (upd.data) return done(upd.data, nextState, cancelledAtProvider);
    // 0 แถว = มีคนเซฟแทรกระหว่างเรารอ Stripe ⇒ ลองใหม่บนของล่าสุด
  }

  // 🔴 ยกเลิกที่ Stripe สำเร็จแล้วแต่เขียนสถานะไม่ลง — ต้องบอกตรง ๆ ว่าเงินหยุดแล้ว แต่หน้าจออาจยังไม่ตรง
  return json({ ok: false, reason: "save_conflict", cancelledAtProvider }, 409);
});

function done(saved: unknown, nextState: Record<string, unknown>, cancelledAtProvider: boolean) {
  // ตอบ "ของที่ฐานเก็บจริง" ไม่ใช่ก้อนในหน่วยความจำ — trigger `trg_guard_ws_subscription`
  // เป็นคนใส่ `srvRev` ตอนเขียน (ledger #132 ข้อ ④)
  const persisted = ((saved as { data?: Record<string, unknown> } | null)?.data ?? nextState) as Record<string, unknown>;
  return json({
    ok: true,
    cancelAtPeriodEnd: true,
    cancelledAtProvider,
    subscription: persisted.subscription ?? nextState.subscription,
  });
}
