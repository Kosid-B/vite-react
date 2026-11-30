/* innovationEngine — "ธุรกิจนี้ควรทำนวัตกรรมอะไรต่อ" จากสภาพจริง ไม่ใช่จากไอเดียที่คิดออก
 *
 * ฐานความรู้: วิชา **ENT501 Creative Thinking for Innovation and Change** (Stamford · W1–W8)
 *   แผนที่ว่าแต่ละค่าคงที่มาจากเอกสารแผ่นไหน: docs/product/INNOVATION-ENGINE-V1.md
 *
 * 🔴 POD ที่ไฟล์นี้ทำให้เกิดจริง:
 *   ระบบทั่วไปตอบคำถาม *"คิดไอเดียใหม่ให้ 10 ข้อ"*
 *   CEO AI ต้อง **วินิจฉัยก่อน** แล้วตอบว่า *"ตอนนี้ยังไม่ควรคิดไอเดียเพิ่ม เพราะ X"*
 *   ⇒ และเหตุผลไม่ใช่รสนิยม: ENT501 W1 นิยามนวัตกรรมด้วย **3 องค์ประกอบ** โดย "ความใหม่"
 *      เป็นแค่ข้อ 1 ⇒ ไอเดียที่ไม่มีข้อ 2 (ประโยชน์เชิงเศรษฐกิจ) **ยังไม่ใช่นวัตกรรมตามนิยามของวิชาเอง**
 *      ⇒ ข้อ 2 คือ GOLDEN QUESTION ของรัฐธรรมนูญเราพูดด้วยคำศัพท์วิชาการ (เลยเรียกใช้ซ้ำ ไม่เขียนใหม่)
 *
 * ⚠️ นี่คือ **กฎ** ไม่ใช่ **เอนจินที่เรียนรู้จากผลจริง** — `moatReadiness()` ปลดล็อกเอนจินที่ผู้ใช้ 5 ราย
 *    ทุกเกณฑ์ในไฟล์นี้จึงติดป้าย `policy`/`hypothesis` · **ห้ามมีตัวไหนเป็น `validated`** (เทสต์บังคับ)
 *
 * ⚠️ ไม่ทับ `cmoValidation` (AI ตัดสิน GO/PIVOT/KILL ไอเดียเดียว) — ตัวนั้นตอบ "ไอเดียนี้ควรทำไหม"
 *    ไฟล์นี้ตอบ "คอขวดอยู่ขั้นไหนของกระบวนการนวัตกรรม" ซึ่งคำตอบส่วนใหญ่ไม่ใช่ขั้นคิดไอเดีย
 *
 * pure ทั้งไฟล์ · ไม่แตะฐานข้อมูล · ไม่มี migration · ไม่เรียก network
 */

import { MIN_SAMPLE_FOR_RATE, zeroIsNotProof, type ThresholdStatus } from './decisionRules';
import { confidenceOf, type EvidenceNode } from './evidenceGraph';
import { answersGoldenQuestion } from './founderConstitution';

export type { ThresholdStatus };

/* ══════════════════════════════════════════════════════════════════════════
 * ① องค์ประกอบของนวัตกรรม 3 ข้อ (ENT501 W1 · ทฤษฎี หน้า 2 "องค์ประกอบที่เป็นมิติสำคัญ")
 *   ข้อนี้คือด่านแรกและด่านที่แรงที่สุด — ของที่ขาดข้อใดข้อหนึ่งยังเรียกว่านวัตกรรมไม่ได้
 * ══════════════════════════════════════════════════════════════════════════ */

export const INNOVATION_COMPONENTS = [
  {
    key: 'newness',
    th: 'ความใหม่',
    en: 'Newness',
    detail: 'สิ่งใหม่ที่ถูกพัฒนาขึ้น — ผลิตภัณฑ์ บริการ หรือกระบวนการ · ปรับจากของเดิมก็ได้',
    /** 🔴 กันความเข้าใจผิดที่แพงที่สุดของ SME: คิดว่าต้องใหม่ระดับโลกถึงจะนับ */
    trap: 'ไม่จำเป็นต้องใหม่ทั้งโลก — ใหม่กับธุรกิจคุณก็นับ แต่ต้องบอกได้ว่าใหม่กับใคร',
  },
  {
    key: 'economic',
    th: 'ประโยชน์ในเชิงเศรษฐกิจ',
    en: 'Economic Benefits',
    detail: 'ต้องทำให้เกิดมูลค่าเพิ่มได้จริง — วัดเป็นเงินตรง ๆ หรือไม่เป็นเงินก็ได้ แต่ต้องชี้ได้',
    trap: 'ข้อที่ถูกข้ามบ่อยที่สุด — "ของใหม่ที่ไม่มีใครได้ประโยชน์" คือต้นทุน ไม่ใช่นวัตกรรม',
  },
  {
    key: 'knowledge',
    th: 'การใช้ความรู้และความคิดสร้างสรรค์',
    en: 'Knowledge and Creativity',
    detail: 'ต้องเกิดจากการใช้ความรู้ — ถ้าบอกไม่ได้ว่าความรู้มาจากไหน แปลว่ายังเป็นการเดา',
    trap: 'เดาแล้วถูกคือโชค · ความรู้ที่บอกแหล่งได้คือสิ่งที่ทำซ้ำได้',
  },
] as const;

export type ComponentKey = typeof INNOVATION_COMPONENTS[number]['key'];

/* ══════════════════════════════════════════════════════════════════════════
 * ② ประเภทนวัตกรรม 4P × ระดับ (ENT501 W1 ตาราง 1.2–1.3)
 *   ใช้ตอบว่า "ของที่กำลังทำเป็นนวัตกรรมแบบไหน" ⇒ เพราะคนละแบบใช้วิธีลงมือคนละอย่าง
 * ══════════════════════════════════════════════════════════════════════════ */

export const INNOVATION_PS = [
  { key: 'product', th: 'ผลิตภัณฑ์/บริการ', q: 'เปลี่ยน "สิ่งที่เราขาย" ใช่ไหม' },
  { key: 'process', th: 'กระบวนการ', q: 'เปลี่ยน "วิธีทำ/วิธีส่งมอบ" ใช่ไหม' },
  { key: 'position', th: 'ตำแหน่ง', q: 'ของเดิม แต่เปลี่ยน "ขายใคร/เล่าเรื่องใหม่" ใช่ไหม' },
  { key: 'paradigm', th: 'กระบวนทัศน์', q: 'เปลี่ยน "กรอบความคิดว่าเราทำธุรกิจอะไร" ใช่ไหม' },
] as const;

