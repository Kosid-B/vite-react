import { isSupabaseEnabled, supabase } from './supabase';
import { isRealPayment } from './skillStats';

/** อัปสลิปในแอป + คิวแอดมินยืนยัน (ตาราง payment_submissions + bucket payment-slips)
 *  อนุมัติแล้ว → client ของผู้ใช้เอง (Billing) เปิดใช้งานแพ็กให้ (ไม่เขียนข้าม workspace) */

export type PaymentStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentSubmission {
  id: string;
  workspaceId: string;
  plan: string;
  cycle: string;
  amount: number;
  slipPath: string;
  status: PaymentStatus;
  note: string;
  createdAt: string;
  slipUrl?: string;   // signed URL (เฉพาะฝั่งแอดมินตอน list)
}

interface Row {
  id: string; workspace_id: string; plan: string; cycle: string; amount: number;
  slip_path: string; status: PaymentStatus; note: string; created_at: string;
}
const toSub = (r: Row): PaymentSubmission => ({
  id: r.id, workspaceId: r.workspace_id, plan: r.plan, cycle: r.cycle, amount: Number(r.amount),
  slipPath: r.slip_path, status: r.status, note: r.note, createdAt: r.created_at?.slice(0, 10) ?? '',
});

function extOf(file: File): string {
  if (file.type === 'application/pdf') return 'pdf';
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  return 'jpg';
}

/** ผู้ใช้อัปสลิป → อัปไฟล์เข้า bucket + สร้างแถว pending */
export async function submitPaymentSlip(input: {
  wsId: string | null; plan: string; cycle: string; amount: number; file: File;
}): Promise<{ error?: string; id?: string }> {
  if (!isSupabaseEnabled || !supabase) return { error: 'ใช้ได้เฉพาะโหมดออนไลน์ (ล็อกอิน)' };
  if (!input.wsId) return { error: 'ยังไม่พบ workspace — ลองรีเฟรชหน้า' };
  if (input.file.size > 5_242_880) return { error: 'ไฟล์ใหญ่เกิน 5MB' };
  const path = `${input.wsId}/${Date.now()}.${extOf(input.file)}`;
  const up = await supabase.storage.from('payment-slips').upload(path, input.file, { contentType: input.file.type });
  if (up.error) return { error: up.error.message };
  const { data, error } = await supabase.from('payment_submissions').insert({
    workspace_id: input.wsId, plan: input.plan, cycle: input.cycle, amount: input.amount, slip_path: path,
  }).select('id').maybeSingle();
  if (error) return { error: error.message };
  return { id: data?.id as string };
}

/** ตรวจสลิปกับ record ธนาคารจริงผ่าน SlipOK (server-side) → เปิดแพ็กให้เมื่อผ่าน
 *  ใช้เมื่อ PAYMENT.slipOkLive = true · server เป็นผู้เขียน plan (ปิดช่องโหว่ client-trust) */
export interface VerifySlipResult {
  ok: boolean;
  reason?: string;
  code?: number;
  subscription?: unknown;
  appliedPaymentIds?: string[];
  currentPeriodEnd?: string;
}
/** อ่านเหตุผลจากคำตอบ non-2xx ของ edge function
 *  🔴 `FunctionsHttpError.context` คือ **`Response` ตัวจริง** ⇒ `.body` เป็น `ReadableStream`
 *     ไม่ใช่ JSON ที่ถอดแล้ว · cast ตรง ๆ จะได้วัตถุที่ไม่มี `reason` ⇒ ผู้ใช้เห็นแต่ข้อความกลาง ๆ
 *     ทั้งที่ `slipReasonText` มีคำแนะนำเฉพาะเรื่อง (รอธนาคาร · บัญชีผู้รับผิด) รออยู่แล้ว
 *  ⇒ ต้อง `await context.json()` · เก็บไว้ที่เดียวเพราะมีสองทางเรียก (slip + top-up slip)
 */
