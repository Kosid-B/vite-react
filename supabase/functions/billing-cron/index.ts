// Supabase Edge Function: billing-cron
// งานเบื้องหลัง automate billing — รันรายวันด้วย pg_cron (ดู migration 0004)
// ตรวจทุกเวิร์กสเปซ: ต่ออายุอัตโนมัติเมื่อถึงรอบบิล / ตั้ง past_due เมื่อเกินกำหนด
//
// Deploy:  supabase functions deploy billing-cron --no-verify-jwt
// Secret:  supabase secrets set CRON_SECRET=...   (กันเรียกจากภายนอก)
//          supabase secrets set RESEND_API_KEY=re_xxxxxxxxxxxx

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";
const ADMIN_EMAIL = "support@b-tctraining.com";
const FROM_EMAIL = "CEO AI Thailand <noreply@ceoaithailand.org>";

const PRICE: Record<string, number> = { free: 0, starter: 790, growth: 1490, scale: 5900 };

// ─── Resend helper ────────────────────────────────────────────────────────────
async function sendMail(to: string, subject: string, html: string): Promise<void> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to: [to], subject, html }),
  }).catch(() => {});
}

async function getUserEmail(admin: ReturnType<typeof createClient>, wsId: string): Promise<string | null> {
  try {
    const { data } = await admin.auth.admin.getUserById(wsId);
    return data?.user?.email ?? null;
  } catch { return null; }
}

// ─── Email templates ──────────────────────────────────────────────────────────
function renewalReminderHtml(plan: string, amount: number): string {
  const planLabel = plan === "starter" ? "Starter ฿790/เดือน" : plan === "growth" ? "Growth ฿1,490/เดือน" : plan === "scale" ? "Scale ฿5,900/เดือน" : plan;
  return `
<div style="font-family:Kanit,sans-serif;max-width:560px;margin:auto;background:#0f172a;color:#f8fafc;padding:32px;border-radius:12px">
  <h2 style="color:#06b6d4;margin-top:0">🔔 ครบกำหนดชำระค่าบริการ</h2>
  <p>รอบบิลใหม่เริ่มแล้ว! กรุณาชำระเงินเพื่อให้บริการต่อเนื่อง</p>
  <table style="width:100%;border-collapse:collapse;margin:16px 0">
    <tr><td style="padding:8px;color:#94a3b8">แพ็กเกจ</td><td style="padding:8px;font-weight:600">${planLabel}</td></tr>
    <tr><td style="padding:8px;color:#94a3b8">ยอดชำระ</td><td style="padding:8px;font-weight:600;color:#06b6d4">฿${amount.toLocaleString()}</td></tr>
  </table>
  <p>ชำระผ่าน PromptPay ได้ที่แอปหรือเว็บของเรา หากชำระแล้วระบบจะอัปเดตสถานะโดยอัตโนมัติ</p>
  <p style="color:#94a3b8;font-size:13px">มีข้อสงสัยติดต่อ <a href="mailto:${ADMIN_EMAIL}" style="color:#06b6d4">${ADMIN_EMAIL}</a></p>
  <p style="color:#64748b;font-size:12px;margin-top:24px">CEO AI Thailand · แพลตฟอร์มสร้างบริษัท AI อัตโนมัติสำหรับธุรกิจไทย</p>
</div>`;
}

