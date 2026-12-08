/* moatLoop — ห่วงโซ่คุณค่าที่ "หมุนจริงตอนใช้งาน" + ชั้นระบบนิเวศ (ECO moat) + ด่านวัวสีม่วง
 * (เจ้าของให้ห่วงโซ่มา 8 ธ.ค. 2569 แล้วสั่ง "ปรับปรุงระบบเป็น ECO moat และวัวสีม่วงด้วย")
 *
 * 🔴 ทำไมไม่ใช่แหล่งความจริงที่สอง (กับดักเดียวกับ BRAND.md):
 *   `competitiveStrategy.NORTH_STAR.chain` = **บันไดกลยุทธ์** — ลำดับที่เรา *ต้องสร้าง*
 *   ไฟล์นี้ = **วงจรตอนรัน** — ลำดับที่ *ข้อมูลไหล* ในธุรกิจของผู้ใช้หนึ่งราย
 *   ⇒ คนละแกน แต่ห้ามขัดกัน ⇒ ทุกขั้นของวงจรต้อง **แมปกลับเข้าบันได** ได้ (เทสต์บังคับ)
 *
 * 🔴 กฎความถูกต้องที่ไฟล์นี้ต้องไม่ละเมิด (อยู่เหนือทุกกรอบใหม่):
 *   · ห้ามประกาศว่ามี moat ที่ยั่งยืน (`MOAT_CLAIM.mustNotClaim`) — วันนี้จ่ายจริง 0 ราย
 *   · `0` = "ยังไม่พบ" ไม่ใช่ "ไม่มี" · ตรวจไม่ได้ = fail-closed (อยู่ขั้นต่ำสุด)
 *   · ทุกเกณฑ์เป็น policy/hypothesis — ห้ามมีตัวไหนเป็นค่าที่แปลว่าพิสูจน์แล้ว
 *
 * pure ทั้งไฟล์ · ไม่แตะฐานข้อมูล · ไม่มี migration
 */

import { NORTH_STAR, moatReadiness } from './competitiveStrategy';
import { MIN_SAMPLE_FOR_RATE, zeroIsNotProof, type ThresholdStatus } from './decisionRules';

export type { ThresholdStatus };

/* ══════════════════════════════════════════════════════════════════════════
 * ① วงจรคุณค่า 9 ขั้น — ที่เจ้าของให้มา
 *   แต่ละขั้นต้องบอกได้ว่า **ของจริงในระบบอันไหนป้อนมัน** ไม่ใช่กล่องลอย ๆ บนผัง
 * ══════════════════════════════════════════════════════════════════════════ */