async function readFnError(error: unknown): Promise<VerifySlipResult | null> {
  const ctx = (error as { context?: unknown })?.context;
  if (!ctx) return null;
  // ทาง 1: Response จริง (FunctionsHttpError) — ต้องถอด stream ก่อน
  if (typeof (ctx as Response)?.json === 'function') {
    try { return (await (ctx as Response).clone().json()) as VerifySlipResult; }
    catch { /* ไม่ใช่ JSON */ }
    try {
      const txt = await (ctx as Response).clone().text();
      return txt ? (JSON.parse(txt) as VerifySlipResult) : null;
    } catch { return null; }
  }
  // ทาง 2: รูปเก่า/รูปอื่นที่แนบ body มาตรง ๆ
  const raw = (ctx as { body?: unknown }).body;
  try {
    if (typeof raw === 'string') return JSON.parse(raw) as VerifySlipResult;
    if (raw && typeof raw === 'object' && !(raw instanceof ReadableStream)) return raw as VerifySlipResult;
  } catch { /* ignore */ }
  return null;
}

/** หยุดการตัดเงินที่ **ผู้ให้บริการ** ก่อนทำอะไรที่ย้อนไม่ได้กับ workspace
 *  🔴 ปิดช่องโหว่ P1 (Codex · 25 ธ.ค. 2569 · ตระกูลเดียวกับ ledger #141):
 *     `deleteWorkspace()` ลบแถว `workspaces` ⇒ `workspace_state` หายตาม (cascade)
 *     ⇒ `subscription.providerSubscriptionId` หายไปด้วย ⇒ **ไม่มีใครยกเลิกที่ Stripe ได้อีกเลย**
 *     แต่ `mode:"subscription"` ของ Stripe ยังตัดเงินงวดถัดไปต่อ ⇒ เก็บเงินค่าของที่เข้าใช้ไม่ได้แล้ว
 *  ⇒ `immediate: true` เพราะปลายทางกำลังจะหายไป — สิ้นรอบไม่มีความหมายอีกต่อไป
 *  ⇒ คืน `cancelledAtProvider: true` แม้เขียนสถานะฝั่งเราล้มเหลว (ของที่เรารออยู่คือ "เงินหยุดแล้วไหม")
 */
export async function stopProviderBilling(
  workspaceId: string,
  opts: { immediate?: boolean } = {},
): Promise<{ ok: boolean; reason: string; cancelledAtProvider: boolean }> {
  if (!supabase) return { ok: true, reason: '', cancelledAtProvider: false };
  const { data: res, error } = await supabase.functions.invoke('stripe-cancel-subscription', {
    body: { workspaceId, immediate: opts.immediate === true },
  });
  const bag = (res ?? {}) as { ok?: boolean; reason?: string; cancelledAtProvider?: boolean };
  if (bag.ok === true) return { ok: true, reason: '', cancelledAtProvider: bag.cancelledAtProvider === true };
  // non-2xx ⇒ `res` เป็น null ⇒ เหตุผลอยู่ใน `error.context` (Response) เท่านั้น
  const body = (await readFnError(error)) as
    | { reason?: unknown; error?: unknown; cancelledAtProvider?: unknown }
    | null;
  const reason = String(bag.reason ?? body?.reason ?? body?.error ?? '') || 'cancel_failed';
  const atProvider = bag.cancelledAtProvider === true || body?.cancelledAtProvider === true;
  // เงินหยุดแล้วแต่เขียนสถานะของเราไม่ลง = ปลอดภัยพอที่จะไปต่อ (แถวกำลังจะถูกลบอยู่แล้ว)
  return { ok: atProvider, reason: atProvider ? '' : reason, cancelledAtProvider: atProvider };
}