function advanceReminderHtml(plan: string, amount: number, daysLeft: number): string {
  const planLabel = plan === "starter" ? "Starter ฿790/เดือน" : plan === "growth" ? "Growth ฿1,490/เดือน" : plan === "scale" ? "Scale ฿5,900/เดือน" : plan;
  return `
<div style="font-family:Kanit,sans-serif;max-width:560px;margin:auto;background:#0f172a;color:#f8fafc;padding:32px;border-radius:12px">
  <h2 style="color:#06b6d4;margin-top:0">🔔 ใกล้ครบกำหนดต่ออายุ — อีก ${daysLeft} วัน</h2>
  <p>แพ็ก <strong style="color:#06b6d4">${planLabel}</strong> ของคุณจะครบรอบในอีก ${daysLeft} วัน</p>
  <p>ต่ออายุล่วงหน้าได้เลยเพื่อใช้งานต่อเนื่อง ไม่มีสะดุด — ชำระผ่าน PromptPay ที่เมนู <strong>แพ็กเกจ</strong> ในแอป
  แล้วอัปสลิป ระบบเปิดใช้งานให้ทันที</p>
  <table style="width:100%;border-collapse:collapse;margin:16px 0">
    <tr><td style="padding:8px;color:#94a3b8">ยอดต่ออายุ</td><td style="padding:8px;font-weight:600;color:#06b6d4">฿${amount.toLocaleString()}</td></tr>
  </table>
  <p style="color:#94a3b8;font-size:13px">ถ้าไม่ต่อ ระบบจะผ่อนผันให้อีก 7 วันหลังครบกำหนด ก่อนปรับกลับเป็น Free (ข้อมูลไม่หาย)</p>
  <p style="color:#94a3b8;font-size:13px">มีข้อสงสัยติดต่อ <a href="mailto:${ADMIN_EMAIL}" style="color:#06b6d4">${ADMIN_EMAIL}</a></p>
  <p style="color:#64748b;font-size:12px;margin-top:24px">CEO AI Thailand · แพลตฟอร์มสร้างบริษัท AI อัตโนมัติสำหรับธุรกิจไทย</p>
</div>`;
}

function paymentFailedHtml(plan: string): string {
  const planLabel = plan === "starter" ? "Starter" : plan === "growth" ? "Growth" : plan === "scale" ? "Scale" : plan;
  return `
<div style="font-family:Kanit,sans-serif;max-width:560px;margin:auto;background:#0f172a;color:#f8fafc;padding:32px;border-radius:12px">
  <h2 style="color:#ef4444;margin-top:0">⚠️ การชำระเงินล้มเหลว</h2>
  <p>เราไม่ได้รับการชำระเงินสำหรับแพ็กเกจ <strong style="color:#06b6d4">${planLabel}</strong> ของคุณ</p>
  <p>กรุณาชำระเงินภายใน 7 วัน มิฉะนั้นระบบจะลดเป็นแพ็กเกจฟรีโดยอัตโนมัติ</p>
  <p>ชำระผ่าน PromptPay ได้ที่เมนู <strong>แพ็กเกจ</strong> ในแอปของเรา</p>
  <p style="color:#94a3b8;font-size:13px">มีข้อสงสัยติดต่อ <a href="mailto:${ADMIN_EMAIL}" style="color:#06b6d4">${ADMIN_EMAIL}</a></p>
  <p style="color:#64748b;font-size:12px;margin-top:24px">CEO AI Thailand · แพลตฟอร์มสร้างบริษัท AI อัตโนมัติสำหรับธุรกิจไทย</p>
</div>`;
}

function downgradedHtml(): string {
  return `
<div style="font-family:Kanit,sans-serif;max-width:560px;margin:auto;background:#0f172a;color:#f8fafc;padding:32px;border-radius:12px">
  <h2 style="color:#f59e0b;margin-top:0">📦 แพ็กเกจถูกลดระดับเป็น Free</h2>
  <p>เนื่องจากไม่ได้รับการชำระเงินภายในระยะเวลาที่กำหนด แพ็กเกจของคุณถูกปรับเป็น <strong>Free</strong> แล้ว</p>
  <p>คุณยังสามารถใช้งานฟีเจอร์พื้นฐานได้ต่อไป หากต้องการกลับมาใช้แพ็กเกจเดิม สามารถสมัครใหม่ได้ทันทีที่เมนู <strong>แพ็กเกจ</strong></p>
  <p style="color:#94a3b8;font-size:13px">มีข้อสงสัยติดต่อ <a href="mailto:${ADMIN_EMAIL}" style="color:#06b6d4">${ADMIN_EMAIL}</a></p>
  <p style="color:#64748b;font-size:12px;margin-top:24px">CEO AI Thailand · แพลตฟอร์มสร้างบริษัท AI อัตโนมัติสำหรับธุรกิจไทย</p>
</div>`;
}