export type InnovationP = typeof INNOVATION_PS[number]['key'];
export type InnovationDegree = 'incremental' | 'radical';

/** 🔴 ทางที่ถูกที่สุดมักเป็น `position` + `incremental` — และเป็นทางที่ SME มองข้ามเสมอ
 *  เพราะคำว่า "นวัตกรรม" ถูกเข้าใจว่าต้องเป็น `product` + `radical` (ของใหม่หมด) */
export const CHEAPEST_FIRST: { p: InnovationP; degree: InnovationDegree; why: string } = {
  p: 'position',
  degree: 'incremental',
  why: 'ของเดิมที่มีอยู่แล้ว + เปลี่ยนว่าขายใครและเล่าเรื่องใหม่ = ลงทุนต่ำสุด รู้ผลเร็วสุด',
};

/* ══════════════════════════════════════════════════════════════════════════
 * ③ กระบวนการนวัตกรรม (ENT501 W1 แผ่น 18–21)
 *   Searching → Selecting → Implementing(Acquiring·Executing·Launching·Sustaining) → Learning
 *   🔴 ลำดับนี้ห้ามข้าม — และคอขวดของ SME แทบไม่เคยอยู่ที่ขั้นแรก
 * ══════════════════════════════════════════════════════════════════════════ */

export const INNOVATION_STAGES = [
  { key: 'search', group: 'search', th: 'ค้นหา (Searching)', detail: 'สำรวจทั้งในและนอกธุรกิจ จับสัญญาณโอกาสและอุปสรรค' },
  { key: 'select', group: 'select', th: 'เลือกสรร (Selecting)', detail: 'ตัดสินใจเลือกสัญญาณที่สอดคล้องกับกลยุทธ์ — ไม่ใช่เลือกอันที่ชอบ' },
  { key: 'acquire', group: 'implement', th: 'รับ (Acquiring)', detail: 'นำความรู้เข้ามาใช้ — R&D · วิจัยตลาด · ถ่ายทอดเทคโนโลยี · พันธมิตร' },
  { key: 'execute', group: 'implement', th: 'ปฏิบัติ (Executing)', detail: 'ลงมือภายใต้ความไม่แน่นอน — ต้องแก้ปัญหาไปตลอดทาง' },
  { key: 'launch', group: 'implement', th: 'นำเสนอ (Launching)', detail: 'ออกสู่ตลาดอย่างเป็นระบบเพื่อให้ถูกยอมรับ โดยเฉพาะช่วงแรก' },
  { key: 'sustain', group: 'implement', th: 'รักษาสภาพ (Sustaining)', detail: 'รักษาการยอมรับให้อยู่ต่อ — หรือย้อนกลับไปปรับใหม่ (Re-innovation)' },
  { key: 'learn', group: 'learn', th: 'เรียนรู้ (Learning)', detail: 'สรุปบทเรียนทุกขั้นให้กลับเข้าเป็นความรู้ของธุรกิจ' },
] as const;

export type InnovationStageKey = typeof INNOVATION_STAGES[number]['key'];

export function stageIndex(k: InnovationStageKey): number {
  return INNOVATION_STAGES.findIndex((s) => s.key === k);
}

/* ══════════════════════════════════════════════════════════════════════════
 * ④ แหล่งที่มาของนวัตกรรม (ENT501 W2 แผ่น 5–12)
 *   ใช้ตอบองค์ประกอบข้อ ③ (ความรู้มาจากไหน) — เลือกไม่ได้ = ยังเป็นการเดา
 * ══════════════════════════════════════════════════════════════════════════ */

export const INNOVATION_SOURCES = [
  { key: 'shock', th: 'ช็อกจากระบบใหม่', hint: 'ระบบ/เครื่องมือใหม่บังคับให้ต้องเปลี่ยนตาม' },
  { key: 'accident', th: 'อุบัติเหตุ', hint: 'เจอโดยไม่ได้ตั้งใจแล้วจับไว้ทัน' },
  { key: 'watching', th: 'มองดูผู้อื่น/คู่แข่ง', hint: 'ประหยัดเวลาและต้นทุนพัฒนา — แต่เข้าตลาดช้าและกำไรต่อหน่วยลด' },
  { key: 'collab', th: 'ร่วมมือกัน', hint: 'ทำกับซัพพลายเออร์/พันธมิตร ลดเวลาพัฒนา (Open Innovation)' },
  { key: 'regulation', th: 'กฎหมาย/กฎเกณฑ์เปลี่ยน', hint: 'ต้องทำตามเกณฑ์ใหม่ ⇒ บังคับให้เกิดของใหม่' },
  { key: 'ads', th: 'โฆษณา/สิ่งที่เห็นในตลาด', hint: 'สัญญาณจากสิ่งที่ตลาดกำลังสื่อสาร' },
  { key: 'inspiration', th: 'แรงบันดาลใจ', hint: 'ความคิดของผู้ก่อตั้ง — ต้องเอาไปทดสอบ ไม่ใช่เอาไปสร้างเลย' },
  { key: 'knowledgePush', th: 'ความรู้ผลักดัน (Knowledge Push)', hint: 'ความรู้/เทคโนโลยีใหม่มาก่อน แล้วหาที่ใช้' },
  { key: 'users', th: 'ผู้ใช้คือผู้คิดค้น (Users as Innovators)', hint: 'ลูกค้าบางคนเข้าใจการใช้งานดีกว่าเรา และแก้ปัญหาไปก่อนเราแล้ว' },
  { key: 'extremeUsers', th: 'ผู้ใช้งานสุดขั้ว (Extreme Users)', hint: 'คนที่ใช้งานหนักสุด/สภาพแวดล้อมโหดสุด เป็นแหล่งไอเดียที่คมที่สุด' },
  { key: 'recombinant', th: 'การผสมของที่มีอยู่ (Recombinant)', hint: 'ของเก่าในที่หนึ่ง = ของใหม่ในอีกที่หนึ่ง' },
] as const;

