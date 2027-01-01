// stripe-webhook — รับ event จาก Stripe แล้วอัปเดตแพ็ก (subscription) ใน workspace อัตโนมัติ
// verify_jwt = false: ยืนยันด้วย Stripe-Signature (STRIPE_WEBHOOK_SECRET) แทน
//
// จัดการ event:
//   checkout.session.completed   → จ่ายผ่าน Payment Link (static: บัตร/PromptPay) — map workspace ด้วย client_reference_id
//                                  + เดาแพ็ก/รอบจากยอดเงิน — idempotent ด้วย session.id
//   invoice.paid                 → เปิด/ต่ออายุแพ็ก (dynamic checkout + ตัดเงินอัตโนมัติทุกงวด) — idempotent ด้วย invoice.id
//   customer.subscription.deleted→ ดาวน์เกรดกลับ free (ลูกค้ายกเลิก/ตัดเงินไม่ผ่านจนหมดอายุ)
//
// Deploy:  supabase functions deploy stripe-webhook --no-verify-jwt --project-ref waigsnxhrlwtiotspaim
// Secrets: supabase secrets set STRIPE_SECRET_KEY=sk_... STRIPE_WEBHOOK_SECRET=whsec_... RESEND_API_KEY=re_...
//          (optional) GA_API_SECRET=... → ยิง GA4 purchase ฝั่ง server (Stripe บัตร/ต่ออายุ)
//          สร้างที่ GA4 → Admin → Data Streams → เลือก stream → Measurement Protocol API secrets → Create
//          ถ้าไม่ตั้ง = no-op (webhook ทำงานปกติ แค่ไม่ยิง GA4)
// Webhook URL (ตั้งใน Stripe → Developers → Webhooks): https://<project>.supabase.co/functions/v1/stripe-webhook
//   เลือก event: checkout.session.completed, invoice.paid, customer.subscription.deleted
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";
import { applyPaidInvoice } from "../_shared/subscription.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
const ADMIN_EMAIL = "support@b-tctraining.com";
const FROM_EMAIL = "CEO AI Thailand <noreply@ceoaithailand.org>";
// GA4 Measurement Protocol — วัด purchase ฝั่ง server (Stripe บัตร/ต่ออายุ ที่ไม่ผ่าน client)
const GA_MEASUREMENT_ID = Deno.env.get("GA_MEASUREMENT_ID") ?? "G-CHJ99RY1Q1";
const GA_API_SECRET = Deno.env.get("GA_API_SECRET") ?? "";

const PLAN_LABEL: Record<string, string> = {
  starter: "Starter ฿790/เดือน", growth: "Growth ฿1,490/เดือน", scale: "Scale ฿5,900/เดือน",
};

// เดาแพ็ก/รอบจากยอดเงิน (บาท) — fallback สำหรับ Payment Link แบบ static ที่ไม่มี metadata plan/cycle
// รายปี = ราคารายเดือน × ANNUAL_MONTHS_CHARGED (11 เดือน · src/lib/access.ts) ⇒ 8,690 / 16,390 / 64,900
// 🔴 ยอดเก่า 7,900/14,900/59,000 (10 เดือน) คงไว้ด้วย เพราะลิงก์/ซับสคริปชันที่สร้างไว้ก่อนแก้ราคา
//    ยังเรียกเก็บยอดเดิมอยู่ — ถอดออก = ลูกค้าจ่ายแล้วแพ็กไม่เปิด
// ด่าน: src/lib/__tests__/stripeServerPrices.test.ts
const PRICE_TO_PLAN: Record<number, { plan: string; cycle: string }> = {
  790: { plan: "starter", cycle: "monthly" }, 1490: { plan: "growth", cycle: "monthly" }, 5900: { plan: "scale", cycle: "monthly" },
  8690: { plan: "starter", cycle: "yearly" }, 16390: { plan: "growth", cycle: "yearly" }, 64900: { plan: "scale", cycle: "yearly" },
  7900: { plan: "starter", cycle: "yearly" }, 14900: { plan: "growth", cycle: "yearly" }, 59000: { plan: "scale", cycle: "yearly" },
};

