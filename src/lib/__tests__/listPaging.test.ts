import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIRST_PAGE, PAGE_STEP, visibleSlice, hiddenCount, moreLabel, nextShown } from '../listPaging';

/**
 * ด่านของ "ซ่อนรายการส่วนเกินไว้ใต้ปุ่ม" — ขั้น ② ของงาน UX (11 ธ.ค. 2569)
 *
 * วัดจริงก่อนทำ (Chromium · หน้า `บริษัท AI`):
 *   การ์ด 61 ใบกางพร้อมกัน ⇒ `.skm-grid` สูง 16,019px จากทั้งหน้า 32,145px
 *   บนมือถือ 390×664 = **49.4 จอ** ⇒ การ์ดใบท้ายอยู่ที่ ~20,000px ≈ จอที่ 30
 * วัดหลังทำ: มือถือ **31.4 จอ** · เดสก์ท็อป 17.1 → **12.8 จอ**
 *   และกด "ดูเพิ่ม" จนหมดได้ความสูง **32,787px = เท่ากับก่อนทำ paging เป๊ะ**
 *   ⇒ พิสูจน์ด้วยตัวเลขว่า **ซ่อน ไม่ใช่ตัด**
 */

const ROOT = join(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const AICOMPANY = read('src/pages/AICompany.tsx');
const CSS = read('src/index.css');

describe('listPaging — ตัวเลขและขอบ', () => {
  const items = Array.from({ length: 61 }, (_, i) => i);

  it('ตั้งต้นแสดงเท่า FIRST_PAGE และไม่กลายพันธุ์ของเดิม', () => {
    const out = visibleSlice(items, FIRST_PAGE);
    expect(out).toHaveLength(FIRST_PAGE);
    expect(items).toHaveLength(61);
    expect(out).not.toBe(items);
  });

  it('ขอบ: shown เกินจำนวนจริง / 0 / ติดลบ', () => {
    expect(visibleSlice(items, 999)).toHaveLength(61);
    expect(visibleSlice(items, 0)).toHaveLength(0);
    expect(visibleSlice(items, -5)).toHaveLength(0);
    expect(visibleSlice([], FIRST_PAGE)).toHaveLength(0);
  });

  it('นับของที่ซ่อนอยู่', () => {
    expect(hiddenCount(61, 12)).toBe(49);
    expect(hiddenCount(61, 61)).toBe(0);
    expect(hiddenCount(61, 999)).toBe(0);
    expect(hiddenCount(5, -1)).toBe(5);
  });

  it('ป้ายปุ่มบอก "อีกกี่ชิ้น จากทั้งหมดเท่าไร" — ผู้ใช้ต้องรู้ว่ายังมีอะไรอยู่', () => {
    expect(moreLabel(61, 12)).toBe('ดูเพิ่ม 12 รายการ (เหลืออีก 49 จาก 61)');
    // ชุดสุดท้ายเหลือน้อยกว่า PAGE_STEP ⇒ ต้องบอกจำนวนจริง ไม่ใช่บอกเต็มชุด
    expect(moreLabel(16, 12)).toBe('ดูเพิ่ม 4 รายการ (เหลืออีก 4 จาก 16)');
  });

  it('หมดแล้วต้องคืน null ⇒ ไม่มีปุ่มค้าง', () => {
    expect(moreLabel(61, 61)).toBeNull();
    expect(moreLabel(0, 0)).toBeNull();
    expect(moreLabel(12, 99)).toBeNull();
  });

  it('กดเพิ่มทีละชุด และไม่เกินจำนวนจริง', () => {
    expect(nextShown(61, 12)).toBe(12 + PAGE_STEP);
    expect(nextShown(16, 12)).toBe(16);
    expect(nextShown(61, 61)).toBe(61);
  });

  it('FIRST_PAGE ถูกล็อกไว้ (เป็น policy ที่ตั้งจากความสูงที่วัดได้ ไม่ใช่ค่าที่พิสูจน์จากผู้ใช้)', () => {
    expect(FIRST_PAGE).toBe(12);
    expect(PAGE_STEP).toBe(12);
    expect(/🏷️\s*`policy`/.test(read('src/lib/listPaging.ts'))).toBe(true);
  });
});

describe('AICompany.tsx — ต่อสายจริง ไม่ใช่เขียนไฟล์ทิ้งไว้', () => {
  it('กริดเรนเดอร์แค่ส่วนที่กางอยู่ ไม่ใช่ filtered ทั้งก้อน', () => {
    expect(AICOMPANY).toMatch(/visibleSlice\(filtered,\s*mktShown\)\.map/);
    expect(AICOMPANY).not.toMatch(/\{filtered\.map\(sk\s*=>/);
  });

  it('🔴 เปลี่ยนตัวกรองต้องกลับไปตั้งต้น — ไม่งั้นกรองแล้วหน้ายังยาวเท่าเดิม', () => {
    const cat = AICOMPANY.match(/setMktCategory\([^)]*\);\s*setMktShown\(FIRST_PAGE\)/);
    const tier = AICOMPANY.match(/setMktTier\(t\);\s*setMktShown\(FIRST_PAGE\)/);
    expect(cat, 'ปุ่มหมวดต้อง reset').not.toBeNull();
    expect(tier, 'ปุ่มระดับต้อง reset').not.toBeNull();
  });

  it('ปุ่มดูเพิ่มมาจาก moreLabel — null แล้วต้องไม่มีปุ่ม', () => {
    expect(AICOMPANY).toMatch(/moreLabel\(filtered\.length,\s*mktShown\)/);
    expect(AICOMPANY).toMatch(/if\s*\(!label\)\s*return null/);
    expect(AICOMPANY).toMatch(/nextShown\(filtered\.length,\s*mktShown\)/);
  });

  it('คำอธิบายการ์ดผ่าน ClampText ทั้งสองที่ ไม่ใช่ div เปล่า', () => {
    expect(AICOMPANY).toMatch(/<ClampText text=\{sk\.desc\} className="skm-card-desc"/);
    expect(AICOMPANY).toMatch(/<ClampText text=\{cs\.desc\} className="skm-custom-card-desc"/);
    expect(AICOMPANY).not.toMatch(/<div className="skm-card-desc">/);
    expect(AICOMPANY).not.toMatch(/<div className="skm-custom-card-desc">/);
  });

  it('ปุ่มดูเพิ่มมี CSS จริง และกดง่ายบนมือถือ (เต็มความกว้าง)', () => {
    const more = CSS.match(/\.skm-more\s*\{[^}]*\}/)?.[0] ?? '';
    expect(more).not.toBe('');
    expect(more).toMatch(/width:\s*100%/);
    expect(more).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