export type InnovationSourceKey = typeof INNOVATION_SOURCES[number]['key'];

/** แหล่งที่ **ดึงจากลูกค้า** — ใช้คู่กับกฎ "ตลาดดึง (Pull) ต้องมาก่อนเทคโนโลยีผลัก (Push)" */
export const PULL_SOURCES: InnovationSourceKey[] = ['users', 'extremeUsers', 'watching', 'ads'];

/* ══════════════════════════════════════════════════════════════════════════
 * ⑤ ความสามารถในการดูดซับความรู้ (Absorptive Capacity)
 *   ENT501 W1 ทฤษฎี: Cohen & Levinthal (1990:128) · Zahra & George (2002:185)
 *   Potential = Acquisition + Assimilation · Realized = Transformation + Exploitation
 *
 *   🔴 ประโยคที่ไฟล์นี้มีไว้เพื่อพูด: **"รู้แล้ว" ไม่เท่ากับ "ใช้แล้ว"**
 *      ธุรกิจที่อ่านมาก สัมมนาเยอะ แต่ไม่มีอะไรเข้าไปอยู่ในงานประจำ = potential สูง realized ศูนย์
 * ══════════════════════════════════════════════════════════════════════════ */

export const ABSORPTIVE_DIMENSIONS = [
  { key: 'acquisition', side: 'potential', th: 'รับความรู้เข้ามา', ask: 'ไปหาความรู้ใหม่เรื่องนี้มาแล้วหรือยัง' },
  { key: 'assimilation', side: 'potential', th: 'ซึมซับ/เข้าใจ', ask: 'อธิบายให้คนในทีมฟังแล้วเขาเข้าใจไหม' },
  { key: 'transformation', side: 'realized', th: 'แปลงเข้างานจริง', ask: 'แปลงเป็นขั้นตอนทำงานของเราแล้วหรือยัง' },
  { key: 'exploitation', side: 'realized', th: 'ใช้เก็บผลประโยชน์', ask: 'ใช้ในงานประจำแล้วได้ผลอะไรกลับมา' },
] as const;

export type AbsorptiveKey = typeof ABSORPTIVE_DIMENSIONS[number]['key'];
export type AbsorptiveState = Partial<Record<AbsorptiveKey, boolean>>;

export interface AbsorptionGap {
  potential: number;
  realized: number;
  /** ช่องว่างที่เป็นปัญหาจริง = รู้แล้วแต่ไม่ได้ใช้ */
  gap: number;
  verdict: 'none' | 'knowing-not-doing' | 'doing-without-knowing' | 'balanced';
  say: string;
}

export function absorptionGap(s: AbsorptiveState): AbsorptionGap {
  const potential = ABSORPTIVE_DIMENSIONS.filter((d) => d.side === 'potential' && s[d.key]).length;
  const realized = ABSORPTIVE_DIMENSIONS.filter((d) => d.side === 'realized' && s[d.key]).length;
  const gap = Math.max(0, potential - realized);
  if (potential === 0 && realized === 0) {
    return { potential, realized, gap, verdict: 'none', say: 'ยังไม่ได้เริ่มหาความรู้เรื่องนี้เลย — เริ่มที่ข้อ "รับความรู้เข้ามา"' };
  }
  if (gap > 0) {
    return {
      potential, realized, gap, verdict: 'knowing-not-doing',
      say: `รู้แล้ว ${potential}/2 แต่เอาไปใช้จริง ${realized}/2 — ` +
        'ช่องว่างนี้คือเหตุผลที่อ่านเยอะแล้วธุรกิจไม่เปลี่ยน (Zahra & George 2002: potential ≠ realized)',
    };
  }
  if (realized > potential) {
    return {
      potential, realized, gap, verdict: 'doing-without-knowing',
      say: 'ทำไปแล้วโดยยังไม่ได้เข้าใจที่มา — ทำซ้ำได้ยากและสอนคนอื่นไม่ได้',
    };
  }
  return { potential, realized, gap, verdict: 'balanced', say: 'รู้เท่าที่ใช้ ใช้เท่าที่รู้ — ขยายได้' };
}

/* ══════════════════════════════════════════════════════════════════════════
 * ⑥ การยอมรับนวัตกรรม (ENT501 W1 ทฤษฎี หน้า 6)
 *   ⚠️ เอกสาร ENT501 ให้เครดิตคำว่า "The chasm (หุบเหว)" กับ Rogers
 *      วรรณกรรมสายกลยุทธ์ให้เครดิต Moore (1991) — **ยังไม่ได้ตรวจต้นฉบับทั้งสองฝั่งในรอบนี้**
 *      ⇒ บันทึกไว้ทั้งสองทาง ห้ามอ้างข้างเดียวเป็นข้อเท็จจริง (กฎสูงสุด: ห้ามพูดสิ่งที่ยังไม่ได้ตรวจ)
 * ══════════════════════════════════════════════════════════════════════════ */

export const ADOPTER_GROUPS = [
  { key: 'innovators', th: 'ผู้ริเริ่ม', note: 'รับของใหม่เพราะมันใหม่ — ไม่ใช่หลักฐานว่าตลาดต้องการ' },
  { key: 'earlyAdopters', th: 'ผู้รับเร็ว (Early Adopters)', note: 'กลุ่มแรกที่ต้องเล็ง — ถ้ากลุ่มนี้ยอมรับ โอกาสสำเร็จสูงขึ้นมาก' },
  { key: 'earlyMajority', th: 'กลุ่มใหญ่ช่วงต้น', note: 'ต้องปรับประสิทธิภาพของนวัตกรรมก่อนถึงจะข้ามมาได้' },
  { key: 'lateMajority', th: 'กลุ่มใหญ่ช่วงปลาย', note: 'เข้ามาเมื่อกลายเป็นมาตรฐานแล้ว' },
  { key: 'laggards', th: 'กลุ่มล้าหลัง', note: 'เข้ามาเมื่อไม่มีทางเลือกอื่น' },
] as const;