/** รหัสเหตุผลจากคำตอบ non-2xx ของ edge function ตัวไหนก็ได้ (คนละเรื่องกับสลิป)
 *  🔴 `supabase.functions.invoke` คืน `data = null` เมื่อสถานะไม่ใช่ 2xx ⇒ อ่าน `res?.error` ไม่เจออะไรเลย
 *     ⇒ หน้าจอที่พึ่งแต่ `res.error` จะตกไปใช้ข้อความกลาง ๆ ทั้งที่ปลายทางบอกเหตุผลมาแล้ว
 *     (เกิดจริงกับ `delete-account` ที่ตอบ 403/502/503 · Codex P2 · 25 ธ.ค. 2569)
 *  ⇒ เก็บไว้ที่เดียวกับ `readFnError` เพราะเป็นการถอด `Response` ชุดเดียวกัน
 */
export async function fnErrorReason(error: unknown): Promise<string> {
  const body = await readFnError(error);
  const bag = body as { error?: unknown; reason?: unknown } | null;
  return String(bag?.error ?? bag?.reason ?? '');
}

export async function verifySlip(input: {
  workspaceId: string; submissionId: string; plan: string; cycle: string;
}): Promise<VerifySlipResult> {
  if (!isSupabaseEnabled || !supabase) return { ok: false, reason: 'offline' };
  const { data, error } = await supabase.functions.invoke('verify-slip', { body: input });
  if (error) {
    // edge function ตอบ non-2xx → อ่าน body ที่แนบ reason มา (ถ้ามี)
    const parsed = await readFnError(error);
    return parsed ?? { ok: false, reason: error.message || 'verify_failed' };
  }
  return (data as VerifySlipResult) ?? { ok: false, reason: 'no_response' };
}

/** ข้อความไทยของเหตุผลที่ตรวจสลิปไม่ผ่าน (map จาก reason ของ verify-slip) */
export function slipReasonText(reason?: string): string {
  switch (reason) {
    case 'duplicate_slip':      return 'สลิปนี้เคยใช้เปิดแพ็กแล้ว (กันใช้ซ้ำ)';
    case 'amount_too_low':
    case 'amount_mismatch':     return 'ยอดโอนไม่ตรงกับราคาแพ็ก';
    case 'receiver_mismatch':   return 'บัญชีผู้รับไม่ตรงกับบัญชีบริษัท — ตรวจว่าโอนเข้าบัญชี K BIZ ที่ถูกต้อง';
    case 'bank_delay':          return 'สลิปธนาคารนี้ (กรุงเทพ/ไทยพาณิชย์) ต้องรอตรวจสัก 1–8 นาทีหลังโอน — กรุณารอสักครู่แล้วอัปสลิปใหม่';
    case 'bank_busy':           return 'ระบบธนาคารขัดข้องชั่วคราว — ลองใหม่อีกครั้งใน 15 นาที';
    case 'qr_expired':          return 'QR บนสลิปหมดอายุ หรือไม่พบรายการจริง — ตรวจว่าเป็นสลิปโอนสำเร็จ';
    case 'not_payment_qr':      return 'QR บนรูปไม่ใช่ QR สำหรับตรวจการชำระเงิน — กรุณาอัปสลิปการโอนจริง';
    case 'no_qr':               return 'ไม่พบ QR บนรูป — อัปรูปสลิปเต็มใบที่เห็น QR ด้านล่างชัดเจน';
    case 'bad_image':           return 'ไฟล์รูปไม่ถูกต้อง — อัปรูปสลิปที่ชัดเจน (JPG/PNG/WEBP)';
    // ปัญหาฝั่งร้าน (ไม่ใช่ความผิดลูกค้า) — ให้ความมั่นใจว่าเงินไม่หาย ทีมงานจัดการให้
    case 'slipok_config':
    case 'slipok_quota':        return 'ระบบตรวจสลิปของร้านขัดข้องชั่วคราว — การโอนของคุณยังอยู่ครบ กรุณาติดต่อทีมงาน (support@b-tctraining.com / LINE) แล้วเราจะเปิดแพ็กให้ทันที';
    case 'slip_not_verified':   return 'ตรวจสลิปไม่ผ่าน — รูปอาจไม่ใช่สลิปโอนจริง หรืออ่าน QR ไม่ได้';
    case 'slipok_not_configured':
    case 'slipok_unreachable':
    case 'slipok_bad_response': return 'ระบบตรวจสลิปไม่พร้อมชั่วคราว — ลองใหม่ หรือติดต่อทีมงาน';
    case 'not_a_member':
    case 'unauthorized':        return 'ไม่มีสิทธิ์ดำเนินการ — ลองล็อกอินใหม่';
    default:                    return 'ตรวจสลิปไม่สำเร็จ กรุณาลองใหม่หรือติดต่อทีมงาน';
  }
}