export const VALUE_LOOP = [
  {
    key: 'behavior',
    th: 'พฤติกรรมลูกค้า',
    en: 'Customer Behavior',
    /** ของจริงที่ป้อนขั้นนี้ในระบบเรา */
    from: 'analytics.track · landing_funnel · behaviorOs',
    /** รู้ได้ยังไงว่าขั้นนี้ทำงาน — ต้องเป็นของที่นับได้ */
    provenBy: 'มีแถวใหม่เข้ามาในช่วงเวลาที่ดูอยู่',
    breaksAs: 'ท่อเงียบ แล้วเราอ่านความเงียบว่า "ตลาดไม่สนใจ"',
    maps: 'Workflow',
  },
  {
    key: 'evidence',
    th: 'หลักฐานมือหนึ่ง',
    en: 'First-party Evidence',
    from: 'quickcheck_submissions · landing_funnel · client_errors (ข้อมูลของเราเอง ไม่ใช่ของแพลตฟอร์ม)',
    provenBy: 'ตัวเลขตรวจซ้ำได้จากฐานเราเอง โดยไม่ต้องเชื่อใคร',
    breaksAs: 'อ่านตัวเลขจากแดชบอร์ดคนอื่น แล้วเรียกมันว่าหลักฐาน',
    maps: 'Structured Business Data',
  },
  {
    key: 'genome',
    th: 'จีโนมธุรกิจ',
    en: 'Business Genome',
    from: 'businessGenome.GENOME_BRANCHES (8 กิ่ง)',
    provenBy: 'กิ่งถูกกรอกและอ่านกลับมาใช้ได้ข้ามรอบ',
    breaksAs: 'ข้อมูลอยู่ในประวัติแชต ⇒ ลอกได้ทันทีที่เปลี่ยน LLM (`NOT_GENOME`)',
    maps: 'Structured Business Data',
  },
  {
    key: 'diagnosis',
    th: 'วินิจฉัย',
    en: 'Diagnosis',
    from: 'decisionRules · growthPdca · stageFit · innovationEngine',
    provenBy: 'คืน **คอขวดข้อเดียว** พร้อมสิ่งที่ห้ามสรุป',
    breaksAs: 'คืนรายการปัญหายาว ๆ แล้วให้เจ้าของเลือกเอง (ความผิดที่ `dmaic` กันไว้)',
    maps: 'Proprietary Decision Rules',
  },
  {
    key: 'nextAction',
    th: 'สิ่งที่ควรทำต่อ',
    en: 'Next Best Action',
    from: 'nextBestAction · stageFit.INITIATIVES',
    provenBy: 'ลงมือได้ภายใน 7 วันโดยไม่ต้องถามต่อ',
    breaksAs: 'บอกว่า "ควรทำการตลาดให้ดีขึ้น" ซึ่งไม่มีใครเริ่มได้',
    maps: 'Proprietary Decision Rules',
  },
  {
    key: 'decision',
    th: 'คนตัดสินใจ',
    en: 'Human Decision',
    from: 'boardRoom (คิวอนุมัติ) · founderMindset (ด่านเจตนา)',
    provenBy: 'มีคนกดอนุมัติ/ปฏิเสธ และบันทึกว่าใครกดเมื่อไร',
    breaksAs: 'AI ลงมือเอง ⇒ ไม่มีใครรับผิดชอบผลที่ตามมา',
    maps: 'Workflow',
  },
  {
    key: 'outcome',
    th: 'ผลลัพธ์จริง',
    en: 'Outcome',
    from: 'evidenceGraph.EvidenceNode.outcome',
    provenBy: 'ตัวเลขหลังลงมือ ที่วัดด้วยวิธีเดียวกับก่อนลงมือ',
    breaksAs: 'จำได้ว่า "น่าจะดีขึ้น" แต่ไม่มีตัวเลขเทียบ',
    maps: 'Outcome Learning',
  },
  {
    key: 'learning',
    th: 'บทเรียน',
    en: 'Learning',
    from: 'evidenceGraph.confidenceOf (ต้องมี outcome + learning ถึงจะขึ้นชั้นสูงสุด)',
    provenBy: 'เขียนได้ว่ารอบหน้าจะทำต่างจากเดิมอย่างไร เพราะอะไร',
    breaksAs: 'มีผลแล้วแต่ไม่สรุป ⇒ รอบหน้าจ่ายค่าเรียนรู้ซ้ำ',
    maps: 'Outcome Learning',
  },
  {
    key: 'playbook',
    th: 'ตำราของเราเอง',
    en: 'Proprietary Playbook',
    from: 'บทเรียนที่ไหลกลับเข้ากฎ (ยังเป็นงานของมนุษย์ · เอนจินอัตโนมัติต้องรอผู้ใช้)',
    provenBy: 'กฎในโค้ดเปลี่ยนเพราะผลจริง ไม่ใช่เพราะความเห็น',
    breaksAs: 'สะสมเคสไว้เฉย ๆ โดยกฎไม่เคยเปลี่ยน ⇒ ไม่ใช่สินทรัพย์',
    maps: 'Data Network Effect',
  },
] as const;

export type LoopKey = typeof VALUE_LOOP[number]['key'];

