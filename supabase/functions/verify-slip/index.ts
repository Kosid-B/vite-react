// verify-slip — ตรวจสลิปกับ record ธนาคารจริงผ่าน SlipOK แล้ว "เปิดแพ็กฝั่ง server" (service-role)
// ปิดช่องโหว่: เดิมเปิดแพ็กฝั่ง client (เชื่อรูป/เขียน plan เองได้) → ย้ายการตัดสินมาที่ server ล้วน
// verify_jwt = true: เฉพาะผู้ใช้ล็อกอิน · ราคาคำนวณฝั่ง server (กันปลอมยอด) · ผู้เรียกต้องเป็นสมาชิก workspace
//
// Deploy:  supabase functions deploy verify-slip --project-ref waigsnxhrlwtiotspaim
// Secrets: supabase secrets set SLIPOK_API_KEY=...  SLIPOK_BRANCH_ID=...
//          (ออปชัน) SLIPOK_RECEIVER_HINT=2560   ← เลขบัญชีผู้รับบางส่วนไว้จับคู่ (default = จากเลขบัญชี K BIZ)
//
// Body: { workspaceId, submissionId, plan, cycle }
//   - สลิปถูกอัปเข้า bucket payment-slips แล้ว (submitPaymentSlip) → ฟังก์ชันดึงไฟล์มาส่ง SlipOK เอง
// Return: { ok:true, plan, cycle, currentPeriodEnd } | { ok:false, reason, code? }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { CEO_MONTHLY_PRICE_THB, ANNUAL_MONTHS_CHARGED } from "../_shared/ceoPlanPricing.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SLIPOK_API_KEY = Deno.env.get("SLIPOK_API_KEY") ?? "";
const SLIPOK_BRANCH_ID = Deno.env.get("SLIPOK_BRANCH_ID") ?? "";
// ชั้นเสริม: จับคู่เลขบัญชีผู้รับบางส่วน — ค่าเริ่มต้น "" = ปิด (พึ่ง SlipOK ที่ผูกบัญชีกับสาขาแล้ว
// → SlipOK ตรวจว่าเงินเข้าบัญชีเราจริงให้ในตัว) · ตั้ง SLIPOK_RECEIVER_HINT=2560 เพื่อเปิดชั้นนี้เพิ่ม
const RECEIVER_HINT = Deno.env.get("SLIPOK_RECEIVER_HINT") ?? "";

// แจ้งเตือน admin เมื่อมีการจ่ายสำเร็จ (ใช้ Resend เหมือน promptpay-webhook/billing-cron)
const ADMIN_EMAIL = "support@b-tctraining.com";
const FROM_EMAIL = "CEO AI Thailand <noreply@ceoaithailand.org>";
async function sendMail(to: string, subject: string, html: string): Promise<void> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to: [to], subject, html }),
  }).catch(() => {}); // fire-and-forget — ไม่ให้อีเมลล้มมากระทบการเปิดแพ็ก
}
function adminPaidHtml(plan: string, amount: number, cycle: string, wsId: string, payer: string | null, sender: string, ref: string): string {
  return `<div style="font-family:sans-serif;max-width:520px">
  <h2 style="color:#06b6d4">💰 มีการชำระเงินสำเร็จ (SlipOK)</h2>
  <table style="font-size:14px;line-height:1.9">
    <tr><td style="color:#64748b">แพ็ก</td><td><b>${plan}</b> · ${cycle === "yearly" ? "รายปี" : "รายเดือน"}</td></tr>
    <tr><td style="color:#64748b">ยอด</td><td><b>฿${amount.toLocaleString()}</b></td></tr>
    <tr><td style="color:#64748b">ผู้ใช้</td><td>${payer ?? "-"}</td></tr>
    <tr><td style="color:#64748b">ผู้โอน (สลิป)</td><td>${sender || "-"}</td></tr>
    <tr><td style="color:#64748b">Workspace</td><td>${wsId.slice(0, 8)}</td></tr>
    <tr><td style="color:#64748b">Ref</td><td>${ref || "-"}</td></tr>
  </table>
  <p style="color:#94a3b8;font-size:13px">ตรวจกับธนาคารผ่าน SlipOK แล้ว · แพ็กเปิดอัตโนมัติ (ไม่ต้อง action)</p>
</div>`;
}

