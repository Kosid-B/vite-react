/* panelCollapse — ยุบแผงที่ไม่ใช่งานหลักของรอบนั้น แล้วจำไว้ (11 ธ.ค. 2569)
 *
 * วัดก่อนลงมือ (Chromium · มือถือ 390×664 · หน้า `บริษัท AI` หลังทำ paging ของขั้น ②):
 *   หน้าสูง 20,850px = 31.4 จอ · มี `.ai-panel` **18 อัน รวม 18,469px**
 *   = 89% ของความสูงทั้งหน้า ⇒ คอขวดคือ **แผงทุกอันกางเต็มพร้อมกัน** ไม่ใช่แผงใดแผงเดียว
 *   แผงที่กินที่สุด: Skill Marketplace 4,556 · ทีมเอเจนต์ 2,074 · C-Suite 1,654
 *                   · HRD 1,444 · เครื่องมือ 1,417 · Personal Brand 1,358
 *
 * 🔴 **ซ่อน ไม่ใช่ตัด** (กฎเดียวกับ `listPaging`) — ยุบแล้วกดกางได้ และ **จำสถานะไว้**
 *    ⇒ ใครเปิดไว้ครั้งนี้ ครั้งหน้าเปิดอยู่เหมือนเดิม
 *
 * 🔴 ยุบด้วย CSS (`display:none` ลูกที่ไม่ใช่หัวแผง) **ไม่ใช่ถอดออกจาก React**
 *    ของที่ถอดออกจะเสีย state ภายในและรัน effect ใหม่ตอนกางกลับ ⇒ เปลี่ยนพฤติกรรมแผง
 *    (เราต้องการลดความสูง ไม่ใช่เปลี่ยนการทำงาน)
 *
 * 🔴 ค่าเริ่มต้นเลือกจาก **หน้าที่ของแผง** ไม่ใช่ความสูง:
 *    รายงาน/ร้านค้า/แผนที่เปิดดูเป็นครั้ง = ยุบ · กระดานงาน/กล่องอนุมัติ/ทีม = กางเสมอ
 */

/** แผงที่เปิด-ปิดได้ · ค่า = เปิดอยู่เป็นค่าเริ่มต้นหรือไม่ */
export const COLLAPSIBLE_PANELS = {
  csuite: false,
  hrdSkills: false,
  personalBrand: false,
  skillMarket: false,
  skillAdvisor: false,
} as const;

export type PanelId = keyof typeof COLLAPSIBLE_PANELS;

const KEY = 'ceoai_panel_open';

type Store = Partial<Record<PanelId, boolean>>;

function readStore(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as unknown;
    return o && typeof o === 'object' ? (o as Store) : {};
  } catch { return {}; }
}

/** เปิดอยู่ไหม — ไม่เคยแตะ = ใช้ค่าเริ่มต้นของแผงนั้น */
export function isPanelOpen(id: PanelId): boolean {
  const v = readStore()[id];
  return typeof v === 'boolean' ? v : COLLAPSIBLE_PANELS[id];
}

export function setPanelOpen(id: PanelId, open: boolean): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readStore(), [id]: open })); } catch { /* โหมดส่วนตัว */ }
}

/** คลาสที่ใส่บน <section className="ai-panel …"> */
export function panelClass(base: string, open: boolean): string {
  return open ? base : `${base} is-collapsed`;
}

/** คำบนปุ่ม — คำพูดเดียวทั้งแอป (ตรงกับแผงเครื่องมือที่มีอยู่ก่อน) */
export function collapseLabel(open: boolean): string { return open ? 'ซ่อน' : 'ขยาย'; }
export function collapseCaret(open: boolean): string { return open ? '▾' : '▸'; }