/** คำขอชำระเงินของ workspace ฉัน (ใช้ตรวจว่ามีอันที่อนุมัติแล้วเพื่อเปิดใช้งาน) */
export async function listMyPayments(wsId: string | null): Promise<PaymentSubmission[]> {
  if (!isSupabaseEnabled || !supabase || !wsId) return [];
  const { data } = await supabase.from('payment_submissions').select('*')
    .eq('workspace_id', wsId).order('created_at', { ascending: false });
  return (data as Row[] ?? []).map(toSub);
}

/** แอดมิน: คำขอที่รออนุมัติ + signed URL ของสลิป (ดูรูปได้) */
export async function listPendingPayments(): Promise<PaymentSubmission[]> {
  if (!isSupabaseEnabled || !supabase) return [];
  const { data } = await supabase.from('payment_submissions').select('*')
    .eq('status', 'pending').order('created_at', { ascending: true });
  const subs = (data as Row[] ?? []).map(toSub);
  await Promise.all(subs.map(async (s) => {
    if (!s.slipPath) return;
    const { data: signed } = await supabase!.storage.from('payment-slips').createSignedUrl(s.slipPath, 3600);
    s.slipUrl = signed?.signedUrl;
  }));
  return subs;
}

/** แอดมิน: การจ่ายที่สำเร็จแล้ว (approved) ล่าสุด — ให้เห็นยอดขายจริง ไม่ใช่แค่คิวรอตรวจ */
export async function listApprovedPayments(limit = 50): Promise<PaymentSubmission[]> {
  if (!isSupabaseEnabled || !supabase) return [];
  const { data } = await supabase.from('payment_submissions').select('*')
    .eq('status', 'approved').order('reviewed_at', { ascending: false }).limit(limit);
  return (data as Row[] ?? []).map(toSub);
}

/** แอดมิน: อนุมัติ/ปฏิเสธคำขอ */
export async function reviewPayment(id: string, status: 'approved' | 'rejected', note = ''): Promise<string> {
  if (!isSupabaseEnabled || !supabase) return 'ใช้ได้เฉพาะโหมดออนไลน์';
  const { data: u } = await supabase.auth.getUser();
  const { error } = await supabase.from('payment_submissions')
    .update({ status, note, reviewed_at: new Date().toISOString(), reviewed_by: u?.user?.id ?? null })
    .eq('id', id);
  return error ? error.message : '';
}

/** แอดมินเปิด AI credits (top-up) ให้ workspace หลังยืนยันการชำระเงิน — เรียก rpc grant_ai_topup
 *  (server gate ด้วย is_app_admin) · credits ใช้ได้เฉพาะเดือนปัจจุบัน */
export async function grantAiTopup(workspaceId: string, credits: number): Promise<string | null> {
  if (!isSupabaseEnabled || !supabase) return 'ต้องเชื่อม Supabase ก่อน';
  const { error } = await supabase.rpc('grant_ai_topup', { p_workspace: workspaceId, p_credits: credits });
  return error ? error.message : null;
}

/* ── Top-up requests: คิวในแอป (user แจ้งโอน → admin กดเปิด credits/tokens) ── */
export interface TopupRequest {
  id: string; workspaceId: string; packId: string; credits: number; price: number;
  tokens?: number; // แพ็ก token (0053) — call pack จะเป็น undefined
  status: string; createdAt: string;
}