export const CHASM_NOTE =
  'ช่องว่างระหว่าง "ผู้รับเร็ว" กับ "กลุ่มใหญ่ช่วงต้น" คือจุดที่ของดีจำนวนมากตายลง ' +
  '— เอกสาร ENT501 W1 เรียกจุดนี้ว่า The chasm (หุบเหว) และให้เครดิต Rogers ' +
  '· วรรณกรรมสายกลยุทธ์ให้เครดิต Moore (1991) — ยังไม่ได้ตรวจต้นฉบับ';

/* ══════════════════════════════════════════════════════════════════════════
 * ⑦ ไอเดียหนึ่งชิ้น — โครงข้อมูลที่สะสมได้ (ไม่ใช่ประวัติแชต)
 *
 *   🔴 ทำไมไม่เป็นกิ่งที่ 9 ของ businessGenome:
 *      การเพิ่มกิ่งจะเปลี่ยนคำตอบของ `stuckBranch()` ที่ฟีเจอร์อื่นใช้อยู่ (NextBestAction ฯลฯ)
 *      ⇒ ต้องเป็นการตัดสินใจแยก พร้อม regression ของทุกที่ที่อ่านจีโนม · ไฟล์นี้จึงเป็น
 *        **ส่วนขยาย** ที่ผูกกับกิ่งเดิม (problem · experiment · offer · scale) ไม่ใช่กิ่งใหม่
 * ══════════════════════════════════════════════════════════════════════════ */

export interface IdeaRecord {
  id: string;
  title: string;
  /** ① ใหม่กับใคร — null = ยังไม่ตอบ */
  newness?: 'firm' | 'market' | 'world' | null;
  /** ② มูลค่าที่คาดว่าจะเกิด (บาท/เดือน) — ตัวเลขที่ผู้ใช้กรอกเอง */
  benefitThb?: number | null;
  /** ② ตัวเลขนั้นมาจากไหน — มีตัวเลขแต่ไม่มีที่มา = blocker (กฎเดียวกับ productQuickCheck) */
  benefitBasis?: string;
  /** ③ ความรู้มาจากแหล่งไหน */
  source?: InnovationSourceKey | null;
  pType?: InnovationP | null;
  degree?: InnovationDegree | null;
  stage: InnovationStageKey;
  /** เหตุผลที่ควรทำ — ถูกส่งเข้า GOLDEN QUESTION ตรง ๆ */
  reason?: string;
  evidence?: EvidenceNode;
  /** จำนวนคนที่รับไปใช้จริงแล้ว — นับคน ไม่ใช่ความรู้สึก · null = ยังไม่ได้วัด */
  adopters?: number | null;
  absorptive?: AbsorptiveState;
}

export type IssueLevel = 'blocker' | 'warn';

export interface IdeaIssue {
  level: IssueLevel;
  ideaId: string;
  /** ขาดอะไร */
  what: string;
  /** ทำไมถึงเป็นปัญหา — ต้องอ้างหลักของวิชาหรือตัวเลขจริง ไม่ใช่ความเห็น */
  why: string;
  /** ทำอะไรต่อ — ต้องเป็นสิ่งที่ลงมือได้วันนี้ */
  next: string;
}

/** ไอเดียนี้ขาดองค์ประกอบข้อไหนของนิยามนวัตกรรม (ENT501 W1) */
export function missingComponents(idea: IdeaRecord): ComponentKey[] {
  const out: ComponentKey[] = [];
  if (!idea.newness) out.push('newness');
  if (idea.benefitThb == null && !(idea.benefitBasis ?? '').trim()) out.push('economic');
  if (!idea.source) out.push('knowledge');
  return out;
}

/** ขั้นแรกที่ "ยังไม่ควรข้าม" — ของที่ยังไม่ครบ 3 องค์ประกอบ ห้ามเดินเลยขั้น select */
export const STAGE_REQUIRING_FULL_DEFINITION: InnovationStageKey = 'acquire';