/** ขั้นของวงจรทุกขั้นต้องแมปกลับเข้าบันไดกลยุทธ์ได้ — กันไม่ให้เป็นผังคนละเรื่อง */
export function unmappedLoopSteps(): string[] {
  const ladder = new Set<string>(NORTH_STAR.chain as readonly string[]);
  return VALUE_LOOP.filter((s) => !ladder.has(s.maps)).map((s) => s.key);
}

/* ══════════════════════════════════════════════════════════════════════════
 * ② วงจรขาดตรงไหน — คืน **ขั้นเดียว** (หลักเดียวกับทุกเอนจินในรีโปนี้)
 * ══════════════════════════════════════════════════════════════════════════ */

export interface LoopState {
  /** เหตุการณ์ที่ไหลเข้ามาในช่วงที่ดู — `null` = ตรวจไม่ได้ */
  behaviorEvents: number | null;
  /** หลักฐานในฐานของเราเอง (ไม่ใช่ตัวเลขจากแพลตฟอร์มอื่น) */
  firstPartyRows: number | null;
  /** กิ่งจีโนมที่กรอกครบ จาก 8 กิ่ง */
  genomeBranchesComplete: number;
  /** วินิจฉัยคืนคอขวดได้ไหม (เอนจินทำงานและมีข้อมูลพอ) */
  diagnosisAvailable: boolean;
  /** มีงานที่ลงมือได้ใน 7 วันรออยู่ไหม */
  nextActionReady: boolean;
  /** มีคนอนุมัติ/ปฏิเสธจริงกี่ครั้ง */
  humanDecisions: number;
  /** ผลลัพธ์ที่บันทึกไว้พร้อมตัวเลข */
  outcomesRecorded: number;
  /** บทเรียนที่เขียนปิดแล้ว */
  learningsWritten: number;
  /** กฎในระบบที่เปลี่ยนเพราะผลจริง */
  rulesChangedByOutcome: number;
}

export interface LoopVerdict {
  /** ขั้นแรกที่ยังไม่ครบ — null = ครบทั้งวง */
  brokenAt: LoopKey | null;
  because: string;
  nextBestAction: string;
  mustNotConclude: string;
  /** วงจรหมุนครบรอบแล้วหรือยัง — ยังไม่ครบ = ยังไม่มีสินทรัพย์สะสม */
  loopCloses: boolean;
}

/** จำนวนกิ่งจีโนมขั้นต่ำก่อนถือว่าวินิจฉัยได้ 🏷️ POLICY */
export const MIN_GENOME_BRANCHES = 3;

export const THRESHOLD_STATUS: Record<string, ThresholdStatus> = {
  MIN_GENOME_BRANCHES: 'policy',
  MIN_RETELLS_FOR_SIGNAL: 'policy',
  ECOSYSTEM_RUNG_UNLOCKS: 'hypothesis',
};