/** user: แจ้งคำขอ top-up (หลังโอน) → เข้าคิว pending */
export async function submitTopupRequest(wsId: string, pack: { id: string; calls: number; price: number }): Promise<string | null> {
  if (!isSupabaseEnabled || !supabase) return 'ใช้ได้เฉพาะโหมดออนไลน์';
  const { error } = await supabase.from('ai_topup_request').insert({
    workspace_id: wsId, pack_id: pack.id, credits: pack.calls, price: pack.price,
  });
  return error ? error.message : null;
}

/** user: แจ้งคำขอ "ซื้อ token เพิ่ม" (แพ็ก token) → เข้าคิว pending (admin เปิดให้ · จำนวน token = server-side) */
export async function submitTokenTopupRequest(wsId: string, pack: { id: string; tokens: number; price: number }): Promise<string | null> {
  if (!isSupabaseEnabled || !supabase) return 'ใช้ได้เฉพาะโหมดออนไลน์';
  const { error } = await supabase.from('ai_topup_request').insert({
    workspace_id: wsId, pack_id: pack.id, tokens: pack.tokens, price: pack.price,
  });
  return error ? error.message : null;
}

/** admin: อนุมัติคำขอ token top-up → เปิด token + ปิดคำขอ (atomic ผ่าน rpc · จำนวนจาก pack_id) */
export async function approveTokenTopupRequest(id: string): Promise<string | null> {
  if (!isSupabaseEnabled || !supabase) return 'ใช้ได้เฉพาะโหมดออนไลน์';
  const { error } = await supabase.rpc('approve_token_topup_request', { p_id: id });
  return error ? error.message : null;
}

/** admin: รายการคำขอ top-up ที่รอเปิด */
export async function listPendingTopups(): Promise<TopupRequest[]> {
  if (!isSupabaseEnabled || !supabase) return [];
  const { data } = await supabase.from('ai_topup_request').select('*')
    .eq('status', 'pending').order('created_at', { ascending: true });
  return (data ?? []).map((r: Record<string, unknown>) => ({
    id: String(r.id), workspaceId: String(r.workspace_id), packId: String(r.pack_id),
    credits: Number(r.credits ?? 0), price: Number(r.price),
    tokens: r.tokens != null ? Number(r.tokens) : undefined,
    status: String(r.status), createdAt: String(r.created_at),
  }));
}

/** admin: อนุมัติ → เปิด credits + ปิดคำขอ (atomic ผ่าน rpc) */
export async function approveTopupRequest(id: string): Promise<string | null> {
  if (!isSupabaseEnabled || !supabase) return 'ใช้ได้เฉพาะโหมดออนไลน์';
  const { error } = await supabase.rpc('approve_topup_request', { p_id: id });
  return error ? error.message : null;
}

/** admin: ตีกลับคำขอ */
export async function rejectTopupRequest(id: string): Promise<string | null> {
  if (!isSupabaseEnabled || !supabase) return 'ใช้ได้เฉพาะโหมดออนไลน์';
  const { error } = await supabase.from('ai_topup_request')
    .update({ status: 'rejected', decided_at: new Date().toISOString() }).eq('id', id);
  return error ? error.message : null;
}

/** user: อัปสลิป top-up → สร้างคำขอ (slip_path) → คืน requestId ให้ verify ต่อ */
export async function submitTopupSlip(wsId: string, pack: { id: string; calls: number; price: number }, file: File): Promise<{ error?: string; requestId?: string }> {
  if (!isSupabaseEnabled || !supabase) return { error: 'ใช้ได้เฉพาะโหมดออนไลน์' };
  if (file.size > 5_242_880) return { error: 'ไฟล์ใหญ่เกิน 5MB' };
  const path = `${wsId}/topup-${Date.now()}.${extOf(file)}`;
  const up = await supabase.storage.from('payment-slips').upload(path, file, { contentType: file.type });
  if (up.error) return { error: up.error.message };
  const { data, error } = await supabase.from('ai_topup_request').insert({
    workspace_id: wsId, pack_id: pack.id, credits: pack.calls, price: pack.price, slip_path: path,
  }).select('id').maybeSingle();
  if (error) return { error: error.message };
  return { requestId: data?.id as string };
}