export function ideaIssues(idea: IdeaRecord): IdeaIssue[] {
  const out: IdeaIssue[] = [];
  const missing = missingComponents(idea);
  const past = stageIndex(idea.stage) >= stageIndex(STAGE_REQUIRING_FULL_DEFINITION);

  for (const key of missing) {
    const c = INNOVATION_COMPONENTS.find((x) => x.key === key);
    if (!c) continue;
    out.push({
      level: past ? 'blocker' : 'warn',
      ideaId: idea.id,
      what: `ยังไม่มีองค์ประกอบ "${c.th}" (${c.en})`,
      why: past
        ? `ลงทุนไปถึงขั้น "${INNOVATION_STAGES[stageIndex(idea.stage)].th}" แล้วแต่ยังขาดข้อนี้ — ` +
          `ตามนิยาม ENT501 W1 ยังเรียกว่านวัตกรรมไม่ได้ · ${c.trap}`
        : `ยังอยู่ขั้นต้น ขาดได้ แต่ห้ามเดินเลย "${INNOVATION_STAGES[stageIndex(STAGE_REQUIRING_FULL_DEFINITION)].th}" โดยยังขาด · ${c.trap}`,
      next: c.detail,
    });
  }

  if (idea.benefitThb != null && !(idea.benefitBasis ?? '').trim()) {
    out.push({
      level: 'blocker',
      ideaId: idea.id,
      what: `ตัวเลขประโยชน์ ${idea.benefitThb.toLocaleString('th-TH')} บาท ไม่มีที่มา`,
      why: 'ตัวเลขที่ไม่มีแหล่งคือการเดาที่ดูเหมือนข้อมูล — และถูกนำไปตัดสินใจเหมือนเป็นข้อเท็จจริง',
      next: 'เขียนว่าคิดจากอะไร เช่น "ลดเวลาเตรียมของ 2 ชม./วัน × ค่าแรง 60 บาท/ชม. × 26 วัน"',
    });
  }

  const golden = answersGoldenQuestion(idea.reason);
  if (!golden.ok) {
    out.push({
      level: past ? 'blocker' : 'warn',
      ideaId: idea.id,
      what: 'เหตุผลยังไม่ผ่าน GOLDEN QUESTION',
      why: golden.why,
      next: 'เขียนให้ชี้ไปที่ ลูกค้า / หลักฐาน / กำไร / Scale ข้อใดข้อหนึ่ง',
    });
  }

  if (idea.newness === 'world' && confidenceOf(idea.evidence ?? { claim: '', hypothesis: '', method: '' }) === 'hypothesis') {
    out.push({
      level: 'warn',
      ideaId: idea.id,
      what: '"ใหม่ระดับโลก" ยังเป็นคำกล่าวอ้าง',
      why: 'ยังไม่มีวิธีทดลองหรือสิ่งที่สังเกตได้มารองรับ — ส่วนใหญ่ที่คิดว่าไม่มีใครทำ คือยังไม่ได้ไปหา',
      next: 'ค้นคู่แข่ง 5 เจ้าก่อน (แหล่ง "มองดูผู้อื่น") แล้วลดเป็น "ใหม่กับตลาดเรา" ถ้าเจอคนทำแล้ว',
    });
  }

  if (idea.degree === 'radical' && (idea.source == null || PULL_SOURCES.indexOf(idea.source) < 0)) {
    out.push({
      level: 'warn',
      ideaId: idea.id,
      what: 'นวัตกรรมแบบพลิก (radical) ที่ไม่ได้มาจากฝั่งลูกค้า',
      why: 'ENT501 W2: ต้องใช้ทั้งผลัก (Push) และดึง (Pull) — ของพลิกที่ไม่มีฝั่งดึง คือเดิมพันด้วยเงินก้อนใหญ่',
      next: `หาสัญญาณฝั่งดึงก่อน: ${PULL_SOURCES.map((k) => INNOVATION_SOURCES.find((s) => s.key === k)?.th).join(' · ')}`,
    });
  }

  if (idea.stage === 'launch' || idea.stage === 'sustain') {
    if (idea.adopters == null) {
      out.push({
        level: 'blocker',
        ideaId: idea.id,
        what: 'ปล่อยออกไปแล้วแต่ยังไม่ได้วัดว่ามีใครรับไปใช้',
        why: 'ขั้น Launching/Sustaining วัดที่ "การยอมรับ" — ไม่วัด = ตัดสินใจขั้นต่อไปด้วยความรู้สึก',
        next: 'นับจำนวนคนที่ใช้จริง (ไม่ใช่คนที่เห็น) แล้วกรอกกลับมา',
      });
    } else if (idea.adopters === 0) {
      out.push({
        level: 'warn',
        ideaId: idea.id,
        what: 'ปล่อยแล้วยังไม่พบผู้รับไปใช้',
        why: zeroIsNotProof('ผู้รับไปใช้', 0, 0) + ' · ' + CHASM_NOTE,
        next: `เล็งกลุ่ม "${ADOPTER_GROUPS[1].th}" ให้ชัดก่อนขยาย — ${ADOPTER_GROUPS[1].note}`,
      });
    }
  }

  if (idea.evidence?.outcome && !idea.evidence.learning) {
    out.push({
      level: 'blocker',
      ideaId: idea.id,
      what: 'มีผลลัพธ์แล้วแต่ยังไม่มีบทเรียน',
      why: 'ENT501 W1 ขั้น Learning: ผลที่ไม่ถูกสรุปจะไม่กลับเข้าเป็นความรู้ของธุรกิจ ⇒ รอบหน้าเริ่มจากศูนย์อีก',
      next: 'เขียนบทเรียน 1 บรรทัดว่ารอบหน้าจะทำต่างจากเดิมอย่างไร',
    });
  }

  return out;
}

/* ══════════════════════════════════════════════════════════════════════════
 * ⑧ คอขวดของนวัตกรรม — ของเราเอง ประกอบจาก ①–⑥ (ห้ามข้ามขั้น)
 *   คืน **ข้อเดียว** ไม่ใช่รายการงานยาว (หลักเดียวกับ decisionRules/growthPdca)
 * ══════════════════════════════════════════════════════════════════════════ */

/** จำนวนไอเดียที่ถือว่า "มีของให้เลือกพอแล้ว" 🏷️ POLICY
 *  เกินนี้แล้วยังไม่มีอันไหนถูกเลือก = คอขวดอยู่ที่การเลือก ไม่ใช่การคิด */
export const MIN_IDEAS_BEFORE_SELECT = 3;

/** จำนวนผู้รับไปใช้ก่อนจะพูดเรื่อง "อัตราการยอมรับ" — ใช้ค่าเดียวกับทั้งระบบ ห้ามเขียนเลขซ้ำ */
export const MIN_ADOPTERS_FOR_RATE = MIN_SAMPLE_FOR_RATE;

export const THRESHOLD_STATUS: Record<string, ThresholdStatus> = {
  MIN_IDEAS_BEFORE_SELECT: 'policy',
  MIN_ADOPTERS_FOR_RATE: 'policy',
  STAGE_REQUIRING_FULL_DEFINITION: 'policy',
  CHEAPEST_FIRST: 'hypothesis',
};

export interface InnovationState {
  ideas: IdeaRecord[];
  /** มีปัญหาลูกค้าที่ยืนยันแล้วกี่ข้อ — มาจากกิ่ง problem ของจีโนม ไม่ใช่ความรู้สึกเจ้าของ */
  confirmedProblems: number;
  /** เกณฑ์การเลือกที่เขียนไว้ล่วงหน้า (ไม่ใช่เลือกแล้วค่อยหาเหตุผล) */
  selectionCriteria: string[];
  /** มีแผนพาคนเปลี่ยนตามไหม (ADKAR/Kotter) */
  changePlan: boolean;
}

export type InnovationRuleId =
  | 'NO_CONFIRMED_PROBLEM'
  | 'IDEAS_WITHOUT_SELECTION'
  | 'SELECTED_BUT_NOT_ABSORBED'
  | 'EXECUTING_WITHOUT_CHANGE_PLAN'
  | 'LAUNCHED_WITHOUT_ADOPTION'
  | 'NO_LEARNING_LOOP';

export interface InnovationVerdict {
  /** คอขวดข้อแรกที่ยังไม่ผ่าน — null = ผ่านทุกขั้น */
  stuckAt: InnovationRuleId | null;
  because: string;
  nextBestAction: string;
  /** สิ่งที่ห้ามสรุปตราบใดที่ยังติดคอขวดนี้ */
  mustNotConclude: string;
  /** 🔴 ตอนนี้ควรคิดไอเดียเพิ่มไหม — คำตอบส่วนใหญ่คือไม่ */
  moreIdeasHelps: boolean;
}