export function loopBreak(s: LoopState): LoopVerdict {
  const v = (k: LoopKey, because: string, next: string, must: string): LoopVerdict =>
    ({ brokenAt: k, because, nextBestAction: next, mustNotConclude: must, loopCloses: false });

  if (s.behaviorEvents == null) {
    return v('behavior', 'ตรวจไม่ได้ว่ามีพฤติกรรมไหลเข้ามาไหม',
      'พิสูจน์ว่าท่อวัดทำงานก่อน แล้วค่อยอ่านตัวเลข',
      'ห้ามสรุปว่าไม่มีคนสนใจ — ตรวจไม่ได้ ไม่เท่ากับศูนย์');
  }
  if (s.behaviorEvents === 0) {
    return v('behavior', zeroIsNotProof('พฤติกรรมที่ไหลเข้า', 0, 0),
      'ตรวจว่าท่อขาดตรงไหน (ต้นทางยิงไหม · ปลายทางรับไหม)',
      'ห้ามสรุปว่าตลาดไม่ตอบสนอง ตราบใดที่ยังไม่รู้ว่าท่อทำงาน');
  }
  if (s.firstPartyRows == null || s.firstPartyRows === 0) {
    return v('evidence', 'พฤติกรรมเข้ามาแล้ว แต่ยังไม่กลายเป็นหลักฐานในฐานของเราเอง',
      'เก็บลงตารางของเรา ไม่ใช่พึ่งแดชบอร์ดของแพลตฟอร์มอื่น',
      'ห้ามอ้างตัวเลขของแพลตฟอร์มอื่นว่าเป็นหลักฐานมือหนึ่ง');
  }
  if (s.genomeBranchesComplete < MIN_GENOME_BRANCHES) {
    return v('genome', `จีโนมกรอกครบ ${s.genomeBranchesComplete} กิ่ง (ต้องการอย่างน้อย ${MIN_GENOME_BRANCHES})`,
      'เติมกิ่งที่ค้างอยู่ก่อน — วินิจฉัยจากข้อมูลไม่ครบ = เดาที่ดูเป็นระบบ',
      'ห้ามให้คำแนะนำเชิงกลยุทธ์จากจีโนมที่ยังว่าง');
  }
  if (!s.diagnosisAvailable) {
    return v('diagnosis', 'ข้อมูลพอแล้วแต่ยังไม่ได้วินิจฉัย',
      'เรียกเอนจินวินิจฉัยให้คืนคอขวด 1 ข้อ พร้อมสิ่งที่ห้ามสรุป',
      'ห้ามข้ามไปเสนอสิ่งที่ควรทำ โดยยังไม่รู้ว่าติดตรงไหน');
  }
  if (!s.nextActionReady) {
    return v('nextAction', 'วินิจฉัยแล้วแต่ยังไม่มีงานที่ลงมือได้ภายใน 7 วัน',
      'แปลงคอขวดเป็นงาน 1 ชิ้นที่มีวิธีตรวจว่าสำเร็จ',
      'ห้ามปิดท้ายด้วยคำแนะนำที่เริ่มต้นไม่ได้');
  }
  if (s.humanDecisions === 0) {
    return v('decision', 'มีสิ่งที่ควรทำ แต่ยังไม่มีใครตัดสินใจ',
      'เอาเข้าคิวอนุมัติให้คนกดรับหรือปฏิเสธ พร้อมบันทึกว่าใครกด',
      'ห้ามให้ AI ลงมือแทน — ไม่มีคนรับผิดชอบผล = ไม่ใช่ระบบ');
  }
  if (s.outcomesRecorded === 0) {
    return v('outcome', 'ตัดสินใจและลงมือแล้ว แต่ไม่มีผลลัพธ์ที่วัดไว้',
      'วัดด้วยวิธีเดียวกับก่อนลงมือ แล้วบันทึกตัวเลข',
      'ห้ามตัดสินว่าสำเร็จหรือล้มเหลวจากความรู้สึก');
  }
  if (s.learningsWritten === 0) {
    return v('learning', `มีผลลัพธ์ ${s.outcomesRecorded} รายการ แต่ยังไม่มีบทเรียนที่เขียนปิด`,
      'เขียน 1 บรรทัดต่อผล: รอบหน้าจะทำต่างจากเดิมอย่างไร เพราะอะไร',
      'ห้ามเริ่มรอบใหม่ก่อนปิดบทเรียนของรอบนี้');
  }
  if (s.rulesChangedByOutcome === 0) {
    return v('playbook', 'มีบทเรียนแล้วแต่กฎในระบบยังไม่เคยเปลี่ยนเพราะผลจริง',
      'แก้เกณฑ์/กฎอย่างน้อย 1 ข้อให้สะท้อนบทเรียน แล้วบันทึกว่าเปลี่ยนเพราะผลไหน',
      'ห้ามเรียกเคสที่สะสมไว้เฉย ๆ ว่า "ตำราของเรา"');
  }
  return {
    brokenAt: null,
    because: 'วงจรหมุนครบตั้งแต่พฤติกรรม → หลักฐาน → จีโนม → วินิจฉัย → ลงมือ → คนตัดสิน → ผล → บทเรียน → กฎ',
    nextBestAction: 'หมุนรอบถัดไปด้วยคอขวดใหม่ และเริ่มนับว่ากฎเปลี่ยนเพราะผลจริงกี่ครั้ง',
    mustNotConclude: 'ห้ามสรุปว่ามี moat แล้ว — หมุนครบ 1 รอบคือเงื่อนไขขั้นต่ำ ไม่ใช่หลักฐานของความได้เปรียบ',
    loopCloses: true,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
 * ③ ECO moat — บันไดระบบนิเวศ (skill `platform-ecosystem-moat` ขั้น B)
 *   🔴 ขยับขึ้นได้ตามจำนวนผู้ใช้จริง ไม่ใช่ตามความตั้งใจ (ผูกกับ `moatReadiness`)
 * ══════════════════════════════════════════════════════════════════════════ */

export const ECOSYSTEM_LADDER = [
  { rung: 1, key: 'position', th: 'รู้ว่าเราอยู่ชั้นไหน', ask: 'ตอนนี้เราขาย "ชิ้นส่วน" หรือ "ระบบ/ผลลัพธ์"', needsUsers: 0 },
  { rung: 2, key: 'wrap', th: 'ห่อเป็นระบบ', ask: 'จะห่อให้เป็นโซลูชันครบที่ย้ายแล้วเสียดายได้ยังไง', needsUsers: 0 },
  { rung: 3, key: 'partner', th: 'หาพันธมิตรที่ 1+1>2', ask: 'ใครเสริมเราแล้วลูกค้าได้มากกว่าเดิม', needsUsers: 5 },
  { rung: 4, key: 'standard', th: 'เป็นมาตรฐานให้คนต่อยอด', ask: 'อะไรที่ทำให้คนอื่นมาสร้างบนเรา (API/รูปแบบข้อมูล/ชุมชน)', needsUsers: 30 },
  { rung: 5, key: 'bottleneck', th: 'คุมคอขวด', ask: 'ทรัพยากรหายากของเราคืออะไร จะล็อกก่อนได้ยังไง', needsUsers: 30 },
  { rung: 6, key: 'category', th: 'ตั้งชื่อหมวดใหม่', ask: 'หมวดนี้ชื่ออะไร และเรานิยามมันยังไง', needsUsers: 30 },
] as const;

export type EcoRungKey = typeof ECOSYSTEM_LADDER[number]['key'];

/** 🔴 lock-in ที่ยอมรับได้มีแบบเดียว — ย้ายแล้วเสียดาย ไม่ใช่ย้ายไม่ได้ */
export const ECO_LOCKIN_RULE =
  'lock-in ต้องเป็น "ย้ายแล้วเสียดาย" ไม่ใช่ "ย้ายไม่ได้" — ทุกที่ที่เก็บข้อมูลลูกค้าต้องมีทางพาออก (export) ตั้งแต่วันแรก';

/** ขั้นสูงสุดที่ทำได้จริงวันนี้ · ตรวจไม่ได้ = fail-closed อยู่ขั้น 1 */
export function ecosystemRung(activeUsers: number | null): {
  now: typeof ECOSYSTEM_LADDER[number];
  locked: typeof ECOSYSTEM_LADDER[number][];
  why: string;
} {
  if (activeUsers == null) {
    return {
      now: ECOSYSTEM_LADDER[0],
      locked: ECOSYSTEM_LADDER.slice(1) as unknown as typeof ECOSYSTEM_LADDER[number][],
      why: 'ตรวจจำนวนผู้ใช้จริงไม่ได้ ⇒ อยู่ขั้นต่ำสุดไว้ก่อน (fail-closed)',
    };
  }
  const open = ECOSYSTEM_LADDER.filter((r) => activeUsers >= r.needsUsers);
  const now = open[open.length - 1] ?? ECOSYSTEM_LADDER[0];
  const unlocked = new Set(open.map((r) => r.key));
  return {
    now,
    locked: ECOSYSTEM_LADDER.filter((r) => !unlocked.has(r.key)) as unknown as typeof ECOSYSTEM_LADDER[number][],
    why: `ผู้ใช้จริง ${activeUsers} ราย · ชั้นที่ต้องมีพันธมิตร/ชุมชน เปิดไม่ได้ด้วยความตั้งใจอย่างเดียว ` +
      `(ชุดเดียวกับ moatReadiness: ปลดได้ ${moatReadiness(activeUsers).now.length} จาก ${moatReadiness(activeUsers).now.length + moatReadiness(activeUsers).later.length} ชั้น VRIO)`,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
 * ④ วัวสีม่วง (Purple Cow) — ของที่ปลอดภัยคือของที่มองไม่เห็น
 *   🔴 เราประกาศเองว่า "remarkable" ไม่ได้ — remarkable แปลว่า **มีคนเอาไปเล่าต่อ**
 *      ⇒ หลักฐานเดียวที่นับได้คือการเล่าต่อที่เกิดขึ้นเอง ไม่ใช่คำบรรยายของเรา
 * ══════════════════════════════════════════════════════════════════════════ */

export const PURPLE_COW = {
  principle: 'ของที่ปลอดภัยคือของที่มองไม่เห็น — ของธรรมดาที่ทำดีมาก ก็ยังไม่มีใครเล่าต่อ',
  /** 🔴 ประโยคที่ห้ามพูดเกี่ยวกับตัวเอง */
  mustNotClaim: [
    'เราแตกต่าง',
    'เราไม่เหมือนใคร',
    'ลูกค้าต้องประทับใจแน่นอน',
    'นี่คือวัวสีม่วงของเรา',
  ],
  whyNotClaim:
    'คำว่า remarkable แปลตรงตัวว่า "ควรค่าแก่การเอาไปพูดถึง" ⇒ ผู้ตัดสินคือคนฟัง ไม่ใช่คนพูด ' +
    'เราพูดเองได้แค่ว่า "ตั้งใจให้เล่าต่อเรื่องอะไร" แล้วไปวัดว่ามีใครเล่าจริงไหม',
  /** สัญญาณที่นับเป็นการเล่าต่อได้จริง (ปลอมยากที่สุดอยู่บนสุด) */
  countsAsRetell: [
    'branded search — คนพิมพ์ชื่อเราเองใน Google (ซื้อไม่ได้ ปลอมไม่ได้ และขึ้นช้าเสมอ)',
    'คนทักมาเองโดยเราไม่ได้ยิงหา',
    'มีคนอ้างถึงเราในที่ที่เราไม่ได้โพสต์',
  ],
  /** ของที่ **ไม่ใช่** หลักฐานการเล่าต่อ */
  notRetell: [
    'ยอดไลก์/วิวจากโพสต์ของเราเอง',
    'คนกดเข้าเว็บจากแอดที่เราจ่ายเงิน',
    'คำชมในแชตกับเราเอง',
  ],
} as const;

/** จำนวนการเล่าต่อขั้นต่ำก่อนพูดถึง "แนวโน้ม" 🏷️ POLICY
 *  ต่ำกว่านี้พูดได้แค่ว่า "เกิดขึ้นกี่ครั้ง" ไม่ใช่ "เป็นสัญญาณ" */
export const MIN_RETELLS_FOR_SIGNAL = 10;

export type PurpleCowVerdict = 'unmeasurable' | 'not-yet-found' | 'counted' | 'signal';

export function purpleCowVerdict(retells: number | null, observed: number | null): {
  verdict: PurpleCowVerdict;
  say: string;
} {
  if (retells == null) {
    return { verdict: 'unmeasurable', say: 'ยังวัดการเล่าต่อไม่ได้ ⇒ ห้ามอ้างทั้งว่าโดดเด่นและว่าไม่โดดเด่น' };
  }
  if (retells === 0) {
    return {
      verdict: 'not-yet-found',
      say: zeroIsNotProof('การเล่าต่อที่เกิดเอง', 0, observed ?? 0) +
        ' — ที่ทำได้คือเปลี่ยนสิ่งที่ตั้งใจให้คนเล่า แล้ววัดใหม่',
    };
  }
  if (retells < MIN_RETELLS_FOR_SIGNAL) {
    return {
      verdict: 'counted',
      say: `พบการเล่าต่อ ${retells} ครั้ง — นับได้จริง แต่ยังไม่ถึง ${MIN_RETELLS_FOR_SIGNAL} ` +
        'จึงพูดได้แค่ "เกิดขึ้นแล้ว" ห้ามพูดว่า "เป็นแนวโน้ม"',
    };
  }
  return {
    verdict: 'signal',
    say: `พบการเล่าต่อ ${retells} ครั้ง (≥ ${MIN_RETELLS_FOR_SIGNAL}) — อ่านเป็นสัญญาณได้ ` +
      `แต่ยังต้องมีตัวอย่าง ≥ ${MIN_SAMPLE_FOR_RATE} ก่อนพูดเป็นอัตรา`,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
 * ⑤ 🔴 ลำดับระหว่างสองกรอบ — ข้อที่คนพลาดบ่อยที่สุด
 * ══════════════════════════════════════════════════════════════════════════ */

export const ORDER_RULE = {
  first: 'purple-cow',
  then: 'ecosystem',
  why:
    'ระบบนิเวศต้องมีพันธมิตรและชุมชน ซึ่งเกิดจาก **คนที่อยากเข้ามาเกี่ยวข้องกับเราก่อน** ' +
    'ที่ผู้ใช้จ่ายจริง 0 ราย ยังไม่มีใครอยากต่อยอดกับเรา ⇒ ลงแรงกับพันธมิตรตอนนี้คือลงแรงกับสิ่งที่ยังไม่มีแรงดึง ' +
    'ตรงข้ามกับการทำให้มีคนอยากเล่าต่อ ซึ่งทำได้ตั้งแต่วันนี้ด้วยของที่เรามีอยู่แล้ว',
  /** 🔴 ทั้งสองกรอบไม่ยกเลิกกฎเดิมข้อไหน */
  stillBound: [
    'ห้ามประกาศว่ามี moat ที่ยั่งยืน (MOAT_CLAIM.mustNotClaim)',
    'ห้ามอ้างความต่างโดยไม่ผ่าน assessDifferentiation()',
    'lock-in ต้องเป็น "ย้ายแล้วเสียดาย" เท่านั้น',
  ],
} as const;

/** บล็อกบริบทสำหรับ prompt — ให้ AI ใช้กฎชุดเดียวกับโค้ด */
export function moatLoopBlock(): string {
  return [
    '[วงจรคุณค่า + ECO moat + วัวสีม่วง]',
    `วงจรที่ต้องหมุนครบ: ${VALUE_LOOP.map((s) => s.th).join(' → ')}`,
    'วินิจฉัยต้องคืน "ขั้นที่ขาด" ข้อเดียว พร้อมสิ่งที่ห้ามสรุป',
    `ระบบนิเวศขยับขึ้นตามจำนวนผู้ใช้จริง: ${ECOSYSTEM_LADDER.map((r) => `${r.rung}.${r.th}(${r.needsUsers})`).join(' · ')}`,
    ECO_LOCKIN_RULE,
    `วัวสีม่วง: ${PURPLE_COW.principle} · ${PURPLE_COW.whyNotClaim}`,
    `ห้ามพูดถึงตัวเองว่า: ${PURPLE_COW.mustNotClaim.join(' · ')}`,
    `ลำดับ: ทำ ${ORDER_RULE.first} ก่อน ${ORDER_RULE.then} — ${ORDER_RULE.why}`,
    '0 = "ยังไม่พบ" ไม่ใช่ "ไม่มี" · ตรวจไม่ได้ = อยู่ขั้นต่ำสุดไว้ก่อน',
  ].join('\n');
}
