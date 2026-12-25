import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/* ══════════════════════════════════════════════════════════════════════════
 * "ลูกค้าจ่ายเงินแล้ว แต่แพ็กไม่เปิด" กับ "ได้แพ็กฟรีโดยไม่จ่าย" — สองด้านของเหรียญเดียว
 *
 * ประวัติของรอบนี้ (25 ธ.ค. 2569 · Codex ไล่จับสามรอบบน PR #516/#517):
 *  ① verify-slip mark `approved` ก่อนเขียน workspace_state ⇒ เขียนล้ม = จ่ายแล้วไม่ได้แพ็ก
 *     และกดซ้ำได้ `already_verified` ตลอดกาล
 *  ② ผมเปิดทาง "resume" ให้กดซ้ำได้ โดยดูว่า id อยู่ใน `appliedPaymentIds` ไหม
 *     🔴 **แต่ `workspace_state` สมาชิก workspace แก้เองได้** (policy `wst_all` = `for all`
 *        ใน 0005 + rpc `ws_save_state` ใน 0040 รับ data ทั้งก้อน)
 *     ⇒ ลบ id ออกเองแล้วกดซ้ำ = ได้รอบบิลใหม่ฟรี · และ resume ยังรับ plan จาก body
 *       ⇒ สลิป Starter ฿790 กดซ้ำเป็น scale/yearly ได้ Scale เต็มปี
 *  ⇒ **ถอนทาง resume ทิ้งทั้งหมด** — แลกบั๊กที่เกิดยาก กับช่องโหว่ที่ทำได้ง่าย = ขาดทุน
 *    ปิดด้านที่เสียไปด้วย **อีเมลแจ้งแอดมินทันทีเมื่อเปิดแพ็กไม่สำเร็จ** (คนแก้มือได้)
 *
 * เทสต์นี้อ่าน **ไฟล์ edge function ตัวจริง** เพราะเป็นโค้ด Deno ที่ import ข้ามฝั่งไม่ได้
 * ⇒ ตรวจได้แค่ "โครงสร้างการตัดสินใจยังอยู่ไหม" ไม่ได้ตรวจว่ารันแล้วถูก (ยังต้องวัดของจริง)
 * ══════════════════════════════════════════════════════════════════════════ */

const read = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf-8');
const SLIP = read('supabase/functions/verify-slip/index.ts');
const WEBHOOK = read('supabase/functions/stripe-webhook/index.ts');
const RLS_0005 = read('supabase/migrations/0005_admin.sql');

/** ตัดคอมเมนต์ออกก่อนสแกน — ไม่งั้นคำอธิบายของเราเองทำให้ด่านผ่านฟรี */
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');

