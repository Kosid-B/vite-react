import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PLAN_PRICE_NUM, annualPrice, ANNUAL_MONTHS_CHARGED } from '../access';

/* ══════════════════════════════════════════════════════════════════════════
 * ราคาที่ "เรียกเก็บจริง" อยู่ในไฟล์ที่ไม่มีใครตรวจ — edge function ฝั่ง Deno
 *
 * 🔴 ของจริงที่เกิดแล้ว (25 ธ.ค. 2569): `ANNUAL_MONTHS_CHARGED` ถูกแก้ 10 → 11
 *    เมื่อ 11 ก.ย. 2569 แต่ `stripe-create-checkout` ยังค้างที่ 10 เดือน
 *    ⇒ หน้า Billing แสดง ฿8,690 · Stripe เรียกเก็บ ฿7,900 = **เก็บขาด 790 บาท/ปี/ราย**
 *      และกำไรหลุดเกณฑ์ `MIN_MARGIN_PCT` ของระบบเราเอง (ledger #76 รอบสอง)
 *    รากของมัน: ราคาอยู่คนละฝั่งของกำแพงภาษา (TS ของแอป vs Deno ของ edge function)
 *    ⇒ เทสต์ **อ่านไฟล์ฟังก์ชันตัวจริง** เพราะ import ข้ามฝั่งไม่ได้
 * ══════════════════════════════════════════════════════════════════════════ */

const read = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf-8');
const CHECKOUT = 'supabase/functions/stripe-create-checkout/index.ts';
const WEBHOOK = 'supabase/functions/stripe-webhook/index.ts';
// 🔴 ช่องที่ด่านรอบแรกมองไม่เห็น (Codex จับได้ 25 ธ.ค. 2569): ทางจ่ายเงินมี **สามทาง** ไม่ใช่สอง
//    โอนเข้าบัญชี K BIZ แล้วอัปสลิป → `verify-slip` เป็นคนตัดสินว่ายอดพอไหม
//    ⇒ ค้างที่ 10 เดือน = อัปสลิป ฿14,900 ได้ Growth เต็มปี ทั้งที่หน้าเว็บเก็บ ฿16,390
const SLIP = 'supabase/functions/verify-slip/index.ts';

/** ดึงตาราง `{ starter: n, growth: n, scale: n }` ของ const ชื่อหนึ่งออกมาเป็นตัวเลข */
function planMap(src: string, name: string): Record<string, number> {
  const m = src.match(new RegExp(`const ${name}[^=]*=\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`ไม่พบ ${name}`);
  const out: Record<string, number> = {};
  for (const pair of m[1].matchAll(/(starter|growth|scale)\s*:\s*(\d+)/g)) out[pair[1]] = Number(pair[2]);
  return out;
}

const PLANS = ['starter', 'growth', 'scale'] as const;

describe('ราคาฝั่ง server (edge function) ต้องตรงกับราคาที่แอปแสดง', () => {
  it('stripe-create-checkout: รายเดือนตรงกับ PLAN_PRICE_NUM ทุกแพ็ก', () => {
    const monthly = planMap(read(CHECKOUT), 'PRICE_MONTHLY');
    for (const p of PLANS) expect(monthly[p], p).toBe(PLAN_PRICE_NUM[p]);
  });

  it('stripe-create-checkout: รายปีตรงกับ annualPrice() ทุกแพ็ก (ไม่ใช่ค่าที่ค้างไว้)', () => {
    const yearly = planMap(read(CHECKOUT), 'PRICE_YEARLY');
    for (const p of PLANS) expect(yearly[p], p).toBe(annualPrice(p));
  });

  it('ค่าที่ล็อกไว้คือ 11 เดือน — ถ้าเปลี่ยนต้องแก้ทั้งสองฝั่งพร้อมกัน', () => {
    expect(ANNUAL_MONTHS_CHARGED).toBe(11);
    expect(annualPrice('growth')).toBe(16390);
  });

  it('verify-slip: รายเดือนตรงกับ PLAN_PRICE_NUM ทุกแพ็ก', () => {
    const monthly = planMap(read(SLIP), 'PRICE_MONTHLY');
    for (const p of PLANS) expect(monthly[p], p).toBe(PLAN_PRICE_NUM[p]);
  });

  it('verify-slip: รายปีตรงกับ annualPrice() — ไม่ใช่ยอด 10 เดือนที่ค้างไว้', () => {
    const yearly = planMap(read(SLIP), 'PRICE_YEARLY');
    for (const p of PLANS) expect(yearly[p], p).toBe(annualPrice(p));
  });

  it('ทุกทางรับเงินต้องใช้ยอดรายปีชุดเดียวกัน (checkout · slip)', () => {
    const a = planMap(read(CHECKOUT), 'PRICE_YEARLY');
    const b = planMap(read(SLIP), 'PRICE_YEARLY');
    for (const p of PLANS) expect(b[p], `${p}: checkout ${a[p]} · slip ${b[p]}`).toBe(a[p]);
  });

  it('stripe-webhook: ตารางเดาแพ็กจากยอด ต้องมียอดรายปีปัจจุบันครบทุกแพ็ก', () => {
    const src = read(WEBHOOK);
    const table = src.match(/const PRICE_TO_PLAN[^=]*=\s*\{([\s\S]*?)\n\};/);
    expect(table, 'ไม่พบ PRICE_TO_PLAN').toBeTruthy();
    const body = table![1];
    for (const p of PLANS) {
      const amount = annualPrice(p);
      expect(body, `ยอดรายปีของ ${p} (${amount}) หายไปจาก PRICE_TO_PLAN`)
        .toMatch(new RegExp(`\\b${amount}\\s*:\\s*\\{\\s*plan:\\s*"${p}"`));
      expect(body, `ยอดรายเดือนของ ${p} หายไปจาก PRICE_TO_PLAN`)
        .toMatch(new RegExp(`\\b${PLAN_PRICE_NUM[p]}\\s*:\\s*\\{\\s*plan:\\s*"${p}"`));
    }
  });

  it('stripe-webhook: ยอดเดิม 10 เดือนต้องยังอยู่ (ของที่ขายไปแล้วยังเก็บยอดเดิม)', () => {
    const body = read(WEBHOOK);
    for (const p of PLANS) {
      const legacy = PLAN_PRICE_NUM[p] * 10;
      expect(body, `ถอดยอดเดิม ${legacy} ออก = ลูกค้าเก่าจ่ายแล้วแพ็กไม่เปิด`).toContain(`${legacy}: { plan: "${p}"`);
    }
  });

  it('ยอดในตารางห้ามชนกัน (เดาแพ็กผิด = เปิดแพ็กผิดให้ลูกค้า)', () => {
    const amounts = [
      ...PLANS.map(p => PLAN_PRICE_NUM[p]),
      ...PLANS.map(p => annualPrice(p)),
      ...PLANS.map(p => PLAN_PRICE_NUM[p] * 10),
    ];
    expect(new Set(amounts).size).toBe(amounts.length);
  });
});