// ราคาจริง (ฝั่ง server เท่านั้น) — หน่วย: บาท
// 🔴 ต้องตรงกับแหล่งเดียว src/lib/access.ts: PLAN_PRICE_NUM (790/1490/5900)
//    + annualPrice() = ราคาเดือน × ANNUAL_MONTHS_CHARGED (**11 เดือน** ตั้งแต่ 11 ก.ย. 2569)
//    ⇒ รายปี 8,690 / 16,390 / 64,900
// ⚠️ เคยค้างที่ 10 เดือน (7,900/14,900/59,000) ทั้งที่หน้าชำระเงินเก็บ 11 เดือน
//    ⇒ อัปสลิป ฿14,900 แล้วได้ Growth เต็มปี = เก็บขาด 1,490 และหลุด MIN_MARGIN_PCT
//    ด่าน: src/lib/__tests__/stripeServerPrices.test.ts (อ่านไฟล์นี้เป็นข้อความเทียบกับ access.ts)
const PRICE_MONTHLY: Readonly<Record<string, number>> = CEO_MONTHLY_PRICE_THB;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", ...cors } });

function addMonths(iso: string, n: number): string {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + n);
  return d.toISOString();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method_not_allowed" }, 405);
  if (!SLIPOK_API_KEY || !SLIPOK_BRANCH_ID) return json({ ok: false, reason: "slipok_not_configured" }, 503);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  // ── ยืนยันตัวตนจาก JWT ──
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData, error: authErr } = await admin.auth.getUser(jwt);
  if (authErr || !userData?.user) return json({ ok: false, reason: "unauthorized" }, 401);
  const user = userData.user;

  let body: { workspaceId?: string; submissionId?: string; plan?: string; cycle?: string };
  try { body = await req.json(); } catch { return json({ ok: false, reason: "bad_json" }, 400); }

  const workspaceId = String(body.workspaceId ?? "");
  const submissionId = String(body.submissionId ?? "");
  const plan = String(body.plan ?? "");
  const cycle: "yearly" | "monthly" = body.cycle === "yearly" ? "yearly" : "monthly";
  if (!Object.hasOwn(PRICE_MONTHLY, plan)) return json({ ok: false, reason: "invalid_plan" }, 400);
  if (!workspaceId || !submissionId) return json({ ok: false, reason: "missing_params" }, 400);

  // ── ผู้เรียกต้องเป็นสมาชิก workspace นี้ ──
  const { data: member } = await admin.from("workspace_members")
    .select("workspace_id").eq("workspace_id", workspaceId).eq("user_id", user.id).maybeSingle();
  if (!member) return json({ ok: false, reason: "not_a_member" }, 403);

  // ── โหลดคำขอชำระเงิน (ต้อง pending + เป็นของ workspace นี้) ──
  const { data: sub } = await admin.from("payment_submissions")
    .select("id, workspace_id, plan, cycle, amount, slip_path, status, trans_ref")
    .eq("id", submissionId).maybeSingle();
  if (!sub || sub.workspace_id !== workspaceId) return json({ ok: false, reason: "submission_not_found" }, 404);
  // 🔴 **ห้ามมีทาง "กลับมาเปิดแพ็กต่อ" ที่อิง `workspace_state`** (Codex P1 · 25 ธ.ค. 2569)
  //    `workspace_state` สมาชิก workspace **แก้เองได้** (policy `wst_all` ใน 0005 เป็น `for all`
  //    + rpc `ws_save_state` ใน 0040 รับ data ทั้งก้อน) ⇒ `appliedPaymentIds` เป็นของฝั่งลูกค้า
  //    ⇒ ถ้าให้ resume โดยดูว่า id อยู่ในลิสต์ไหม = ลบ id ออกเองแล้วกดซ้ำ ได้รอบบิลใหม่ฟรี
  //    ⇒ แลกบั๊กที่เกิดยาก (เขียนฐานล้ม) กับช่องโหว่ที่ทำได้ง่าย = ขาดทุน ⇒ **ปฏิเสธไปเลย**
  //    🟡 ผลที่ยอมรับแล้ว: ถ้าเขียน workspace_state ล้มหลังตรวจสลิปผ่าน ลูกค้าจะยังไม่ได้แพ็ก
  //       และกดซ้ำเองไม่ได้ ⇒ ปิดด้วย **อีเมลแจ้งแอดมินทันที** (ด้านล่าง) ให้คนแก้มือได้
  //    ⏭️ ทางแก้ที่ถูกจริง = rpc `security definer` ที่เขียน subscription + ปั๊มว่า "เปิดแพ็กแล้ว"
  //       ในทรานแซกชันเดียว (ตาราง payment_submissions สมาชิกแก้ไม่ได้ — update เป็นของแอดมิน)
  //       ยังไม่ทำในรอบนี้เพราะต้องย้ายตรรกะ subscription ลง SQL = เสี่ยงไหลห่างจาก TS
  if (sub.status === "approved" && sub.trans_ref) return json({ ok: false, reason: "already_verified" }, 409);
  if (!sub.slip_path) return json({ ok: false, reason: "no_slip_file" }, 400);

  const expected = PRICE_MONTHLY[plan] * (cycle === "yearly" ? ANNUAL_MONTHS_CHARGED : 1);

  let paidAmount = 0;
  let transRef = "";
  let senderName = "";
  const now = new Date().toISOString();

  // ── ดึงไฟล์สลิปจาก storage (service-role) ──
  const dl = await admin.storage.from("payment-slips").download(sub.slip_path);
  if (dl.error || !dl.data) return json({ ok: false, reason: "slip_download_failed" }, 502);

  // ── เรียก SlipOK: ส่งรูปสลิป → SlipOK อ่าน mini-QR แล้วยืนยันกับธนาคาร + กันสลิปซ้ำ ──
  let slipRes: Response;
  try {
    const form = new FormData();
    form.append("files", dl.data, "slip");
    // ไม่ส่ง amount ให้ SlipOK (กัน false-reject เมื่อจ่ายเกิน) — ตรวจ amount >= expected เองด้านล่าง
    form.append("log", "true");
    slipRes = await fetch(`https://api.slipok.com/api/line/apikey/${SLIPOK_BRANCH_ID}`, {
      method: "POST",
      headers: { "x-authorization": SLIPOK_API_KEY },
      body: form,
    });
  } catch {
    return json({ ok: false, reason: "slipok_unreachable" }, 502);
  }

  const slip = await slipRes.json().catch(() => null) as
    | { success?: boolean; code?: number; message?: string; data?: Record<string, unknown> }
    | null;

  if (!slip) return json({ ok: false, reason: "slipok_bad_response" }, 502);

  // Error response = { code, message, (บางกรณี) data } · map ครบ 16 codes ตามเอกสาร SlipOK v1.13
  // แยก "ปัญหาสลิปลูกค้า" ออกจาก "ปัญหาฝั่งร้าน (config/โควตา)" — ห้ามโทษลูกค้าว่าสลิปปลอมเมื่อเป็นความผิดเรา
  if (!slipRes.ok || slip.success !== true || !slip.data) {
    const code = Number(slip.code ?? 0);
    const reason =
        code === 1012 ? "duplicate_slip"       // สลิปซ้ำ (log:true ตรวจให้)
      : code === 1013 ? "amount_mismatch"      // ยอดไม่ตรง (เฉพาะเมื่อส่ง amount)
      : code === 1014 ? "receiver_mismatch"    // บัญชีผู้รับไม่ตรงบัญชีหลักของร้าน (log:true ตรวจให้)
      : code === 1010 ? "bank_delay"           // BBL/SCB — ต้องรอ N นาทีแล้วตรวจใหม่ (ไม่ใช่ fail ถาวร)
      : code === 1009 ? "bank_busy"            // ธนาคารขัดข้องชั่วคราว ลองใหม่ 15 นาที (ไม่เสียโควตา)
      : code === 1011 ? "qr_expired"           // QR หมดอายุ/ไม่มีรายการจริง
      : code === 1008 ? "not_payment_qr"       // QR ไม่ใช่ QR ชำระเงิน
      : code === 1007 ? "no_qr"                // รูปไม่มี QR Code
      : code === 1005 || code === 1006 ? "bad_image"    // ไฟล์ไม่ใช่ภาพ/รูปไม่ถูกต้อง
      // ── ปัญหาฝั่งร้าน (ไม่ใช่ความผิดลูกค้า) ──
      : code === 1000 || code === 1001 || code === 1002 ? "slipok_config"  // input/branch/API key ผิด
      : code === 1003 || code === 1004 || code === 1015 ? "slipok_quota"   // แพ็กหมด/เกินโควตา/ไม่พบแพ็ก
      : "slip_not_verified";
    // config/quota = ความผิดฝั่งร้าน → log ให้ทีมงานเห็นใน edge logs (ลูกค้าไม่ควรเจอเงียบ ๆ)
    if (reason === "slipok_config" || reason === "slipok_quota") {
      console.error(`SlipOK store-side error ${code}: ${String(slip.message ?? "")}`);
    }
    return json({ ok: false, reason, code, detail: String(slip.message ?? "").slice(0, 200) }, 422);
  }

  const d = slip.data as Record<string, any>;
  paidAmount = Number(d.amount ?? 0);
  transRef = String(d.transRef ?? "");
  senderName = String(d.sender?.displayName ?? d.sender?.name ?? "");
  const receiverStr = JSON.stringify(d.receiver ?? {});

  // ── ตรวจ 3 ชั้น ──
  // (ก) ยอดต้อง ≥ ราคาแพ็ก (กันจ่ายน้อยกว่าจริง)
  if (!(paidAmount + 0.01 >= expected)) {
    return json({ ok: false, reason: "amount_too_low", code: 1013, paid: paidAmount, expected }, 422);
  }
  // (ข) บัญชีผู้รับต้องเป็นของเรา (เงินเข้าบัญชี K BIZ จริง ไม่ใช่โอนเข้าที่อื่น)
  if (RECEIVER_HINT && !receiverStr.replace(/\D/g, "").includes(RECEIVER_HINT.replace(/\D/g, ""))) {
    return json({ ok: false, reason: "receiver_mismatch" }, 422);
  }
  // (ค) กันสลิปซ้ำระดับ DB (นอกเหนือจาก SlipOK) — transRef เดียวเปิดแพ็กได้ครั้งเดียว
  if (transRef) {
    const { data: dup } = await admin.from("payment_submissions")
      .select("id").eq("trans_ref", transRef).neq("id", submissionId).maybeSingle();
    if (dup) return json({ ok: false, reason: "duplicate_slip", code: 1012 }, 422);
  }

  const upd = await admin.from("payment_submissions").update({
    status: "approved", trans_ref: transRef || null, sender: senderName,
    verified_at: now, verify_method: "slipok",
    note: `SlipOK ✓ ฿${paidAmount.toLocaleString()} · ref ${transRef}`,
    reviewed_at: now,
  }).eq("id", submissionId);
  if (upd.error) {
    // ชนกับ unique trans_ref = สลิปซ้ำที่แข่งกันเข้ามา
    return json({ ok: false, reason: "duplicate_slip", code: 1012 }, 422);
  }

  // อ่าน workspace_state แล้วอัปเดต subscription (mirror activateFromSlip ฝั่ง client)
  // 🔴 **ต้องเช็ก error ของการอ่าน** (Codex P1 · 25 ธ.ค. 2569) — ปล่อยทิ้งแล้ว `ws` เป็น undefined
  //    ⇒ `state` กลายเป็น {} ⇒ upsert ด้านล่าง **ทับข้อมูลธุรกิจของลูกค้าทั้งก้อน** เหลือแค่ subscription
  //    (upsert ที่ส่ง data ทั้งก้อน = แทนที่ ไม่ใช่ merge) ⇒ อ่านไม่ได้ ต้องหยุด ห้ามเขียน
  const { data: ws, error: wsErr } = await admin.from("workspace_state")
    .select("data").eq("workspace_id", workspaceId).maybeSingle();
  if (wsErr) {
    console.error(`activation_failed ${workspaceId} sub=${submissionId}: read ${wsErr.message}`);
    await sendMail(
      ADMIN_EMAIL,
      `[CEO AI] 🚨 จ่ายเงินสำเร็จแต่อ่านข้อมูลลูกค้าไม่ได้ — ${plan}/${cycle} — ${workspaceId.slice(0, 8)}`,
      `<div style="font-family:sans-serif"><h2 style="color:#ef4444">ต้องเปิดแพ็กให้ด้วยมือ</h2>
       <p>สลิปผ่านการตรวจกับธนาคารแล้ว (ref <code>${transRef}</code> · ฿${paidAmount.toLocaleString()})
       แต่ <b>อ่าน workspace_state ไม่สำเร็จ</b> ⇒ หยุดก่อนเขียน เพื่อไม่ให้ทับข้อมูลเดิมของลูกค้า</p>
       <p>Workspace: <code>${workspaceId}</code><br>Submission: <code>${submissionId}</code><br>
       Error: <code>${wsErr.message}</code></p></div>`,
    );
    return json({ ok: false, reason: "activation_failed", detail: wsErr.message }, 500);
  }
  const state = (ws?.data ?? {}) as Record<string, any>;
  const prevSub = state.subscription ?? {};
  const applied: string[] = Array.isArray(state.appliedPaymentIds) ? state.appliedPaymentIds : [];
  const invoice = {
    id: "inv-" + submissionId.slice(0, 8), date: now, plan, amount: paidAmount, status: "paid",
  };
  state.subscription = {
    ...prevSub,
    plan,
    status: "active",
    autoRenew: false,
    billingCycle: cycle,
    currentPeriodEnd: addMonths(now, cycle === "yearly" ? 12 : 1),
    trialEndDate: null,
    invoices: [invoice, ...(Array.isArray(prevSub.invoices) ? prevSub.invoices : [])],
  };
  state.appliedPaymentIds = applied.includes(submissionId) ? applied : [...applied, submissionId];

  // 🔴 ต้อง `.select()` อ่านกลับ — ห้ามตอบ `state` ที่อยู่ในหน่วยความจำ (Codex P1 บน PR #524)
  //    trigger `trg_guard_ws_subscription` เป็นคนใส่ `subscription.srvRev` ตอนเขียน
  //    ⇒ ถ้าตอบก้อนในหน่วยความจำ client จะติดตั้ง subscription ที่ **ไม่มี srvRev**
  //    ⇒ ทุกการแก้ subscription ของเซสชันนั้นต่อจากนี้ (กดยกเลิก · ต่ออายุ) จะถูกด่านคงของเดิมไว้
  //      โดยที่ `wsSaveOk()` ยังรายงานว่าสำเร็จ = หายเงียบ **บนเส้นทางหลังจ่ายเงินสำเร็จพอดี**
  const save = await admin.from("workspace_state")
    .upsert({ workspace_id: workspaceId, data: state, updated_at: now }, { onConflict: "workspace_id" })
    .select("data").single();
  if (save.error) {
    // 🔴 จุดที่เจ็บที่สุด: เงินเข้าแล้ว สลิปผ่านแล้ว แต่แพ็กไม่เปิด และลูกค้ากดซ้ำเองไม่ได้ (409)
    //    ⇒ ห้ามล้มเงียบ — ต้องมีคนเห็นและแก้มือได้ภายในวันเดียว
    console.error(`activation_failed ${workspaceId} sub=${submissionId}: ${save.error.message}`);
    // 🔴 **ต้อง await** — ไม่ใช่ fire-and-forget เหมือนอีเมลแจ้งการจ่ายสำเร็จ
    //    ตอบ 500 แล้ว runtime ปิดตัวได้ทันที ⇒ อีเมลที่ยังส่งไม่เสร็จหายไปเงียบ ๆ
    //    และนี่คืออีเมลฉบับเดียวที่ทำให้มีคนรู้ว่าต้องเปิดแพ็กให้ลูกค้าด้วยมือ
    await sendMail(
      ADMIN_EMAIL,
      `[CEO AI] 🚨 จ่ายเงินสำเร็จแต่เปิดแพ็กไม่ได้ — ${plan}/${cycle} — ${workspaceId.slice(0, 8)}`,
      `<div style="font-family:sans-serif"><h2 style="color:#ef4444">ต้องเปิดแพ็กให้ด้วยมือ</h2>
       <p>สลิปผ่านการตรวจกับธนาคารแล้ว (ref <code>${transRef}</code> · ฿${paidAmount.toLocaleString()})
       แต่เขียน workspace_state ไม่สำเร็จ ⇒ <b>ลูกค้าจ่ายแล้วยังไม่ได้แพ็ก และกดซ้ำเองไม่ได้</b></p>
       <p>Workspace: <code>${workspaceId}</code><br>Submission: <code>${submissionId}</code><br>
       Plan: ${plan} (${cycle})<br>Error: <code>${save.error.message}</code></p></div>`,
    );
    return json({ ok: false, reason: "activation_failed", detail: save.error.message }, 500);
  }

  // แจ้ง admin ทุกการจ่ายสำเร็จ (fire-and-forget — ไม่ block การตอบกลับ)
  sendMail(
    ADMIN_EMAIL,
    `[CEO AI] 💰 ชำระเงิน ฿${paidAmount.toLocaleString()} — ${plan} — ${workspaceId.slice(0, 8)}`,
    adminPaidHtml(plan, paidAmount, cycle, workspaceId, user.email ?? null, senderName, transRef || ""),
  );

  // ของที่ตอบกลับต้องเป็น "ของที่ฐานเก็บจริง" ไม่ใช่ของที่เราตั้งใจจะเก็บ
  const saved = (save.data?.data ?? state) as Record<string, any>;
  const savedSub = saved.subscription ?? state.subscription;
  return json({
    ok: true, plan, cycle,
    currentPeriodEnd: savedSub.currentPeriodEnd,
    paid: paidAmount, transRef,
    subscription: savedSub,
    appliedPaymentIds: saved.appliedPaymentIds ?? state.appliedPaymentIds,
  });
});