export function innovationBottleneck(s: InnovationState): InnovationVerdict {
  const ideas = s.ideas;
  const selected = ideas.filter((i) => stageIndex(i.stage) >= stageIndex('select'));
  const implementing = ideas.filter((i) => ['acquire', 'execute'].indexOf(i.stage) >= 0);
  const launched = ideas.filter((i) => ['launch', 'sustain'].indexOf(i.stage) >= 0);

  if (s.confirmedProblems <= 0) {
    return {
      stuckAt: 'NO_CONFIRMED_PROBLEM',
      because: `ยังไม่มีปัญหาลูกค้าที่ยืนยันแล้วเลย (นับได้ ${s.confirmedProblems}) — ไอเดียในมือ ${ideas.length} ข้อจึงยังไม่มีอะไรยึด`,
      nextBestAction: 'คุยกับลูกค้าหรือคนที่ควรเป็นลูกค้า 10 คน ถามสิ่งที่เขาทำอยู่วันนี้ ไม่ใช่ถามว่าชอบไอเดียเราไหม',
      mustNotConclude: 'ห้ามสรุปว่า "ตลาดไม่ต้องการ" หรือ "ไอเดียนี้ดี" — ยังไม่มีข้อมูลพอตัดสินทั้งสองทาง',
      moreIdeasHelps: false,
    };
  }

  if (ideas.length >= MIN_IDEAS_BEFORE_SELECT && selected.length === 0) {
    return {
      stuckAt: 'IDEAS_WITHOUT_SELECTION',
      because: `มีไอเดีย ${ideas.length} ข้อ แต่ยังไม่มีข้อไหนถูกเลือก` +
        (s.selectionCriteria.length === 0 ? ' และยังไม่มีเกณฑ์การเลือกเขียนไว้' : ''),
      nextBestAction: s.selectionCriteria.length === 0
        ? 'เขียนเกณฑ์การเลือก 3 ข้อก่อน (ต้องเขียนก่อนเลือก ไม่ใช่เลือกแล้วหาเหตุผล) แล้วเลือก 1 ข้อ'
        : 'ให้คะแนนทุกไอเดียด้วยเกณฑ์ที่เขียนไว้ แล้วเลือก 1 ข้อไปทำ',
      mustNotConclude: 'ห้ามสรุปว่า "ยังขาดไอเดีย" — คอขวดอยู่ที่การเลือก การคิดเพิ่มทำให้ตัดสินใจยากขึ้น',
      moreIdeasHelps: false,
    };
  }

  const notAbsorbed = selected.find((i) => absorptionGap(i.absorptive ?? {}).verdict === 'knowing-not-doing');
  if (notAbsorbed) {
    const g = absorptionGap(notAbsorbed.absorptive ?? {});
    return {
      stuckAt: 'SELECTED_BUT_NOT_ABSORBED',
      because: `"${notAbsorbed.title}" — ${g.say}`,
      nextBestAction: `แปลงความรู้เรื่องนี้เป็นขั้นตอนทำงาน 1 ขั้นที่ทำพรุ่งนี้ได้: ` +
        `${ABSORPTIVE_DIMENSIONS.find((d) => d.key === 'transformation')?.ask}`,
      mustNotConclude: 'ห้ามสรุปว่า "ความรู้นี้ใช้ไม่ได้กับธุรกิจเรา" — ยังไม่เคยถูกแปลงเข้างานจริงเลย',
      moreIdeasHelps: false,
    };
  }

  if (implementing.length > 0 && !s.changePlan) {
    return {
      stuckAt: 'EXECUTING_WITHOUT_CHANGE_PLAN',
      because: `กำลังลงมือ ${implementing.length} เรื่อง แต่ยังไม่มีแผนพาคนเปลี่ยนตาม`,
      nextBestAction: 'ทำ ADKAR 5 ขั้นกับคนที่ต้องเปลี่ยนวิธีทำงาน เริ่มที่ Awareness (เขารู้ยังว่าทำไมต้องเปลี่ยน)',
      mustNotConclude: 'ห้ามสรุปว่า "ทีมไม่ให้ความร่วมมือ" — ยังไม่มีใครบอกเขาเลยว่าทำไมต้องเปลี่ยน',
      moreIdeasHelps: false,
    };
  }

  const blind = launched.find((i) => i.adopters == null);
  if (blind) {
    return {
      stuckAt: 'LAUNCHED_WITHOUT_ADOPTION',
      because: `"${blind.title}" ปล่อยออกไปแล้วแต่ยังไม่ได้วัดว่ามีใครรับไปใช้`,
      nextBestAction: 'นับจำนวนคนที่ใช้จริง (ไม่ใช่คนที่เห็น) ภายในสัปดาห์นี้',
      mustNotConclude: 'ห้ามสรุปว่าสำเร็จหรือล้มเหลว — ตรวจไม่ได้ ไม่ใช่เท่ากับศูนย์',
      moreIdeasHelps: false,
    };
  }

  const unlearned = ideas.find((i) => i.evidence?.outcome && !i.evidence.learning);
  if (unlearned) {
    return {
      stuckAt: 'NO_LEARNING_LOOP',
      because: `"${unlearned.title}" มีผลลัพธ์แล้วแต่ยังไม่มีบทเรียน ⇒ ความรู้ไม่กลับเข้าธุรกิจ`,
      nextBestAction: 'เขียนบทเรียน 1 บรรทัด: รอบหน้าจะทำอะไรต่างจากเดิม และเพราะอะไร',
      mustNotConclude: 'ห้ามเริ่มเรื่องใหม่ก่อนปิดบทเรียนของเรื่องนี้ — ไม่งั้นจ่ายค่าเรียนรู้ซ้ำ',
      moreIdeasHelps: false,
    };
  }

  return {
    stuckAt: null,
    because: 'ครบทุกขั้นตั้งแต่ปัญหาที่ยืนยัน → เลือก → ดูดซับ → ลงมือ → วัดการยอมรับ → บทเรียน',
    nextBestAction: `ถึงเวลาหาสัญญาณรอบใหม่ได้แล้ว — เริ่มที่ "${CHEAPEST_FIRST.why}"`,
    mustNotConclude: 'ห้ามสรุปว่า "ธุรกิจนี้มีนวัตกรรมเป็นระบบแล้ว" จากการเดินครบรอบเดียว',
    moreIdeasHelps: true,
  };
}