function adminBillingHtml(event: string, wsId: string, plan: string, userEmail: string | null): string {
  return `
<div style="font-family:sans-serif;max-width:480px;margin:auto">
  <h3>🔄 Billing Event: ${event}</h3>
  <p><b>Plan:</b> ${plan} | <b>Workspace:</b> <code>${wsId}</code></p>
  ${userEmail ? `<p><b>User Email:</b> ${userEmail}</p>` : ""}
  <p style="color:#64748b;font-size:12px">Auto-generated by billing-cron</p>
</div>`;
}

function addMonths(iso: string, n: number): string {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + n);
  return d.toISOString();
}

// Stripe coverage belongs exclusively to signed provider reconciliation. Do not
// infer local billing ownership from autoRenew/status/plan (mutable UI state).
// Keep historical/canceled/refunded Stripe evidence fenced; malformed or missing
// cache provenance must never turn a Stripe workspace into a local renewal.
function hasStripeEvidence(sub: Record<string, any>): boolean {
  if (Object.prototype.hasOwnProperty.call(sub, "stripeSubscriptionId")) return true;
  return Array.isArray(sub.invoices) && sub.invoices.some((inv: any) =>
    [inv?.id, inv?.xenditId].some(id => typeof id === "string" && id.startsWith("in_")));
}

