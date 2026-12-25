import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PAYMENT } from '../../config';

/**
 * ด่าน: ห้ามมี Stripe Payment Link แบบ "ราคาตายตัว" ขณะที่ stripeLive = true
 *
 * เหตุผลไม่ใช่รสนิยม — เกิดจริงบน production (เปิดหน้าลิงก์ดูเอง 25 ธ.ค. 2569):
 *   · ลิงก์บัตร  = subscription **USD $45.60/เดือน** (สกุลดอลลาร์ ไม่ใช่บาท)
 *   · ลิงก์ที่ป้ายว่า PromptPay = **THB 1,490/เดือน** และหน้าจ่ายเงินมีแต่ "บัตร"
 *     (Stripe ไม่ให้ใช้ PromptPay กับ subscription) ⇒ ปุ่ม "📱 PromptPay QR — ครั้งเดียว" โกหกสองชั้น
 *   · ทั้งคู่ตรึงที่แพ็ก growth ⇒ คนซื้อ starter ฿790 / scale ฿5,900 ถูกเก็บ ฿1,490
 *   · stripe-webhook แมป "ยอดเป็นบาท" ⇒ ยอดสกุลดอลลาร์ตก unmapped_amount ⇒ จ่ายแล้วแพ็กไม่เปิด
 *
 * 1 ลิงก์ = 1 ราคา แต่หน้าชำระเงินให้เลือก 3 แพ็ก × 2 รอบ = 6 ยอด ⇒ ยอดตรงทุกกรณีไม่ได้โดยโครงสร้าง
 * ของที่ถูกคือ dynamic checkout (`stripe-create-checkout`) ที่คิดราคาจาก `access.ts` ตามที่ผู้ใช้เลือกจริง
 */
describe('Stripe payment links — ห้ามราคาตายตัวคู่กับหน้าเลือกแพ็ก', () => {
  it('stripeLive = true ⇒ ห้ามตั้ง stripePaymentLinkCard', () => {
    if (!PAYMENT.stripeLive) return;
    expect(PAYMENT.stripePaymentLinkCard).toBe('');
  });

  it('stripeLive = true ⇒ ห้ามตั้ง stripePaymentLinkPromptPay', () => {
    if (!PAYMENT.stripeLive) return;
    expect(PAYMENT.stripePaymentLinkPromptPay).toBe('');
  });

  it('ไม่มี URL buy.stripe.com หลงเหลือใน config.ts (ค่าจริง ไม่ใช่คอมเมนต์)', () => {
    const src = readFileSync(resolve(__dirname, '../../config.ts'), 'utf8');
    const code = src
      .split('\n')
      .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
      .join('\n');
    expect(code).not.toMatch(/buy\.stripe\.com/);
  });

  it('เหตุผลต้องอยู่ในไฟล์จริง — รอบหน้าจะได้ไม่เผลอใส่กลับ', () => {
    const src = readFileSync(resolve(__dirname, '../../config.ts'), 'utf8');
    expect(src).toMatch(/ห้ามตั้งค่าสองตัวนี้ขณะที่ stripeLive = true/);
    expect(src).toMatch(/unmapped_amount/);
  });

  it('ปุ่ม PromptPay ในหน้า Billing ต้องผูกกับลิงก์ ⇒ ไม่มีลิงก์ = ไม่มีปุ่มที่พาไปผิด', () => {
    const billing = readFileSync(resolve(__dirname, '../../pages/Billing.tsx'), 'utf8');
    expect(billing).toMatch(/\{PAYMENT\.stripePaymentLinkPromptPay && \(/);
  });
});
