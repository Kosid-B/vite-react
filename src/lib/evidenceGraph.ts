/* evidenceGraph — "คำแนะนำนี้มีที่มาจากอะไร" ในรูปข้อมูล (แกะออกจาก businessGenome 30 พ.ย. 2569)
 *
 * 🔴 ทำไมต้องเป็นไฟล์แยก (ไม่ใช่เพื่อความสวยงาม):
 *   `businessGenome` นำเข้า `CUSTOMER_JOURNEY` จาก `brandBrief` ซึ่งลากกราฟก้อนใหญ่ที่มีโค้ด
 *   ฝั่งเบราว์เซอร์ (`localStorage`/`window`) ตามมาด้วย ⇒ ไฟล์ไหนที่โค้ดฝั่ง Worker แตะได้
 *   จะ **ตรวจชนิดข้อมูลไม่ผ่าน** ทันทีที่ import จีโนมเข้าไป (lib ของ worker ไม่มี DOM)
 *   ⇒ ชั้นหลักฐานเป็นของที่ทั้งสองฝั่งต้องใช้ จึงต้องเป็น **leaf** ไม่มี import อะไรเลย
 *   ⚠️ `businessGenome` re-export ทั้งสองชื่อต่อ ⇒ ของที่เคย import จากที่นั่นยังทำงานเหมือนเดิม
 *
 * pure ทั้งไฟล์ · ไม่มี import · ไม่มี side effect
 */

/* ── Evidence Graph ────────────────────────────────────────────────────────
 * ทุกคำแนะนำของ AI ต้องมีที่มา — ไล่กลับได้ถึงต้นตอเสมอ
 *   Claim → Hypothesis → Experiment → Evidence → Outcome → Confidence
 *
 * 🔴 นี่คือสิ่งที่ทำให้ "รอบหน้า AI ไม่ได้เริ่มจากศูนย์" = Business Memory
 *    ซึ่งมีมูลค่ามากกว่าการเก็บ prompt history
 * ──────────────────────────────────────────────────────────────────────── */

export interface EvidenceNode {
  /** ข้ออ้างที่กำลังพิสูจน์ */
  claim: string;
  hypothesis: string;
  /** วิธีทดลอง เช่น "สัมภาษณ์ 20 ร้าน" */
  method: string;
  /** สิ่งที่สังเกตได้ เช่น "14 ร้านมีปัญหา cost variance" */
  observed?: string;
  /** ผลจริง เช่น "3 ร้านซื้อ" */
  outcome?: string;
  /** บทเรียนที่กลับเข้าจีโนม */
  learning?: string;
  /** จำนวนตัวอย่างที่ใช้ — ตัวคุมว่าจะสรุปได้แค่ไหน */
  sampleSize?: number | null;
}

/** ระดับความมั่นใจที่ "อนุญาตให้พูด" จากโหนดหลักฐานหนึ่ง
 *  ⚠️ คำนวณจากสิ่งที่กรอกจริง ไม่ใช่จากความรู้สึกของคนเขียน */
export function confidenceOf(n: EvidenceNode): 'hypothesis' | 'research' | 'observed' | 'validated' {
  if (n.outcome && n.learning) return 'validated';
  if (n.observed) return 'observed';
  if (n.method && n.hypothesis) return 'research';
  return 'hypothesis';
}
