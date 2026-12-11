/**
 * แสดงรายการยาวเป็นชุด ๆ แล้วให้กดดูเพิ่ม — "ซ่อน ไม่ใช่ตัด"
 *
 * 🔴 เหตุที่ต้องมี (วัดจริง 11 ธ.ค. 2569 · Chromium · หน้า `บริษัท AI`):
 *    Skill Marketplace เรนเดอร์การ์ด **61 ใบพร้อมกัน** ⇒ `.skm-grid` สูง **16,019px**
 *    จากความสูงทั้งหน้า **32,145px** = **ครึ่งหน้า** · บนมือถือ 390×664 = **49.4 จอ**
 *    ⇒ การ์ดใบท้าย ๆ อยู่ที่ ~20,000px ≈ จอที่ 30
 *    (ข้อมูลโปรเจกต์: หน้าที่ยาวแบบนี้ ท่อนท้ายมีคนเห็น 0 คน — GOTCHA #5)
 *
 * 🔴 **ไม่ใช่การตัดเนื้อหา** — ของอยู่ครบทุกใบ เปลี่ยนแค่ "กดถึงจะกาง"
 *    (กฎเดียวกับ `nextProblemsFor()`: จัดลำดับ/ซ่อนได้ ตัดทิ้งไม่ได้)
 */

/** จำนวนที่แสดงก่อน และจำนวนที่เพิ่มต่อการกด
 *  🏷️ `policy` — ตั้งจากความสูงที่วัดได้ ยังไม่ใช่ค่าที่พิสูจน์จากพฤติกรรมผู้ใช้จริง
 *  (การ์ดสูงจริง 222–336px ⇒ 12 ใบ ≈ 3,000px ≈ 4.5 จอมือถือ / ~1.1 จอเดสก์ท็อป) */
export const FIRST_PAGE = 12;
export const PAGE_STEP = 12;

/** ตัดรายการให้เหลือเท่าที่กางอยู่ (ไม่กลายพันธุ์ของเดิม) */
export function visibleSlice<T>(items: readonly T[], shown: number): T[] {
  return items.slice(0, Math.max(0, Math.min(shown, items.length)));
}

/** ยังมีของซ่อนอยู่อีกกี่ชิ้น */
export function hiddenCount(total: number, shown: number): number {
  return Math.max(0, total - Math.max(0, shown));
}

/** ป้ายบนปุ่ม — ต้องบอก "อีกกี่ชิ้น จากทั้งหมดเท่าไร" ให้ผู้ใช้รู้ว่ายังมีอะไรอยู่
 *  คืน null เมื่อไม่มีอะไรซ่อน ⇒ ไม่ต้องมีปุ่ม */
export function moreLabel(total: number, shown: number): string | null {
  const left = hiddenCount(total, shown);
  if (left <= 0) return null;
  const next = Math.min(PAGE_STEP, left);
  return `ดูเพิ่ม ${next} รายการ (เหลืออีก ${left} จาก ${total})`;
}

/** จำนวนที่ควรแสดงหลังกดหนึ่งครั้ง */
export function nextShown(total: number, shown: number): number {
  return Math.min(total, Math.max(0, shown) + PAGE_STEP);
}
