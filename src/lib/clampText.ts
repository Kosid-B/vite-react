/**
 * ย่อข้อความยาวไว้ใต้การแตะ — "ซ่อน ไม่ใช่ตัด"
 *
 * 🔴 เหตุที่ไฟล์นี้ไม่มีเกณฑ์ "ยาวเกิน N อักขระ" แม้แต่ตัวเดียว
 *    วัดจริงบนหน้า `บริษัท AI` (11 ธ.ค. 2569 · Chromium · การ์ด 61 ใบ) พบว่า
 *    จำนวนอักขระ **ตัดสินไม่ได้** ว่าข้อความจะล้น 2 บรรทัดหรือไม่:
 *      · มือถือ 390px → ช่อง desc กว้าง 330px → ใบที่สั้นสุดที่ล้น = 139 อักขระ
 *      · เดสก์ท็อป 1320px → ช่อง desc กว้าง 219px → ใบที่สั้นสุดที่ล้น =  76 อักขระ
 *      · และ **ช่วง 76–97 ทับซ้อนกัน** — 97 อักขระไม่ล้น ทั้งที่ 76 ล้น
 *        (ความยาวคำกับตำแหน่งเว้นวรรคต่างกัน ⇒ จำนวนบรรทัดต่างกันที่ความยาวเท่ากัน)
 *    ⇒ เกณฑ์ตามจำนวนอักขระจะให้ทั้ง "ปุ่มที่กดแล้วไม่มีอะไรกาง" และ "ใบที่ล้นแต่ไม่มีปุ่ม"
 *    ⇒ ให้ **เบราว์เซอร์ตอบ** ด้วย scrollHeight/clientHeight เท่านั้น (เหมือน CookieConsent
 *      ที่วัดความสูงจริงของแถบ แทนการเดาค่า padding — GOTCHA #4)
 */

/** จำนวนบรรทัดที่ย่อเหลือ (ต้องตรงกับ `--clamp-lines` ใน index.css) */
export const CLAMP_LINES = 2;

/** เผื่อความคลาดของ sub-pixel line-height — ไม่งั้นบางใบล้น 0.4px แล้วขึ้นปุ่มฟรี */
export const OVERFLOW_TOLERANCE_PX = 1;

/** ตัวเลขที่วัดได้จริง เก็บไว้ในรีโปพร้อมวิธีนับ (ล็อกด้วยเทสต์ · ห้ามแก้โดยไม่วัดใหม่) */
export const CLAMP_MEASURED = {
  measuredAt: '2026-12-11',
  page: 'บริษัท AI',
  cards: 61,
  mobile: { viewport: 390, descWidth: 330, minCharsThatOverflow: 139 },
  desktop: { viewport: 1320, descWidth: 219, minCharsThatOverflow: 76 },
  /** ยาวสุดที่ยัง "ไม่ล้น" — ทับซ้อนกับ minCharsThatOverflow ของเดสก์ท็อป */
  maxCharsThatFit: 97,
} as const;

/** ช่วงที่จำนวนอักขระตัดสินไม่ได้ (ไม่ว่าง = ห้ามใช้เกณฑ์อักขระ) */
export function undecidableCharRange(): readonly [number, number] | null {
  const lo = CLAMP_MEASURED.desktop.minCharsThatOverflow;
  const hi = CLAMP_MEASURED.maxCharsThatFit;
  return hi >= lo ? [lo, hi] : null;
}

/** เบราว์เซอร์ตอบ: ข้อความนี้ล้นกรอบที่ย่อไว้หรือยัง */
export function isOverflowing(m: { scrollHeight: number; clientHeight: number }): boolean {
  if (!Number.isFinite(m.scrollHeight) || !Number.isFinite(m.clientHeight)) return false;
  if (m.clientHeight <= 0) return false; // ยังไม่ถูกวาด (jsdom/ซ่อนอยู่) = ยังตอบไม่ได้ ⇒ ไม่ขึ้นปุ่ม
  return m.scrollHeight > m.clientHeight + OVERFLOW_TOLERANCE_PX;
}

/** ป้ายบนปุ่ม — คำพูดเดียวทั้งแอป */
export function clampToggleLabel(expanded: boolean): string {
  return expanded ? 'ย่อ' : 'อ่านต่อ';
}