/** ประโยคที่ต้องพูดเมื่อผู้ใช้ขอให้ "คิดไอเดียเพิ่ม" ตอนที่คอขวดไม่ได้อยู่ตรงนั้น
 *  คืน null เมื่อคิดเพิ่มช่วยได้จริง (= ไม่ต้องกั้น) */
export function refuseMoreIdeas(s: InnovationState): string | null {
  const v = innovationBottleneck(s);
  if (v.moreIdeasHelps) return null;
  const stage = v.stuckAt === 'NO_CONFIRMED_PROBLEM' ? 'ค้นหา' : 'หลังขั้นค้นหา';
  return `ตอนนี้ยังไม่ควรคิดไอเดียเพิ่ม เพราะ${v.because} ` +
    `⇒ คอขวดอยู่${stage} · สิ่งที่ควรทำคือ: ${v.nextBestAction}`;
}

/* ══════════════════════════════════════════════════════════════════════════
 * ⑨ พาคนเปลี่ยนตาม (ENT501 W7) — Kotter 8 ขั้น · ADKAR (Prosci)
 *   🔴 นวัตกรรมที่คนไม่เปลี่ยนตาม = ต้นทุนที่จ่ายแล้วไม่ได้อะไร
 * ══════════════════════════════════════════════════════════════════════════ */

export const KOTTER_8 = [
  'สร้างความรู้สึกว่าต้องเปลี่ยนเดี๋ยวนี้ (Urgency)',
  'ตั้งกลุ่มนำการเปลี่ยนแปลง (Guiding Coalition)',
  'สร้างวิสัยทัศน์และกลยุทธ์',
  'สื่อสารวิสัยทัศน์ให้ทั่วถึง',
  'ปลดสิ่งที่ขัดขวางคนที่อยากทำ',
  'ทำให้เห็นผลสั้น ๆ ให้ได้ (Short-term Wins)',
  'ต่อยอดผลที่ได้ ไม่หยุดกลางทาง',
  'ฝังเข้าไปในวัฒนธรรม',
] as const;

export const ADKAR = [
  { key: 'awareness', th: 'รู้ว่าทำไมต้องเปลี่ยน', fail: 'เปลี่ยนแล้วคนถามว่า "ทำไมต้องทำ"' },
  { key: 'desire', th: 'อยากเปลี่ยนเอง', fail: 'ทำตามเพราะถูกสั่ง แล้วเลิกทันทีที่ไม่มีคนดู' },
  { key: 'knowledge', th: 'รู้วิธีทำ', fail: 'อยากทำแต่ไม่รู้จะเริ่มอย่างไร' },
  { key: 'ability', th: 'ทำได้จริง', fail: 'รู้วิธีแต่ทำไม่ทันในงานจริง' },
  { key: 'reinforcement', th: 'มีแรงหนุนให้ทำต่อ', fail: 'ทำได้อยู่ 2 สัปดาห์แล้วกลับไปแบบเดิม' },
] as const;

export type AdkarKey = typeof ADKAR[number]['key'];

/** เลือกวิธีพาคนเปลี่ยนจากขนาดของสิ่งที่เปลี่ยน
 *  🔴 ไม่ใช่ "เลือกตัวที่ชอบ" — ADKAR ทำงานกับคนทีละคน · Kotter ทำงานกับองค์กรทั้งก้อน */
export function changeApproach(p: InnovationP, degree: InnovationDegree): {
  use: 'adkar' | 'kotter';
  why: string;
  steps: readonly string[];
} {
  const wholeOrg = degree === 'radical' || p === 'paradigm';
  return wholeOrg
    ? {
        use: 'kotter',
        why: 'เปลี่ยนกรอบความคิดหรือเปลี่ยนแบบพลิก = กระทบทุกคน ⇒ ต้องมีกลุ่มนำและวิสัยทัศน์ร่วม',
        steps: KOTTER_8,
      }
    : {
        use: 'adkar',
        why: 'เปลี่ยนทีละเรื่องแบบค่อยเป็นค่อยไป = คนทำงานทีละคนต้องเปลี่ยนพฤติกรรม ⇒ ไล่ทีละคน',
        steps: ADKAR.map((a) => `${a.th} — ถ้าขาด: ${a.fail}`),
      };
}

/** ขั้นแรกของ ADKAR ที่ยังไม่ผ่าน = จุดที่การเปลี่ยนแปลงจะพังจริง */
export function adkarStuck(state: Partial<Record<AdkarKey, boolean>>): typeof ADKAR[number] | null {
  return ADKAR.find((a) => !state[a.key]) ?? null;
}

/* ══════════════════════════════════════════════════════════════════════════
 * ⑩ 🔴 สิ่งที่ "ไม่ใช่" นวัตกรรม — เขียนไว้กันคนนับของผิดแล้วคิดว่าธุรกิจกำลังพัฒนา
 * ══════════════════════════════════════════════════════════════════════════ */

export const INNOVATION_IS_NOT = [
  'ไอเดียที่ยังไม่มีใครรับไปใช้ (ขาดองค์ประกอบข้อ 2)',
  'เครื่องมือใหม่ที่ซื้อมาแล้วไม่มีใครใช้ (potential สูง realized ศูนย์)',
  'คอนเทนต์ชิ้นใหม่ หรือโพสต์ที่ยังไม่มีใครเห็น',
  'การเปลี่ยนโลโก้/สีเว็บ โดยไม่มีสิ่งที่ลูกค้าได้ต่างจากเดิม',
  'การใช้ AI เพราะเป็นของใหม่ โดยยังไม่รู้ว่าแทนงานอะไรของธุรกิจ',
] as const;

export const WHY_NOT_INNOVATION =
  'ของพวกนี้ครบแค่ข้อ "ความใหม่" ซึ่งเป็นข้อที่ถูกที่สุดในสามข้อ — ' +
  'สิ่งที่ทำให้เป็นนวัตกรรมคือประโยชน์เชิงเศรษฐกิจที่วัดได้ และความรู้ที่บอกแหล่งได้';

