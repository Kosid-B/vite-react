import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/* ══════════════════════════════════════════════════════════════════════════
 * "ลูกค้าจ่ายเงินแล้ว แต่แพ็กไม่เปิด" — ความผิดพลาดที่แพงที่สุดของระบบรับเงิน
 *
 * สองช่องที่ Codex จับได้บน PR #516 (25 ธ.ค. 2569) และปิดในรอบนี้:
 *  ① verify-slip: mark `approved` ก่อน แล้วค่อยเขียน workspace_state
 *     ⇒ ถ้าเขียนล้ม ลูกค้าจ่ายแล้วไม่ได้แพ็ก และกดซ้ำได้ `already_verified` ตลอดกาล
 *       (Billing.tsx ปิดทางเปิดแพ็กฝั่ง client ไว้เมื่อ slipOkLive ⇒ ไม่มีทางกู้เลย)
 *  ② stripe-webhook: ยกเลิกแล้วเขียนไม่สำเร็จ แต่ตอบ Stripe 200
 *     ⇒ Stripe ไม่มี failed delivery ให้ retry · แพ็กยังเปิดอยู่ทั้งที่ยกเลิกไปแล้ว
 *
 * เทสต์นี้อ่าน **ไฟล์ edge function ตัวจริง** เพราะเป็นโค้ด Deno ที่ import ข้ามฝั่งไม่ได้
 * ⇒ ตรวจได้แค่ "โครงสร้างการตัดสินใจยังอยู่ไหม" ไม่ได้ตรวจว่ารันแล้วถูก (ยังต้องวัดของจริง)
 * ══════════════════════════════════════════════════════════════════════════ */

const read = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf-8');
const SLIP = read('supabase/functions/verify-slip/index.ts');
const WEBHOOK = read('supabase/functions/stripe-webhook/index.ts');

/** ตัดคอมเมนต์ออกก่อนสแกน — ไม่งั้นคำอธิบายของเราเองทำให้ด่านผ่านฟรี */
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');

describe('verify-slip: จ่ายแล้วต้องได้แพ็ก แม้การเขียนรอบแรกจะล้ม', () => {
  const body = code(SLIP);

  it('`already_verified` ต้องตัดสินจาก appliedPaymentIds ไม่ใช่จาก status อย่างเดียว', () => {
    const guard = body.slice(body.indexOf('already_verified') - 700, body.indexOf('already_verified') + 80);
    expect(guard, 'ด่านนี้ต้องเปิดแถว workspace_state มาดูก่อนว่าเปิดแพ็กไปแล้วจริงไหม')
      .toContain('appliedPaymentIds');
  });

  it('มีทางกลับมาเปิดแพ็กต่อ (resume) โดยไม่เรียก SlipOK ซ้ำ', () => {
    expect(body).toMatch(/let\s+resume\s*=\s*false/);
    expect(body, 'resume = true ต้องถูกตั้งเมื่อ approved แล้วแต่ยังไม่ได้เปิดแพ็ก').toMatch(/resume\s*=\s*true/);
    expect(body, 'ขั้นเรียก SlipOK ต้องอยู่ใต้ if (!resume) — ยิงซ้ำจะโดนกันสลิปซ้ำ 1012')
      .toMatch(/if\s*\(!resume\)/);
  });

  it('ขั้นเรียก SlipOK อยู่หลังด่าน resume จริง (ไม่ใช่เขียนคำว่า resume ไว้เฉย ๆ)', () => {
    expect(body.indexOf('if (!resume)')).toBeGreaterThan(body.indexOf('resume = true'));
    expect(body.indexOf('api.slipok.com')).toBeGreaterThan(body.indexOf('if (!resume)'));
  });

  /* 🔴 สองช่องที่ "ทางกลับมาเปิดแพ็ก" เปิดขึ้นมาเอง — Codex จับได้บน PR #517 (a9cea7e)
   *    ① รับ plan/cycle จาก body ขณะที่ข้ามการตรวจยอด ⇒ สลิป Starter ฿790 ที่ตรวจผ่านแล้ว
   *       กดซ้ำเป็น scale/yearly ได้ Scale เต็มปีฟรี (สมาชิก workspace คนไหนก็ทำได้)
   *    ② อ่าน appliedPaymentIds ไม่สำเร็จแล้วตีความว่า "ยังไม่เคยเปิดแพ็ก" ⇒ เปิดซ้ำ
   *       (เพิ่มใบแจ้งหนี้ + นับรอบบิลใหม่จากวันนี้ ทั้งที่จ่ายรอบเดียว)
   *    ⇒ บทเรียน: **ทางลัดที่ข้ามด่านตรวจ ต้องไม่รับพารามิเตอร์จากผู้เรียกเลยสักตัว** */

  it('ทาง resume ต้องใช้แพ็ก/รอบบิลจากแถวที่ตรวจผ่านแล้ว ห้ามรับจาก body', () => {
    expect(body, 'plan/cycle ต้องเขียนทับได้ ไม่งั้นเอาของเดิมจาก body มาใช้').toMatch(/let\s+plan\s*=/);
    const branch = body.slice(body.indexOf('resume = true'), body.indexOf('if (!sub.slip_path)'));
    expect(branch, 'ต้องเขียนทับ plan ด้วย sub.plan').toMatch(/plan\s*=\s*String\(sub\.plan/);
    expect(branch, 'ต้องเขียนทับ cycle ด้วย sub.cycle').toMatch(/cycle\s*=\s*sub\.cycle\s*===\s*"yearly"/);
    expect(branch, 'แพ็กในแถวต้องยังเป็นแพ็กที่มีจริง').toContain('invalid_plan');
  });

  it('expected (ราคาที่ต้องจ่าย) ต้องคำนวณหลังเขียนทับ plan/cycle แล้วเท่านั้น', () => {
    expect(body.indexOf('const expected =')).toBeGreaterThan(body.indexOf('plan = String(sub.plan'));
  });

  it('ทาง resume ต้องเทียบยอดที่บันทึกไว้กับราคาแพ็กอีกชั้น', () => {
    expect(body).toMatch(/if\s*\(resume\s*&&\s*!\(paidAmount\s*\+\s*0\.01\s*>=\s*expected\)\)/);
  });

  it('อ่าน appliedPaymentIds ไม่สำเร็จ ต้อง fail-closed ไม่ใช่เดาว่ายังไม่เคยเปิด', () => {
    const branch = body.slice(body.indexOf('let resume = false'), body.indexOf('if (!sub.slip_path)'));
    expect(branch, 'ต้องเช็ก error ของการอ่าน ไม่ใช่ destructure เอาแต่ data').toMatch(/doneRow\.error/);
    expect(branch).toContain('state_read_failed');
  });

  it('การเปิดแพ็ก (upsert workspace_state) ยังต้องเช็ก error และตอบ 500', () => {
    expect(body).toContain('activation_failed');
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
