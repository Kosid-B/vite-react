// ด่าน: เหตุผลที่ตรวจสลิปไม่ผ่าน ต้องเดินทางจาก edge function ถึงหน้าจอผู้ใช้จริง
//
// 🔴 บั๊กที่ปิด (Codex P1/P2 บน PR #516 · 25 ธ.ค. 2569):
//    `FunctionsHttpError.context` คือ **`Response` ตัวจริง** ⇒ `.body` เป็น `ReadableStream`
//    โค้ดเดิม `if (raw && typeof raw === 'object') parsed = raw as VerifySlipResult`
//    ⇒ cast stream เป็นผลลัพธ์แล้วคืนออกไปโดยไม่มี `reason` เลย
//    ⇒ `bank_delay` / `receiver_mismatch` / `duplicate_slip` **ตกเป็นข้อความกลาง ๆ ทุกกรณี**
//    ทั้งที่ `slipReasonText` มีคำแนะนำเฉพาะเรื่องรออยู่แล้ว (เช่น "รอ 1–8 นาทีแล้วอัปใหม่")
//
// ⚠️ เทสต์นี้เรียกฟังก์ชันจริง ไม่ได้อ่านโค้ดเป็นข้อความ — ถ้า cast กลับไปแบบเดิมจะแดงทันที
import { describe, it, expect, vi, beforeEach } from 'vitest';

const invoke = vi.fn();
vi.mock('../supabase', () => ({
  isSupabaseEnabled: true,
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

// เลียนแบบของจริงจาก @supabase/functions-js: context = Response
class FunctionsHttpError extends Error {
  context: Response;
  constructor(res: Response) { super('Edge Function returned a non-2xx status code'); this.context = res; }
}
const httpError = (body: unknown, status = 400) =>
  new FunctionsHttpError(new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' },
  }));

const { verifySlip, verifyTopupSlip, slipReasonText } = await import('../payments');

const slipInput = { workspaceId: 'ws', submissionId: 'sub', plan: 'growth', cycle: 'monthly' };

describe('เหตุผลตรวจสลิปต้องถึงผู้ใช้ ไม่ใช่ตกเป็นข้อความกลาง ๆ', () => {
  beforeEach(() => invoke.mockReset());

  it('verifySlip: รอธนาคาร (bank_delay) ต้องอ่านออกจาก Response', async () => {
    invoke.mockResolvedValue({ data: null, error: httpError({ ok: false, reason: 'bank_delay' }) });
    const r = await verifySlip(slipInput);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('bank_delay');
    expect(slipReasonText(r.reason)).toContain('1–8 นาที');
  });

  it('verifySlip: บัญชีผู้รับผิด — คำแนะนำต้องเฉพาะเจาะจง ไม่ใช่ "ลองใหม่"', async () => {
    invoke.mockResolvedValue({ data: null, error: httpError({ ok: false, reason: 'receiver_mismatch' }) });
    const r = await verifySlip(slipInput);
    expect(r.reason).toBe('receiver_mismatch');
    expect(slipReasonText(r.reason)).toContain('K BIZ');
  });

  it('verifySlip: ฟิลด์อื่นที่ server แนบมาต้องไม่หาย (code)', async () => {
    invoke.mockResolvedValue({ data: null, error: httpError({ ok: false, reason: 'duplicate_slip', code: 1012 }) });
    const r = await verifySlip(slipInput);
    expect(r.code).toBe(1012);
  });

  it('verifyTopupSlip: ต้องถอด Response เหมือนกัน (เคยลืมทางนี้)', async () => {
    invoke.mockResolvedValue({ data: null, error: httpError({ ok: false, reason: 'amount_too_low' }) });
    const r = await verifyTopupSlip({ workspaceId: 'ws', requestId: 'req' });
    expect(r.reason).toBe('amount_too_low');
  });

  it('body ไม่ใช่ JSON → ตกกลับเป็นข้อความของ error ไม่ใช่พังทั้งฟังก์ชัน', async () => {
    const res = new Response('<html>502</html>', { status: 502 });
    invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(res) });
    const r = await verifySlip(slipInput);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('non-2xx');
  });

  it('error ที่ไม่มี context เลย (เครือข่ายล่ม) ต้องไม่โยน', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    const r = await verifySlip(slipInput);
    expect(r.reason).toBe('Failed to fetch');
  });

  it('ทางสำเร็จยังทำงานปกติ', async () => {
    invoke.mockResolvedValue({ data: { ok: true, plan: 'growth' }, error: null });
    const r = await verifySlip(slipInput);
    expect(r.ok).toBe(true);
  });

  it('🔒 ห้าม cast context.body ตรง ๆ กลับมาอีก (รูปแบบที่ทำให้ reason หาย)', async () => {
    const src = (await import('node:fs')).readFileSync('src/lib/payments.ts', 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).toMatch(/await\s+\(ctx as Response\)/);
    // ต้องไม่มีการ cast body เป็นผลลัพธ์โดยไม่กัน ReadableStream
    const bad = /typeof raw === 'object'\)\s*(?:parsed = )?raw as VerifySlipResult/.test(code);
    expect(bad).toBe(false);
  });
});