/* ── บล็อกบริบทสำหรับ prompt (ให้ AI ใช้กฎชุดเดียวกับโค้ด) ───────────────── */

export function innovationBlock(): string {
  return [
    '[กรอบนวัตกรรม — ENT501 · ใช้กับธุรกิจของผู้ใช้]',
    `นวัตกรรมต้องครบ 3 องค์ประกอบ: ${INNOVATION_COMPONENTS.map((c) => c.th).join(' + ')}`,
    `กระบวนการห้ามข้ามขั้น: ${INNOVATION_STAGES.map((s) => s.th.replace(/\s*\(.*\)/, '')).join(' → ')}`,
    `ประเภท 4P: ${INNOVATION_PS.map((p) => p.th).join(' · ')} × ระดับ (ค่อยเป็นค่อยไป / พลิก)`,
    `ทางที่ถูกที่สุดมักเป็น: ${CHEAPEST_FIRST.p} + ${CHEAPEST_FIRST.degree} — ${CHEAPEST_FIRST.why}`,
    'ห้ามเสนอให้คิดไอเดียเพิ่ม ถ้าคอขวดไม่ได้อยู่ขั้นค้นหา — ให้วินิจฉัยคอขวดก่อนเสมอ',
    `ห้ามนับสิ่งเหล่านี้เป็นนวัตกรรม: ${INNOVATION_IS_NOT.slice(0, 3).join(' · ')}`,
    'ตัวเลขทุกตัวต้องมีที่มา · 0 = "ยังไม่พบ" ไม่ใช่ "ไม่มี" · เกณฑ์ทั้งหมดเป็น policy/hypothesis ไม่ใช่ข้อเท็จจริง',
  ].join('\n');
}

/* ── สถานะเปล่า · ตัวอย่าง · การพาข้อมูลออก ─────────────────────────────────
 * 🔴 export ได้ตั้งแต่วันแรกโดยตั้งใจ — lock-in ของเราต้องเป็น "ย้ายแล้วเสียดาย"
 *    ไม่ใช่ "ย้ายไม่ได้" (กฎเดียวกับ processRegister)
 * ──────────────────────────────────────────────────────────────────────── */

export function emptyInnovation(): InnovationState {
  return { ideas: [], confirmedProblems: 0, selectionCriteria: [], changePlan: false };
}

/** ตัวอย่างที่ทำให้เห็นคุณค่าใน 10 วินาที — จงใจใส่ของที่ระบบต้องจับได้ 2 อย่าง:
 *    ① ไอเดียที่เดินไปถึงขั้นลงมือแล้วแต่ตัวเลขประโยชน์ไม่มีที่มา
 *    ② ของที่ "รู้แล้วแต่ไม่ได้ใช้" (potential 2 · realized 0)
 *  ⚠️ ธุรกิจสมมติ — ห้ามบันทึกลง AppData ปนกับข้อมูลจริง (หน้าจอบังคับอยู่) */
export function demoInnovation(): InnovationState {
  return {
    confirmedProblems: 2,
    selectionCriteria: ['ทำได้ใน 14 วัน', 'ไม่ต้องลงทุนเกิน ฿5,000', 'วัดผลได้จากตัวเลขที่มีอยู่แล้ว'],
    changePlan: false,
    ideas: [
      {
        id: 'demo-1',
        title: 'ขายข้าวแกงชุดเดิมให้ออฟฟิศเป็นรายเดือน (เปลี่ยนว่าขายใคร)',
        newness: 'firm',
        benefitThb: 18000,
        benefitBasis: 'ออฟฟิศ 3 แห่ง × 20 กล่อง/วัน × กำไร 15 บาท × 20 วัน',
        source: 'users',
        pType: 'position',
        degree: 'incremental',
        stage: 'execute',
        reason: 'ได้ลูกค้าที่สั่งซ้ำแน่นอน ทำให้พยากรณ์ของที่ต้องเตรียมได้',
        adopters: null,
        absorptive: { acquisition: true, assimilation: true, transformation: true, exploitation: false },
      },
      {
        id: 'demo-2',
        title: 'ซื้อระบบ POS ใหม่',
        newness: 'firm',
        benefitThb: 9000,
        benefitBasis: '',
        source: 'ads',
        pType: 'process',
        degree: 'incremental',
        stage: 'acquire',
        reason: 'ระบบเรายังไม่มีฟีเจอร์นี้',
        absorptive: { acquisition: true, assimilation: true },
      },
      {
        id: 'demo-3',
        title: 'ทำแอปสั่งอาหารของร้านเอง',
        newness: 'world',
        benefitThb: null,
        source: 'inspiration',
        pType: 'product',
        degree: 'radical',
        stage: 'search',
        reason: 'อยากมีแอปเป็นของตัวเอง',
      },
    ],
  };
}

export function innovationJson(s: InnovationState, at: string): string {
  return JSON.stringify({ exportedAt: at, framework: 'ENT501 innovation process', state: s }, null, 2);
}

const csvCell = (v: unknown): string => `"${String(v ?? '').replace(/"/g, '""')}"`;

export function innovationCsv(s: InnovationState): string {
  const head = ['ไอเดีย', 'ขั้น', 'ประเภท 4P', 'ระดับ', 'ใหม่กับใคร', 'แหล่งความรู้', 'ประโยชน์(บาท)', 'ที่มาของตัวเลข', 'ผู้รับไปใช้', 'ขาดองค์ประกอบ'];
  const rows = s.ideas.map((i) => [
    i.title,
    INNOVATION_STAGES[stageIndex(i.stage)]?.th ?? i.stage,
    INNOVATION_PS.find((p) => p.key === i.pType)?.th ?? '',
    i.degree ?? '',
    i.newness ?? '',
    INNOVATION_SOURCES.find((x) => x.key === i.source)?.th ?? '',
    i.benefitThb ?? '',
    i.benefitBasis ?? '',
    i.adopters ?? 'ยังไม่ได้วัด',
    missingComponents(i).map((k) => INNOVATION_COMPONENTS.find((c) => c.key === k)?.th).join(' + '),
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}