/** ตรวจสลิป top-up กับธนาคารจริง (SlipOK) → เปิด credits ทันทีเมื่อผ่าน */
export async function verifyTopupSlip(input: { workspaceId: string; requestId: string }): Promise<VerifySlipResult> {
  if (!isSupabaseEnabled || !supabase) return { ok: false, reason: 'offline' };
  const { data, error } = await supabase.functions.invoke('verify-topup-slip', { body: input });
  if (error) {
    const parsed = await readFnError(error);
    return parsed ?? { ok: false, reason: error.message || 'verify_failed' };
  }
  return (data as VerifySlipResult) ?? { ok: false, reason: 'no_response' };
}

/** ยกเลิกการต่ออายุ — ต้องสั่งที่ Stripe ด้วย ไม่ใช่แค่เปลี่ยน JSON ของเรา
 *  🔴 เดิม `Billing.cancelSub()` เขียนแค่ `status:'cancelled'` ฝั่ง client
 *     แต่เซสชันเป็น `mode:"subscription"` ⇒ **Stripe ตัดเงินงวดถัดไปต่อ** ทั้งที่จอบอกว่ายกเลิกแล้ว
 *     (Codex P1 · 25 ธ.ค. 2569) ⇒ ของจริงต้องผ่าน edge function ที่ถือ secret key
 *  คืน `ok:false` = **ยังไม่ได้ยกเลิก** ⇒ UI ห้ามแสดงว่ายกเลิกสำเร็จ */
export interface CancelSubResult {
  ok: boolean;
  reason?: string;
  cancelledAtProvider?: boolean;
  subscription?: unknown;
}
export async function cancelStripeSubscription(workspaceId: string): Promise<CancelSubResult> {
  if (!isSupabaseEnabled || !supabase) return { ok: false, reason: 'offline' };
  const { data, error } = await supabase.functions.invoke('stripe-cancel-subscription', {
    body: { workspaceId },
  });
  if (error) {
    const parsed = (await readFnError(error)) as CancelSubResult | null;
    return parsed ?? { ok: false, reason: error.message || 'cancel_failed' };
  }
  return (data as CancelSubResult) ?? { ok: false, reason: 'no_response' };
}

/** ข้อความอธิบายเหตุที่ยกเลิกไม่สำเร็จ — ห้ามปล่อยให้ผู้ใช้เห็นรหัสดิบ */
export function cancelReasonText(reason?: string): string {
  switch (reason) {
    case 'provider_id_missing':
      return 'ระบบยังไม่มีรหัสการสมัครฝั่งผู้ให้บริการสำหรับบัญชีนี้ จึงยกเลิกแทนคุณไม่ได้ — ' +
             'กรุณาติดต่อ support@b-tctraining.com เพื่อให้ทีมงานยกเลิกให้ (การตัดเงินยังทำงานอยู่จนกว่าจะยกเลิก)';
    case 'gateway_not_configured':
    case 'stripe_error':
      return 'ติดต่อผู้ให้บริการชำระเงินไม่สำเร็จ ยังไม่ได้ยกเลิก — ลองใหม่อีกครั้ง หรือแจ้ง support@b-tctraining.com';
    case 'save_failed':
    case 'save_conflict':
      return 'หยุดการตัดเงินกับผู้ให้บริการเรียบร้อยแล้ว แต่บันทึกสถานะในระบบไม่สำเร็จ ' +
             '(อาจมีคนในทีมแก้ข้อมูลพร้อมกัน) — รีเฟรชหน้านี้ แล้วถ้าสถานะยังไม่เปลี่ยน แจ้ง support@b-tctraining.com';
    case 'subscription_changed':
      return 'มีการสมัครแพ็กใหม่เข้ามาระหว่างที่กำลังยกเลิก — รายการเดิมถูกหยุดตัดเงินแล้ว ' +
             'แต่รายการใหม่ยังทำงานอยู่ · รีเฟรชหน้านี้แล้วกดยกเลิกอีกครั้งถ้าต้องการหยุดรายการใหม่ด้วย';
    case 'subscription_owner_mismatch':
      return 'รหัสการสมัครที่บันทึกไว้ไม่ตรงกับพื้นที่ทำงานนี้ จึงไม่ยกเลิกให้เพื่อความปลอดภัย — ' +
             'แจ้ง support@b-tctraining.com (การตัดเงินยังทำงานอยู่)';
    case 'not_a_member':
    case 'unauthorized':
      return 'บัญชีนี้ไม่มีสิทธิ์ยกเลิกแพ็กของพื้นที่ทำงานนี้';
    case 'offline':
      return 'ใช้ได้เฉพาะโหมดออนไลน์ (ล็อกอิน)';
    default:
      return 'ยกเลิกไม่สำเร็จ ยังไม่มีการเปลี่ยนแปลง — ลองใหม่อีกครั้ง หรือแจ้ง support@b-tctraining.com';
  }
}

