import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ด่าน "แถบแท็บที่ล้นต้องกดถึงได้" — 11 ธ.ค. 2569
 *
 * 🔴 บั๊กที่วัดได้จริงในเบราว์เซอร์ (Chromium · หน้า ผู้ดูแลระบบ):
 *    แถบ `.pfa-tabs` มี **23 ปุ่ม กว้าง 2,165px** อยู่ในกล่อง **358px** (มือถือ 390)
 *    / 1,010px (เดสก์ท็อป 1320) แต่ `overflow-x: visible` + `nowrap`
 *    และ **ไม่มีบรรพบุรุษไหนเลื่อนแนวนอนได้** (`ancestorScroller: null`)
 *    และหน้าก็ไม่เลื่อนแนวนอน (`docScrollsX: false`)
 *    ⇒ **แท็บ 18 จาก 23 กดไม่ถึงเลยบนมือถือ · 11 จาก 23 บนเดสก์ท็อป**
 *    ⇒ พิสูจน์ด้วยการกดเมาส์จริง: ก่อนแก้ `page.click` ตัวสุดท้าย = **TimeoutError**
 *      หลังแก้ = `active` เปลี่ยนเป็น "เปิดใช้งานสมาชิก" (แท็บตัวที่ 23)
 *    ⇒ นี่ไม่ใช่เรื่องความสวย — เป็น **หน้าที่เปิดไม่ได้**
 *
 * 🔴 ทำไมไม่ใช้ `flex-wrap: wrap`: 23 ปุ่มจะกลายเป็น ~6 แถว ≈ 780px
 *    = กินจอแรกทั้งจอบนมือถือ (GOTCHA #4: ขอบจอแรกเป็นทรัพยากรที่แพงที่สุดของเว็บนี้)
 *    `overflow-x: auto` + `white-space: nowrap` ที่ปุ่ม ทำให้แถบ **เตี้ยลง 130 → 44px**
 *
 * ⚠️ ด่านนี้อ่าน CSS ไม่ได้วัดพิกเซล — การวัดจริงต้องใช้เบราว์เซอร์
 *    ที่ด่านนี้กันได้คือ **การถอดคุณสมบัติที่ทำให้เลื่อนได้ออกไปเงียบ ๆ**
 */

const ROOT = join(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const CSS = read('src/index.css');
const ADMIN = read('src/pages/Admin.tsx');

/** แถบแท็บที่มีปุ่มมากกว่านี้ ยาวเกินจอแน่นอน ⇒ ต้องเลื่อนได้ 🏷️ policy */
const MANY_TABS = 8;

const block = (sel: string) => CSS.match(new RegExp(`\\${sel}\\s*\\{[^}]*\\}`))?.[0] ?? '';

describe('แถบแท็บหน้าผู้ดูแลระบบ — ล้นได้ แต่ต้องกดถึง', () => {
  it('แถบมีปุ่มเยอะจริง (ถ้านับไม่ได้ = ด่านไม่ได้ตรวจอะไร)', () => {
    const n = (ADMIN.match(/className=\{`pfa-tab\$\{/g) ?? []).length;
    expect(n, 'นับปุ่มในแถบไม่ได้').toBeGreaterThanOrEqual(MANY_TABS);
  });

  it('🔴 แถบต้องเลื่อนแนวนอนได้ — ไม่งั้นแท็บที่ล้นกดไม่ถึงเลย', () => {
    const b = block('.pfa-tabs');
    expect(b).not.toBe('');
    expect(b, 'ขาด overflow-x ที่เลื่อนได้').toMatch(/overflow-x:\s*(auto|scroll)/);
    expect(b, 'ห้ามกลับไปเป็น visible/hidden').not.toMatch(/overflow-x:\s*(visible|hidden)/);
  });

  it('ไม่ให้เกิดแถบเลื่อนแนวตั้งซ้อนในแถบแท็บ', () => {
    expect(block('.pfa-tabs')).toMatch(/overflow-y:\s*hidden/);
  });

  it('🔴 ห้ามแก้ด้วย flex-wrap — 23 ปุ่มจะกิน ~780px = จอแรกทั้งจอบนมือถือ', () => {
    expect(block('.pfa-tabs')).not.toMatch(/flex-wrap:\s*wrap/);
  });

  it('ปุ่มไม่ตกบรรทัดในตัวเอง (แถบเตี้ยลง 130 → 44px) และไม่ถูกบีบ', () => {
    const b = block('.pfa-tab');
    expect(b).toMatch(/white-space:\s*nowrap/);
    expect(b, 'ปุ่มต้องไม่ถูกย่อจนอ่านไม่ออกเมื่อแถบเลื่อนได้').toMatch(/flex:\s*0 0 auto/);
  });

  it('มีสัญญาณว่า "ยังมีต่อ" ให้ผู้ใช้รู้ว่าเลื่อนได้', () => {
    const b = block('.pfa-tabs');
    expect(b, 'ต้องมี affordance อย่างน้อยหนึ่งอย่าง (เงาขอบ หรือ scrollbar ที่มองเห็น)')
      .toMatch(/linear-gradient|scrollbar-width:\s*thin/);
  });

  it('บันทึกตัวเลขที่วัดได้ไว้ในรีโป พร้อมวิธีนับ', () => {
    const self = read('src/lib/__tests__/tabStripReach.test.ts');
    expect(self).toMatch(/18 จาก 23/);
    expect(self).toMatch(/130 → 44px/);
  });
});