async function hasStripeMapping(admin: ReturnType<typeof createClient>, workspaceId: string): Promise<boolean> {
  // Pending Checkout can become paid before the cron's cached state is updated.
  // A mapped history is also ambiguous until a separate billing handoff is proven.
  const { data, error } = await admin.from("ceo_stripe_checkout_intents").select("id")
    .eq("workspace_id", workspaceId)
    .or("state.in.(pending,active),subscription_id.not.is.null,paid_through.not.is.null")
    .limit(1);
  if (error || !Array.isArray(data)) throw new Error("stripe_provenance_unavailable");
  return data.length > 0;
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? new URL(req.url).searchParams.get("secret") ?? "";
  if (!CRON_SECRET || !CRON_SECRET.trim() || secret !== CRON_SECRET) return new Response("forbidden", { status: 403 });

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
  const { data: rows, error } = await admin.from("workspace_state").select("workspace_id, data, updated_at");
  if (error) return json({ error: error.message }, 500);

  const now = new Date();
  const GRACE_DAYS = 7;
  const RETRY_DAYS = 3;
  const ADVANCE_DAYS = 3; // เตือนล่วงหน้าก่อนครบกำหนดกี่วัน (กัน churn จาก 'ลืมต่อ')
  let renewed = 0, pastDue = 0, downgraded = 0, failed = 0, remindedSoon = 0;
  let stripeSkipped = 0, provenanceBlocked = 0, writeBlocked = 0;

  const emailTasks: Promise<void>[] = [];

  for (const row of rows ?? []) {
    const state = (row.data ?? {}) as Record<string, any>;
    const sub = state.subscription;
    if (!sub || typeof sub !== "object" || Array.isArray(sub)) continue;
    if (hasStripeEvidence(sub)) { stripeSkipped++; continue; }
    if (sub.plan === "free" || !sub.currentPeriodEnd) continue;
    try {
      if (await hasStripeMapping(admin, row.workspace_id)) { stripeSkipped++; continue; }
    } catch {
      // Fail closed per workspace; never send local invoices on missing provenance.
      provenanceBlocked++;
      continue;
    }
    // Only the exact scanned revision may be mutated. A concurrent provider
    // webhook or other writer can change workspace_state while the cron runs.
    if (row.updated_at !== null && (typeof row.updated_at !== "string" || !row.updated_at)) {
      writeBlocked++;
      continue;
    }
    let dirty = false;
    let rowRenewed = 0, rowPastDue = 0, rowDowngraded = 0, rowFailed = 0, rowRemindedSoon = 0;
    const rowEmailTasks: (() => Promise<void>)[] = [];

    // dunning: ใบแจ้งหนี้ pending ที่ค้างเกิน RETRY_DAYS → ทำเครื่องหมายล้มเหลว
    let hadFailure = false;
    for (const inv of sub.invoices ?? []) {
      if (inv.status === "pending" && (now.getTime() - new Date(inv.date).getTime()) > RETRY_DAYS * 86400000) {
        inv.status = "failed"; rowFailed++; dirty = true; hadFailure = true;
      }
    }
    if (hadFailure) {
      const wsId = row.workspace_id;
      const planSnap = sub.plan;
      rowEmailTasks.push(async () => {
        const userEmail = await getUserEmail(admin, wsId);
        await Promise.all([
          userEmail ? sendMail(userEmail, `⚠️ การชำระเงินล้มเหลว — CEO AI Thailand`, paymentFailedHtml(planSnap)) : Promise.resolve(),
          sendMail(ADMIN_EMAIL, `[CEO AI] Payment Failed — ${planSnap} — ${wsId.slice(0, 8)}`, adminBillingHtml("payment_failed", wsId, planSnap, userEmail ?? null)),
        ]);
      });
    }

    const end = new Date(sub.currentPeriodEnd);
    const overdueMs = now.getTime() - end.getTime();

    // เตือนล่วงหน้า (automate ผ่าน cron ล้วน ๆ ไม่พึ่ง payment gateway):
    // ยังไม่ครบกำหนด + เหลือ ≤ ADVANCE_DAYS + จ่ายเอง (autoRenew=false) → ยิงเมล 'ใกล้ครบกำหนด' ครั้งเดียวต่อรอบ
    // ถ้าเตือนชัดแล้วลูกค้ายังไม่ต่อ = สัญญาณจริงว่า benefit ไม่พอ → คัดกรองลูกค้าตัวจริงโดยตรง (ไม่ใช่หลุดเพราะลืม)
    if (overdueMs < 0 && !sub.autoRenew && sub.status !== "cancelled"
        && (-overdueMs) <= ADVANCE_DAYS * 86400000
        && sub.reminderSentFor !== sub.currentPeriodEnd) {
      const daysLeft = Math.max(1, Math.ceil((-overdueMs) / 86400000));
      const amount = PRICE[sub.plan] ?? 0;
      sub.reminderSentFor = sub.currentPeriodEnd; // กันเตือนซ้ำรายวัน (reset เองเมื่อรอบใหม่ → ค่าต่างจากเดิม)
      rowRemindedSoon++; dirty = true;

      const wsId = row.workspace_id;
      const planSnap = sub.plan;
      rowEmailTasks.push(async () => {
        const userEmail = await getUserEmail(admin, wsId);
        if (userEmail) await sendMail(userEmail, `🔔 ใกล้ครบกำหนดต่ออายุ (อีก ${daysLeft} วัน) — ${planSnap} CEO AI Thailand`, advanceReminderHtml(planSnap, amount, daysLeft));
      });
    }

    if (overdueMs >= 0) {
      if (sub.autoRenew && sub.status !== "cancelled") {
        const amount = PRICE[sub.plan] ?? 0;
        const invoice = { id: "inv-cron-" + Date.now().toString(36) + renewed, date: now.toISOString(), plan: sub.plan, amount, status: "pending" };
        sub.invoices = [invoice, ...(sub.invoices ?? [])];
        sub.currentPeriodEnd = addMonths(sub.currentPeriodEnd, 1);
        sub.status = "active";
        rowRenewed++; dirty = true;

        // ส่ง renewal reminder
        const wsId = row.workspace_id;
        const planSnap = sub.plan;
        rowEmailTasks.push(async () => {
          const userEmail = await getUserEmail(admin, wsId);
          await Promise.all([
            userEmail ? sendMail(userEmail, `🔔 ครบกำหนดชำระค่าบริการ — ${planSnap} CEO AI Thailand`, renewalReminderHtml(planSnap, amount)) : Promise.resolve(),
            sendMail(ADMIN_EMAIL, `[CEO AI] Renewal Invoice — ${planSnap} — ${wsId.slice(0, 8)}`, adminBillingHtml("renewal_invoice", wsId, planSnap, userEmail ?? null)),
          ]);
        });
      } else if (overdueMs >= GRACE_DAYS * 86400000) {
        const prevPlan = sub.plan;
        sub.plan = "free"; sub.status = "cancelled"; sub.autoRenew = false;
        rowDowngraded++; dirty = true;

        const wsId = row.workspace_id;
        rowEmailTasks.push(async () => {
          const userEmail = await getUserEmail(admin, wsId);
          await Promise.all([
            userEmail ? sendMail(userEmail, `📦 แพ็กเกจถูกลดระดับเป็น Free — CEO AI Thailand`, downgradedHtml()) : Promise.resolve(),
            sendMail(ADMIN_EMAIL, `[CEO AI] Downgraded to Free — was ${prevPlan} — ${wsId.slice(0, 8)}`, adminBillingHtml("downgraded", wsId, prevPlan, userEmail ?? null)),
          ]);
        });
      } else if (sub.status !== "past_due") {
        // จ่ายเอง (PromptPay ไม่มี auto-charge): ครบกำหนดแล้ว → ตั้ง past_due + เตือนล่วงหน้า
        // ยังไม่ตัดสิทธิ์ทันที — ผ่อนผัน GRACE_DAYS ก่อน downgrade (นโยบาย "เตือน + ผ่อนผัน")
        sub.status = "past_due";
        rowPastDue++; dirty = true;

        const amount = PRICE[sub.plan] ?? 0;
        const wsId = row.workspace_id;
        const planSnap = sub.plan;
        rowEmailTasks.push(async () => {
          const userEmail = await getUserEmail(admin, wsId);
          await Promise.all([
            userEmail ? sendMail(userEmail, `🔔 ครบกำหนดต่ออายุ — ${planSnap} CEO AI Thailand`, renewalReminderHtml(planSnap, amount)) : Promise.resolve(),
            sendMail(ADMIN_EMAIL, `[CEO AI] Past Due (grace ${GRACE_DAYS}d) — ${planSnap} — ${wsId.slice(0, 8)}`, adminBillingHtml("past_due", wsId, planSnap, userEmail ?? null)),
          ]);
        });
      }
    }

    if (dirty) {
      state.subscription = sub;
      try {
        // Recheck after calculating the local changes and before committing them.
        if (await hasStripeMapping(admin, row.workspace_id)) { stripeSkipped++; continue; }
      } catch {
        provenanceBlocked++;
        continue;
      }
      try {
        const update = admin.from("workspace_state")
          .update({ data: state, updated_at: new Date().toISOString() }).eq("workspace_id", row.workspace_id);
        const guardedUpdate = row.updated_at === null
          ? update.is("updated_at", null) : update.eq("updated_at", row.updated_at);
        const { data: written, error: writeError } = await guardedUpdate.select("workspace_id").maybeSingle();
        if (writeError || written?.workspace_id !== row.workspace_id) { writeBlocked++; continue; }
      } catch {
        writeBlocked++;
        continue;
      }
      renewed += rowRenewed; pastDue += rowPastDue; downgraded += rowDowngraded;
      failed += rowFailed; remindedSoon += rowRemindedSoon;
      // Never send a message for a stale or failed write.
      emailTasks.push(...rowEmailTasks.map(task => task()));
    }
  }

  // ส่งอีเมลทั้งหมด (fire-and-forget หลัง DB update)
  await Promise.allSettled(emailTasks);

  return json({ ok: provenanceBlocked === 0 && writeBlocked === 0, renewed, past_due: pastDue, downgraded,
    failed, reminded_soon: remindedSoon, scanned: rows?.length ?? 0, stripe_skipped: stripeSkipped,
    provenance_blocked: provenanceBlocked, write_blocked: writeBlocked }, 200);
});

function json(obj: unknown, status = 200): Response {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
}