describe('verify-slip: ห้ามให้สิ่งที่ลูกค้าแก้เองได้ เป็นคนตัดสินว่าจ่ายเงินแล้วหรือยัง', () => {
  const body = code(SLIP);

  it('workspace_state สมาชิกแก้เองได้จริง (เหตุผลที่ห้ามใช้มันเป็นหลักฐานการจ่าย)', () => {
    // ด่านนี้ไม่ได้ตรวจโค้ดเรา แต่ตรึง "ข้อเท็จจริงที่การตัดสินใจนี้ยืนอยู่บน"
    // ถ้าวันหนึ่ง policy เปลี่ยนเป็นอ่านอย่างเดียว ด่านนี้จะแดง = ให้กลับมาทบทวนว่า resume ทำได้แล้วไหม
    expect(RLS_0005).toMatch(/create policy wst_all on public\.workspace_state for all/);
    expect(RLS_0005).toMatch(/with check \(public\.is_member\(workspace_id\)/);
  });

  it('ไม่มีทางใดเปิดแพ็กโดยอาศัย appliedPaymentIds เป็นตัวตัดสิน', () => {
    const decides = body.split('\n').filter(l => l.includes('appliedPaymentIds') && /if\s*\(/.test(l));
    expect(decides, `พบการตัดสินใจจาก appliedPaymentIds: ${decides.join(' | ')}`).toHaveLength(0);
  });

  it('สลิปที่ตรวจผ่านแล้ว กดซ้ำต้องถูกปฏิเสธเสมอ (409) ไม่มีเงื่อนไขยกเว้น', () => {
    expect(body).toMatch(
      /if \(sub\.status === "approved" && sub\.trans_ref\) return json\(\{ ok: false, reason: "already_verified" \}, 409\);/,
    );
  });

  it('plan/cycle ต้องมาจาก body ทางเดียว และถูกตรวจราคาเสมอ (ไม่มีทางลัดที่ข้ามการตรวจยอด)', () => {
    expect(body).toMatch(/const plan = String\(body\.plan/);
    expect(body, 'ห้ามมีการเขียนทับ plan ระหว่างทาง').not.toMatch(/\n\s*plan = /);
    expect(body.indexOf('amount_too_low')).toBeGreaterThan(-1);
  });

  it('เปิดแพ็กไม่สำเร็จ ต้องตอบ 500 และแจ้งแอดมิน (ห้ามล้มเงียบ)', () => {
    const start = body.indexOf('if (save.error)');
    expect(start, 'ไม่พบสาขาเขียนฐานล้ม').toBeGreaterThan(-1);
    expect(body.indexOf('activation_failed', start), 'สาขานี้ต้องคืน reason activation_failed').toBeGreaterThan(-1);
    const branch = body.slice(start, body.indexOf('appliedPaymentIds', start) + 1 || undefined);
    expect(branch, 'ต้องส่งอีเมลหาแอดมินในสาขานี้').toContain('sendMail(');
    // ตอบ 500 แล้ว runtime ปิดได้ทันที ⇒ fire-and-forget = อีเมลหาย = ไม่มีใครรู้ว่าต้องเปิดแพ็กให้
    expect(branch, 'ต้อง await อีเมลฉบับนี้ ห้าม fire-and-forget').toContain('await sendMail(');
    expect(branch).toContain('ADMIN_EMAIL');
    expect(branch, 'ต้อง log ไว้ใน edge logs ด้วย').toContain('console.error');
    expect(branch).toMatch(/activation_failed[\s\S]*500/);
  });
});

describe('stripe-webhook: ยกเลิกแล้วเขียนไม่สำเร็จ ห้ามตอบ 200', () => {
  const body = code(WEBHOOK);

  it('มีการเช็กผล upsert ของการดาวน์เกรด แล้วตอบสถานะที่ Stripe จะ retry', () => {
    const i = body.indexOf('customer.subscription.deleted');
    expect(i, 'ไม่พบสาขายกเลิก subscription').toBeGreaterThan(-1);
    const branch = body.slice(i);
    expect(branch, 'ต้องเก็บผล upsert ไว้ตรวจ ไม่ใช่ await ทิ้ง').toMatch(/const\s+saved\s*=\s*await\s+admin/);
    expect(branch).toContain('downgrade_failed');
    expect(branch, 'ต้องตอบ 500 ให้ Stripe ส่งซ้ำ').toMatch(/status:\s*500/);
  });

  it('การตอบ 500 ต้องอยู่ก่อนการส่งอีเมลแจ้งยกเลิก (ห้ามบอกลูกค้าว่ายกเลิกแล้วทั้งที่ยังไม่ได้เขียน)', () => {
    const branch = body.slice(body.indexOf('customer.subscription.deleted'));
    expect(branch.indexOf('status: 500')).toBeLessThan(branch.indexOf('ถูกยกเลิกแล้ว'));
  });
});

// 🔴 บทเรียน 25 ธ.ค. 2569 (Codex P1 บน `5844beb` — โค้ดที่ขึ้น production ไปแล้ว):
//    `upsert` ส่ง `data` ทั้งก้อน = **แทนที่ ไม่ใช่ merge** ⇒ ถ้าอ่านของเดิมไม่สำเร็จแล้วปล่อย error ทิ้ง
//    ของที่เขียนทับลงไปคือ state ที่สร้างจาก `{}` ⇒ **ข้อมูลธุรกิจของลูกค้าหายทั้งก้อน**
//    ⇒ ทุกที่ที่อ่าน `workspace_state` เพื่อเอาไปเขียนทับ **ต้องเช็ก error ของการอ่านก่อนเสมอ**
describe('อ่าน workspace_state ไม่สำเร็จ = ห้ามเขียนทับ', () => {
  it('verify-slip เช็ก error ของการอ่าน แล้วหยุดก่อนถึง upsert', () => {
    const body = code(SLIP);
    const read = body.match(/const\s*\{[^}]*\}\s*=\s*await admin\.from\("workspace_state"\)[\s\S]{0,120}?maybeSingle\(\);/);
    expect(read, 'ไม่พบการอ่าน workspace_state ใน verify-slip').toBeTruthy();
    expect(read![0], 'ต้องรับ error ของการอ่านมาตรวจ ไม่ใช่รับแต่ data').toMatch(/error:\s*wsErr/);
    const after = body.slice(body.indexOf(read![0]) + read![0].length);
    const guard = after.indexOf('if (wsErr)');
    const write = after.indexOf('.upsert(');
    expect(guard, 'ต้องมีด่านตรวจ wsErr').toBeGreaterThan(-1);
    expect(guard, 'ด่านต้องอยู่ก่อน upsert').toBeLessThan(write);
    const branch = after.slice(guard, write);
    expect(branch, 'เงินเข้าแล้วแต่เปิดแพ็กไม่ได้ ⇒ ต้องแจ้งแอดมินแบบ await').toContain('await sendMail(');
    expect(branch).toMatch(/activation_failed[\s\S]*500/);
  });

  it('stripe-webhook สาขายกเลิก เช็ก error ของการอ่าน แล้วตอบ 500', () => {
    const body = code(WEBHOOK);
    const branch = body.slice(body.indexOf('customer.subscription.deleted'));
    const read = branch.match(/const\s*\{[^}]*\}\s*=\s*await admin\.from\("workspace_state"\)[\s\S]{0,160}?maybeSingle\(\);/);
    expect(read, 'ไม่พบการอ่าน workspace_state ในสาขายกเลิก').toBeTruthy();
    expect(read![0], 'ต้องรับ error ของการอ่านมาตรวจ').toMatch(/error:\s*readErr/);
    const after = branch.slice(branch.indexOf(read![0]) + read![0].length);
    expect(after.indexOf('if (readErr)'), 'ต้องมีด่านตรวจ readErr').toBeGreaterThan(-1);
    expect(after.indexOf('if (readErr)')).toBeLessThan(after.indexOf('.upsert('));
  });
});

// 🔴 การจ่ายครั้งแรกของ subscription ยิง **สอง event** (checkout.session.completed + invoice.paid)
//    สองสาขาใช้ idempotency key คนละตัว ⇒ `applyPaidInvoice` นับเป็นสองการจ่าย
//    ⇒ ใบเสร็จซ้ำ · ยอดรวมเป็นสองเท่า · ต่ออายุเกินหนึ่งงวด · GA4 purchase สองรายการ
describe('การจ่าย subscription ต้องถูกนับที่เดียว', () => {
  const body = code(WEBHOOK);

  it('สาขา checkout.session.completed ปล่อย subscription mode ให้ invoice.paid', () => {
    const i = body.indexOf('checkout.session.completed');
    expect(i).toBeGreaterThan(-1);
    const branch = body.slice(i, body.indexOf('if (event.type === "invoice.paid")'));
    const guard = branch.search(/if\s*\(s\.mode\s*===\s*"subscription"\)/);
    expect(guard, 'ต้องมีด่านแยก subscription mode ออก').toBeGreaterThan(-1);
    expect(guard, 'ด่านต้องอยู่ก่อนการบันทึกการจ่าย').toBeLessThan(branch.indexOf('applyPaidInvoice'));
    expect(branch.slice(guard, branch.indexOf('applyPaidInvoice'))).toContain('deferred_to');
  });

  it('สองสาขายังใช้คนละ idempotency key (เหตุผลที่ต้องมีด่าน — ห้ามลบเทสต์นี้ทิ้งเฉย ๆ)', () => {
    const checkout = body.slice(body.indexOf('checkout.session.completed'), body.indexOf('if (event.type === "invoice.paid")'));
    const invoice = body.slice(body.indexOf('if (event.type === "invoice.paid")'));
    expect(checkout).toMatch(/xenditId:\s*s\.id/);
    expect(invoice).toMatch(/xenditId:\s*inv\.id/);
  });
});