// ยิง GA4 purchase (Measurement Protocol) — นับรายได้ Stripe/ต่ออายุที่เกิดฝั่ง server
// no-op ถ้าไม่ตั้ง GA_API_SECRET · ห้าม throw (webhook ต้องตอบ 200 ให้ Stripe เสมอ)
// หมายเหตุ: client_id = workspaceId (synthetic) → นับ value/purchase ได้ แต่ยังไม่ผูก attribution
//          กับ session เว็บเดิม (ถ้าต้องการ ต้องเก็บ _ga client_id ตอน checkout — ทำภายหลังได้)
async function sendGa4Purchase(o: { clientId: string; transactionId: string; value: number; plan: string; cycle: string; method: string }): Promise<void> {
  if (!GA_API_SECRET) return;
  try {
    await fetch(`https://www.google-analytics.com/mp/collect?measurement_id=${GA_MEASUREMENT_ID}&api_secret=${GA_API_SECRET}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_id: o.clientId,
        events: [{
          name: "purchase",
          params: {
            transaction_id: o.transactionId, value: o.value, currency: "THB",
            plan: o.plan, cycle: o.cycle, method: o.method,
            items: [{ item_id: `plan_${o.plan}_${o.cycle}`, item_name: `${o.plan} ${o.cycle}`, price: o.value, quantity: 1 }],
          },
        }],
      }),
    });
  } catch { /* analytics ต้องไม่ทำ webhook พัง */ }
}

async function sendMail(to: string, subject: string, html: string): Promise<void> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to: [to], subject, html }),
  }).catch(() => {});
}

function confirmHtml(plan: string, amount: number, cycle: string): string {
  const label = PLAN_LABEL[plan] ?? plan;
  return `<div style="font-family:Kanit,sans-serif;max-width:560px;margin:auto;background:#0f172a;color:#f8fafc;padding:32px;border-radius:12px">
  <h2 style="color:#06b6d4;margin-top:0">✅ ยืนยันการชำระเงินสำเร็จ</h2>
  <p>ขอบคุณสำหรับการชำระเงิน! แพ็ก <strong style="color:#06b6d4">${label}</strong> (${cycle === "yearly" ? "รายปี" : "รายเดือน"}) เปิดใช้งานแล้ว</p>
  <p style="font-size:15px">ยอดชำระ <strong>฿${amount.toLocaleString()}</strong></p>
  <p style="color:#94a3b8;font-size:13px">ตัดเงินอัตโนมัติทุกงวด — ยกเลิกได้ทุกเมื่อ ติดต่อ <a href="mailto:${ADMIN_EMAIL}" style="color:#06b6d4">${ADMIN_EMAIL}</a></p>
  <p style="color:#64748b;font-size:12px;margin-top:24px">CEO AI Thailand · โดย B. Training Consultant</p></div>`;
}

async function lookupEmail(admin: ReturnType<typeof createClient>, workspaceId: string): Promise<string | null> {
  try {
    const { data: mem } = await admin.from("workspace_members")
      .select("user_id").eq("workspace_id", workspaceId).limit(1);
    const uid = (mem as { user_id?: string }[] | null)?.[0]?.user_id;
    if (uid) { const { data: u } = await admin.auth.admin.getUserById(uid); return u?.user?.email ?? null; }
  } catch { /* ignore */ }
  return null;
}

const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: "2025-01-27.acacia" });
const cryptoProvider = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method_not_allowed", { status: 405 });
  if (!STRIPE_SECRET_KEY || !WEBHOOK_SECRET) return new Response("not_configured", { status: 503 });

  const sig = req.headers.get("stripe-signature") ?? "";
  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(rawBody, sig, WEBHOOK_SECRET, undefined, cryptoProvider);
  } catch (e) {
    return new Response(`bad_signature: ${(e as Error).message}`, { status: 401 });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  // ── จ่ายผ่าน Payment Link (static: บัตร/PromptPay) → เปิดแพ็ก ──
  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    // The project-scoped webhook exclusively owns tagged checkout intents.
    if (s.metadata?.project || s.metadata?.intent_id) return new Response("delegated_to_project_webhook", { status: 200 });
    const workspaceId = s.client_reference_id ?? (s.metadata?.workspace_id ?? "");
    if (!workspaceId) return new Response("missing_ref", { status: 200 });

    // 🔴 **subscription mode = ปล่อยให้ `invoice.paid` จัดการตัวเดียว** (Codex P2 · 25 ธ.ค. 2569)
    //    `stripe-create-checkout` สร้างเซสชัน mode "subscription" ⇒ การจ่ายครั้งแรกยิง **สอง event**
    //    และสองสาขานี้ใช้ idempotency key คนละตัว (session.id กับ invoice.id)
    //    ⇒ `applyPaidInvoice` นับเป็นการจ่ายสองครั้ง = ใบเสร็จซ้ำ ยอดรวมเป็นสองเท่า + ต่ออายุเกินหนึ่งงวด
    //    ⚠️ ปลอดภัยเพราะ `subscription_data.metadata` ติดไปกับ subscription ⇒ `invoice.paid` อ่าน
    //       workspace_id/plan/cycle ได้ทุกงวด (สาขานั้น retrieve subscription เป็นทางสำรองอีกชั้น)
    //    ⚠️ แปลว่า **Payment Link แบบ subscription จะไม่เปิดแพ็ก** เพราะไม่มี metadata ชุดนั้น
    //       — ยอมรับได้ เพราะลิงก์ราคาตายตัวถูกถอดออกแล้ว (`stripePaymentLinks.test.ts` เฝ้าอยู่)
    //       ถ้าจะกลับมาใช้ลิงก์อีก ต้องตั้ง metadata ฝั่ง Stripe ให้ครบก่อน
    if (s.mode === "subscription") {
      return new Response(JSON.stringify({ ok: true, deferred_to: "invoice.paid" }), { status: 200, headers: { "content-type": "application/json" } });
    }

    const amount = Math.round((s.amount_total ?? 0) / 100); // สตางค์ → บาท
    // แพ็ก/รอบ: ใช้ metadata ถ้ามี (dynamic) ไม่งั้นเดาจากยอด (static link)
    const guess = PRICE_TO_PLAN[amount];
    const plan = s.metadata?.plan_id ?? guess?.plan ?? "";
    const cycle = (s.metadata?.cycle === "yearly" ? "yearly" : guess?.cycle) ?? "monthly";
    if (!plan) return new Response(JSON.stringify({ ok: true, unmapped_amount: amount }), { status: 200, headers: { "content-type": "application/json" } });

    const { data: row, error: selErr } = await admin
      .from("workspace_state").select("data").eq("workspace_id", workspaceId).maybeSingle();
    if (selErr) return new Response("db_error", { status: 500 });
    const state = ((row as { data?: Record<string, unknown> } | null)?.data ?? {}) as Record<string, unknown>;

    const { state: nextState, alreadyProcessed } = applyPaidInvoice(state, {
      plan, cycle, amount,
      xenditId: s.id,                          // ใช้ session.id เป็น idempotency key
      invoiceId: "inv-" + Date.now().toString(36),
      now: new Date(),
    });
    if (alreadyProcessed) return new Response(JSON.stringify({ ok: true, dedup: true }), { status: 200, headers: { "content-type": "application/json" } });

    const { error: upErr } = await admin.from("workspace_state")
      .upsert({ workspace_id: workspaceId, data: nextState, updated_at: new Date().toISOString() }, { onConflict: "workspace_id" });
    if (upErr) return new Response("db_error", { status: 500 });

    const userEmail = (s.customer_details?.email) ?? await lookupEmail(admin, workspaceId);
    await Promise.all([
      sendGa4Purchase({ clientId: workspaceId, transactionId: s.id, value: amount, plan, cycle, method: "stripe_link" }),
      userEmail ? sendMail(userEmail, `✅ ยืนยันการชำระเงิน — แพ็ก ${plan} CEO AI Thailand`, confirmHtml(plan, amount, cycle)) : Promise.resolve(),
      sendMail(ADMIN_EMAIL, `[CEO AI] Stripe Payment ฿${amount} — ${plan}/${cycle} — ${workspaceId.slice(0, 8)}`,
        `<p>Stripe checkout (payment link) paid</p><p>Plan: ${plan} (${cycle}) · ฿${amount}</p><p>Workspace: <code>${workspaceId}</code></p>`),
    ]);
    return new Response(JSON.stringify({ ok: true, workspace_id: workspaceId, plan, cycle, amount }), { status: 200, headers: { "content-type": "application/json" } });
  }

  // ── จ่ายสำเร็จ (ครั้งแรก + ทุกงวดอัตโนมัติ) → เปิด/ต่ออายุแพ็ก ──
  if (event.type === "invoice.paid") {
    const inv = event.data.object as Stripe.Invoice;

    // อ่าน metadata (workspace_id/plan_id/cycle) จาก subscription — เผื่อไม่ติดมากับ invoice ให้ retrieve
    let meta: Record<string, string> = {};
    const subDetailsMeta = (inv as unknown as { subscription_details?: { metadata?: Record<string, string> } })
      .subscription_details?.metadata;
    if (subDetailsMeta && subDetailsMeta.workspace_id) {
      meta = subDetailsMeta;
    } else if (typeof inv.subscription === "string") {
      try { const s = await stripe.subscriptions.retrieve(inv.subscription); meta = (s.metadata ?? {}) as Record<string, string>; }
      catch { /* ignore */ }
    }

    if (meta.project || meta.intent_id) return new Response("delegated_to_project_webhook", { status: 200 });
    const workspaceId = meta.workspace_id ?? "";
    const plan = meta.plan_id ?? "";
    const cycle = meta.cycle === "yearly" ? "yearly" : "monthly";
    if (!workspaceId || !plan) return new Response("missing_ref", { status: 200 }); // ack (ไม่ retry)

    const amount = Math.round((inv.amount_paid ?? 0) / 100); // สตางค์ → บาท

    const { data: row, error: selErr } = await admin
      .from("workspace_state").select("data").eq("workspace_id", workspaceId).maybeSingle();
    if (selErr) return new Response("db_error", { status: 500 });
    const state = ((row as { data?: Record<string, unknown> } | null)?.data ?? {}) as Record<string, unknown>;

    // idempotency: Stripe ยิง event ซ้ำได้ → กันด้วย invoice.id (stable ต่อ 1 การชำระ)
    const { state: nextState, alreadyProcessed } = applyPaidInvoice(state, {
      plan, cycle, amount,
      xenditId: inv.id,                          // ใช้ invoice.id ของ Stripe เป็น idempotency key
      invoiceId: "inv-" + Date.now().toString(36),
      now: new Date(),
      // 🔴 เก็บ id ของ subscription ไว้ ไม่งั้น "ปุ่มยกเลิก" ในแอปจะเปลี่ยนแค่ JSON
      //    แล้ว Stripe ตัดเงินงวดถัดไปต่อ ทั้งที่หน้าจอบอกว่ายกเลิกแล้ว (Codex P1 · 25 ธ.ค. 2569)
      providerSubscriptionId: typeof inv.subscription === "string" ? inv.subscription : undefined,
      provider: "stripe",
    });
    if (alreadyProcessed) return new Response(JSON.stringify({ ok: true, dedup: true }), { status: 200, headers: { "content-type": "application/json" } });

    const { error: upErr } = await admin.from("workspace_state")
      .upsert({ workspace_id: workspaceId, data: nextState, updated_at: new Date().toISOString() }, { onConflict: "workspace_id" });
    if (upErr) return new Response("db_error", { status: 500 });

    const userEmail = await lookupEmail(admin, workspaceId);
    await Promise.all([
      sendGa4Purchase({ clientId: workspaceId, transactionId: inv.id, value: amount, plan, cycle, method: "stripe_subscription" }),
      userEmail ? sendMail(userEmail, `✅ ยืนยันการชำระเงิน — แพ็ก ${plan} CEO AI Thailand`, confirmHtml(plan, amount, cycle)) : Promise.resolve(),
      sendMail(ADMIN_EMAIL, `[CEO AI] Stripe Payment ฿${amount} — ${plan}/${cycle} — ${workspaceId.slice(0, 8)}`,
        `<p>Stripe invoice paid</p><p>Plan: ${plan} (${cycle}) · ฿${amount}</p><p>Workspace: <code>${workspaceId}</code></p>`),
    ]);
    return new Response(JSON.stringify({ ok: true, workspace_id: workspaceId, plan, cycle, amount }), { status: 200, headers: { "content-type": "application/json" } });
  }

  // ── ยกเลิก subscription (ลูกค้ายกเลิก / ตัดเงินไม่ผ่านจนหมดอายุ) → ดาวน์เกรด free ──
  if (event.type === "customer.subscription.deleted") {
    const s = event.data.object as Stripe.Subscription;
    const meta = (s.metadata ?? {}) as Record<string, string>;
    if (meta.project || meta.intent_id) return new Response("delegated_to_project_webhook", { status: 200 });
    const workspaceId = meta.workspace_id ?? "";
    if (!workspaceId) return new Response("missing_ref", { status: 200 });

    // 🔴 เช็ก error ของการอ่านด้วย (Codex P1) — ปล่อยทิ้ง = state เป็น {} ⇒ `nextState` ที่ spread จากมัน
    //    ทับข้อมูลธุรกิจของลูกค้าหายทั้งก้อน · ตอบ 500 ให้ Stripe ส่งซ้ำ ดีกว่าเขียนทับ
    const { data: row, error: readErr } = await admin.from("workspace_state").select("data").eq("workspace_id", workspaceId).maybeSingle();
    if (readErr) {
      console.error(`downgrade_failed ${workspaceId}: read ${readErr.message}`);
      return new Response(JSON.stringify({ ok: false, reason: "downgrade_failed" }), { status: 500, headers: { "content-type": "application/json" } });
    }
    const state = ((row as { data?: Record<string, unknown> } | null)?.data ?? {}) as Record<string, unknown>;
    const sub = (state.subscription ?? {}) as Record<string, unknown>;
    if (sub.plan === "free" || sub.status === "canceled") return new Response(JSON.stringify({ ok: true, noop: true }), { status: 200, headers: { "content-type": "application/json" } });

    const nextState = { ...state, subscription: { ...sub, plan: "free", status: "canceled" } };
    // 🔴 เขียนไม่สำเร็จ = แพ็กยังเปิดอยู่ทั้งที่ Stripe ยกเลิกแล้ว ⇒ ต้องตอบ 500 ให้ Stripe ส่งซ้ำ
    //    เดิมปล่อย error ทิ้ง แล้วส่งอีเมล + ตอบ 200 ⇒ Stripe ไม่มีอะไรให้ retry และไม่มีใครรู้
    const saved = await admin.from("workspace_state")
      .upsert({ workspace_id: workspaceId, data: nextState, updated_at: new Date().toISOString() }, { onConflict: "workspace_id" });
    if (saved.error) {
      console.error(`downgrade_failed ${workspaceId}: ${saved.error.message}`);
      return new Response(JSON.stringify({ ok: false, reason: "downgrade_failed" }), { status: 500, headers: { "content-type": "application/json" } });
    }

    const userEmail = await lookupEmail(admin, workspaceId);
    if (userEmail) await sendMail(userEmail, "แพ็ก CEO AI Thailand ถูกยกเลิกแล้ว",
      `<div style="font-family:Kanit,sans-serif"><p>แพ็กของคุณถูกยกเลิก/หมดอายุแล้ว บัญชีกลับสู่ Free</p><p>สมัครใหม่ได้ทุกเมื่อที่ <a href="https://ceoaithailand.org">ceoaithailand.org</a></p></div>`);
    return new Response(JSON.stringify({ ok: true, workspace_id: workspaceId, downgraded: true }), { status: 200, headers: { "content-type": "application/json" } });
  }

  return new Response(JSON.stringify({ ok: true, ignored: event.type }), { status: 200, headers: { "content-type": "application/json" } });
});