/** สถิติ "เส้นทางรับเงินเคยถูกใช้จริงไหม" (แอดมิน) — ใช้กับ paymentReadiness()
 *  ⚠️ นับ verified จาก `verified_at` ที่ server เขียนหลัง SlipOK ผ่านเท่านั้น
 *     ห้ามนับจาก status='approved' เพราะแอดมินกดเองก็ได้ = ไม่ใช่หลักฐานว่าระบบตรวจทำงาน */
export async function paymentProofStats(): Promise<{ total: number; verified: number } | null> {
  if (!isSupabaseEnabled || !supabase) return null;
  const all = await supabase.from('payment_submissions').select('id', { count: 'exact', head: true });
  if (all.error) return null;
  const ok = await supabase.from('payment_submissions')
    .select('id', { count: 'exact', head: true }).not('verified_at', 'is', null);
  return { total: all.count ?? 0, verified: ok.error ? 0 : (ok.count ?? 0) };
}

/** จำนวน "ลูกค้าที่จ่ายเงินจริง" (แอดมิน) — ใช้ตัดสินเฟสใน stageFit.ts
 *  ⚠️ นับ **ธุรกิจ** (workspace) ไม่ใช่จำนวนรายการ · และตัด NON_REVENUE_PAY_METHODS ออกก่อนเสมอ
 *     ถ้านับทุกแถว จะได้ 146 รายการ ฿239,290 ทั้งที่เงินจริง = ฿0 (skillStats.ts อธิบายไว้)
 *     ตัวเลขที่โกหกตัวเองอันตรายกว่าไม่มีตัวเลขเลย — และเฟสที่ผิดจะพาไปทำงานผิดทั้งรอบ
 *  🟢 ชื่อคอลัมน์ยืนยันกับสคีมา production แล้ว (workspace_id/user_id — ไม่มี buyer_id)
 *  คืน null = **ตรวจไม่ได้** (ไม่ใช่ 0) ⇒ ฝั่ง UI ต้องแยกสองกรณีนี้ออกจากกัน */
export async function payingCustomerCount(): Promise<number | null> {
  if (!isSupabaseEnabled || !supabase) return null;
  const { data, error } = await supabase
    .from('skill_purchases')
    .select('workspace_id, user_id, pay_method')
    .limit(5000);
  if (error || !data) return null;
  const buyers = new Set<string>();
  for (const row of data as { workspace_id?: string | null; user_id?: string | null; pay_method?: string | null }[]) {
    if (!isRealPayment(row.pay_method ?? '')) continue;
    const key = row.workspace_id || row.user_id;
    if (key) buyers.add(key);
  }
  return buyers.size;
}
