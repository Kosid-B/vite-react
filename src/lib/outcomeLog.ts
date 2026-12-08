/* outcomeLog — ที่เก็บ "ผลลัพธ์จริง" และ "บทเรียน" ของวงจรคุณค่า (ADR-0021 · 8 ธ.ค. 2569)
 *
 * 🔁 **แก้คำที่เขียนไว้เมื่อวาน**: ADR-0020 + CLAUDE.md เขียนว่าขั้น outcome/learning
 *    "ยังไม่มีที่เก็บจริง" — **ไม่ตรงทั้งหมด** (ledger #115)
 *    ของที่มีอยู่แล้ว: `AppData.businessModel.outcomes` (`BmcOutcome`) เก็บ metric/target/actual/note
 *    และ `genomeFromApp` แปลง `note` → `EvidenceNode.learning` อยู่แล้ว
 *    ⇒ ที่ขาดจริงมี 3 อย่าง ไม่ใช่ "ที่เก็บ":
 *      ① ผลลัพธ์ผูกกับ **ช่อง BMC** ไม่ได้ผูกกับ **การตัดสินใจ** ⇒ ขา `decision → outcome` ของวงจรไม่มีบันทึก
 *      ② ไม่มี **ค่าก่อนลงมือ** ⇒ "ดีขึ้นไหม" ตอบไม่ได้ แม้มี `actual`
 *      ③ `note` เป็นข้อความอิสระ ⇒ ไม่มีอะไรบังคับว่าบทเรียนต้องบอก **รอบหน้าจะทำต่างจากเดิมอย่างไร**
 *
 * 🔴 **รูเดิมที่ใหญ่กว่าเรื่องที่เก็บ**: `confidenceOf()` คืน `validated` ทันทีที่มี outcome + learning
 *    **โดยไม่ดู sampleSize เลย** ⇒ ผลจากตัวอย่าง 1 ราย + โน้ตหนึ่งบรรทัด = "พิสูจน์แล้ว"
 *    ซึ่งขัดกฎของโปรเจกต์เอง (`MIN_SAMPLE_FOR_RATE` · positioningEngine ข้อ LOW SAMPLE)
 *    ⇒ ไฟล์นี้เป็น **ประตูเดียว** ที่แปลงหลักฐานเป็น "พูดได้แค่ไหน" (`recordLevel`)
 *      · `confidenceOf` ตอบแค่ "ช่องกรอกครบไหม" — ห้ามเอาไปรายงานผู้ใช้ตรง ๆ
 *      · เทสต์ล็อกว่ามีแค่ 2 ไฟล์ที่เรียก `confidenceOf` ได้ (ไฟล์นี้ + innovationEngine)
 *
 * 🔒 ไม่แตะ schema · เก็บใน `AppData.outcomeLog` (`workspace_state`) เหมือน `innovation`/`processRegister`
 *    เหตุผลที่ยังไม่ทำตาราง: `moatReadiness` ล็อก Benchmark ไว้ที่ผู้ใช้ 30 ราย · วันนี้จ่ายจริง 0 ราย
 *    ⇒ ของแพงที่ต้อง retrofit คือ **รูปร่างข้อมูล** ไม่ใช่ตาราง ⇒ ตรึงรูปร่างวันนี้ ย้ายลงตารางเป็นงานกลไกทีหลัง
 *
 * pure ทั้งไฟล์ · ไม่มี side effect
 */

import { confidenceOf, type EvidenceNode } from './evidenceGraph';
import { MIN_SAMPLE_FOR_RATE, zeroIsNotProof, type ThresholdStatus } from './decisionRules';

/** ข้ออ้างนับได้ (observed count) ยืนยันได้ทันที · ข้ออ้างเป็นอัตรา (inferred rate) ต้องมีตัวอย่างพอ
 *  — กฎเดียวกับ `decisionRules` ไม่ได้ตั้งใหม่ */
export type ClaimKind = 'count' | 'rate';

export interface Learning {
  /** สรุปว่าเกิดอะไรขึ้น */
  summary: string;
  /** 🔴 รอบหน้าจะทำต่างจากเดิมอย่างไร — ไม่มีข้อนี้ ไม่ใช่บทเรียน */
  nextTime: string;
  at: string;
}

export interface OutcomeRecord {
  id: string;
  /** การตัดสินใจที่ทำให้เกิดงานนี้ — ขา `decision → outcome` ของวงจร */
  decision: string;
  decidedBy: 'owner' | 'board' | 'unknown';
  decidedAt: string;
  claim: string;
  hypothesis: string;
  /** วัดด้วยวิธีไหน — ต้องเป็นวิธีเดียวกันทั้งก่อนและหลัง */
  method: string;
  claimKind: ClaimKind;
  /** ค่าก่อนลงมือ — `null`/ไม่มี = เทียบไม่ได้ (ไม่ใช่ศูนย์) */
  baseline?: number | null;
  /** ค่าหลังลงมือ วัดด้วย `method` เดียวกัน */
  after?: number | null;
  sampleSize?: number | null;
  learning?: Learning;
  /** กฎ/เกณฑ์ในระบบที่เปลี่ยนเพราะผลนี้ — ขั้น `playbook` ของวงจร */
  ruleChanged?: { what: string; at: string };
  updatedAt: string;
}

export interface OutcomeLogState {
  records: OutcomeRecord[];
}

export const OUTCOME_THRESHOLD_STATUS: Record<string, ThresholdStatus> = {
  MIN_SAMPLE_FOR_RATE: 'policy',
};

/* ── ① สิ่งที่ยังไม่ครบ — blocker ไม่ใช่คำเตือน ───────────────────────── */

export interface OutcomeIssue {
  code: 'NO_BASELINE' | 'NO_AFTER' | 'LEARNING_WITHOUT_NEXT' | 'RATE_WITHOUT_SAMPLE' | 'RULE_WITHOUT_LEARNING';
  say: string;
}

export function outcomeIssues(r: OutcomeRecord): OutcomeIssue[] {
  const out: OutcomeIssue[] = [];
  if (r.baseline == null) {
    out.push({ code: 'NO_BASELINE', say: 'ไม่มีค่าก่อนลงมือ ⇒ บอกได้แค่ "ค่าตอนนี้เท่าไร" ไม่ใช่ "ดีขึ้นไหม"' });
  }
  if (r.after == null) {
    out.push({ code: 'NO_AFTER', say: 'ยังไม่ได้วัดหลังลงมือด้วยวิธีเดียวกัน ⇒ ยังไม่มีผลลัพธ์' });
  }
  if (r.learning && !r.learning.nextTime.trim()) {
    out.push({ code: 'LEARNING_WITHOUT_NEXT', say: 'บทเรียนต้องบอกว่ารอบหน้าจะทำต่างจากเดิมอย่างไร — สรุปเฉย ๆ ไม่นับ' });
  }
  if (r.claimKind === 'rate' && (r.sampleSize == null || r.sampleSize < MIN_SAMPLE_FOR_RATE)) {
    out.push({
      code: 'RATE_WITHOUT_SAMPLE',
      say: `ข้ออ้างเป็นอัตรา แต่ตัวอย่าง ${r.sampleSize ?? 'ไม่ทราบ'} < ${MIN_SAMPLE_FOR_RATE} ⇒ พูดเป็นจำนวนได้ พูดเป็นอัตราไม่ได้`,
    });
  }
  if (r.ruleChanged && !r.learning) {
    out.push({ code: 'RULE_WITHOUT_LEARNING', say: 'เปลี่ยนกฎโดยไม่มีบทเรียนที่เขียนปิด = เปลี่ยนเพราะความเห็น ไม่ใช่เพราะผล' });
  }
  return out;
}

/* ── ② ส่วนต่างที่วัดได้จริง ───────────────────────────────────────────── */

/** `null` = เทียบไม่ได้ (ขาดค่าก่อนหรือหลัง) — ห้ามอ่านเป็น 0 */
export function measuredChange(r: OutcomeRecord): number | null {
  if (r.baseline == null || r.after == null) return null;
  return r.after - r.baseline;
}

/** ประโยคที่ปลอดภัยสำหรับรายงานผล — ศูนย์ต้องพูดแบบศูนย์ */
export function sayOutcome(r: OutcomeRecord): string {
  const d = measuredChange(r);
  if (d == null) return `${r.method}: เทียบไม่ได้ เพราะยังไม่มีค่า${r.baseline == null ? 'ก่อน' : 'หลัง'}ลงมือ`;
  if (r.after === 0) return zeroIsNotProof(r.method, 0, r.sampleSize ?? 0);
  const dir = d > 0 ? 'เพิ่มขึ้น' : d < 0 ? 'ลดลง' : 'เท่าเดิม';
  return `${r.method}: ${r.baseline} → ${r.after} (${dir} ${Math.abs(d)})`;
}

/* ── ③ ประตูเดียวที่ตอบว่า "พูดได้แค่ไหน" ─────────────────────────────── */

export type OutcomeLevel = 'hypothesis' | 'research' | 'observed' | 'validated';

export interface LevelVerdict {
  level: OutcomeLevel;
  why: string;
  /** ข้อที่ห้ามพูดที่ระดับนี้ */
  mustNot: string;
}

/** 🔴 ใช้ตัวนี้เสมอเวลารายงานผู้ใช้ · ห้ามเรียก `confidenceOf` ตรง (เทสต์บังคับ)
 *  เพดาน: ไม่มีค่าก่อนลงมือ หรือ อัตราที่ตัวอย่างไม่ถึงเกณฑ์ ⇒ สูงสุดได้แค่ `observed` */
export function recordLevel(r: OutcomeRecord): LevelVerdict {
  const node: EvidenceNode = {
    claim: r.claim,
    hypothesis: r.hypothesis,
    method: r.method,
    observed: r.after != null ? `${r.method} = ${r.after}` : undefined,
    outcome: measuredChange(r) != null ? sayOutcome(r) : undefined,
    learning: r.learning && r.learning.nextTime.trim() ? r.learning.summary : undefined,
    sampleSize: r.sampleSize,
  };
  const raw = confidenceOf(node);

  const capped = (why: string): LevelVerdict => ({
    level: raw === 'validated' ? 'observed' : raw,
    why,
    mustNot: 'ห้ามพูดว่าพิสูจน์แล้ว · ห้ามเอาไปตั้งเป็นเกณฑ์ของระบบ',
  });

  if (r.baseline == null) return capped('ไม่มีค่าก่อนลงมือ ⇒ เพดานอยู่ที่ "สังเกตได้" เท่านั้น');
  if (r.claimKind === 'rate' && (r.sampleSize == null || r.sampleSize < MIN_SAMPLE_FOR_RATE)) {
    return capped(`ข้ออ้างเป็นอัตราแต่ตัวอย่างไม่ถึง ${MIN_SAMPLE_FOR_RATE} ⇒ เพดานอยู่ที่ "สังเกตได้"`);
  }
  if (raw === 'validated') {
    return {
      level: 'validated',
      why: 'มีค่าก่อน-หลังด้วยวิธีเดียวกัน · มีบทเรียนที่บอกว่ารอบหน้าจะทำต่างจากเดิมอย่างไร' +
        (r.claimKind === 'rate' ? ` · ตัวอย่าง ${r.sampleSize} ถึงเกณฑ์` : ' · เป็นจำนวนที่นับได้'),
      mustNot: 'ห้ามขยายผลไปยังกลุ่มที่ไม่ได้วัด · ผลหนึ่งรอบยังไม่ใช่กฎถาวร',
    };
  }
  return {
    level: raw,
    why: raw === 'observed' ? 'วัดหลังลงมือแล้ว แต่ยังไม่มีบทเรียนที่เขียนปิด'
      : raw === 'research' ? 'มีสมมติฐานและวิธีวัด แต่ยังไม่มีผล'
      : 'ยังเป็นข้ออ้างเปล่า',
    mustNot: 'ห้ามพูดว่าพิสูจน์แล้ว · ห้ามเอาไปตั้งเป็นเกณฑ์ของระบบ',
  };
}

/* ── ④ ตัวแก้ข้อมูล (pure) ──────────────────────────────────────────────── */

const listOf = (s?: OutcomeLogState): OutcomeRecord[] => s?.records ?? [];

export function addRecord(s: OutcomeLogState | undefined, r: OutcomeRecord): OutcomeLogState {
  return { records: [...listOf(s), r] };
}

/** ปิดบทเรียน — `nextTime` ว่าง = ปฏิเสธ (คืนของเดิม) เพราะบทเรียนที่ไม่เปลี่ยนอะไรไม่ใช่บทเรียน */
export function closeLearning(
  s: OutcomeLogState | undefined, id: string, learning: Learning,
): OutcomeLogState {
  if (!learning.nextTime.trim() || !learning.summary.trim()) return { records: listOf(s) };
  return {
    records: listOf(s).map((r) => (r.id === id ? { ...r, learning, updatedAt: learning.at } : r)),
  };
}

/** บันทึกว่ากฎไหนเปลี่ยนเพราะผลนี้ — ต้องมีบทเรียนก่อน ไม่งั้นปฏิเสธ */
export function noteRuleChange(
  s: OutcomeLogState | undefined, id: string, what: string, at: string,
): OutcomeLogState {
  const records = listOf(s).map((r) => {
    if (r.id !== id) return r;
    if (!r.learning || !what.trim()) return r;
    return { ...r, ruleChanged: { what, at }, updatedAt: at };
  });
  return { records };
}

/* ── ⑤ สรุปสำหรับวงจร ──────────────────────────────────────────────────── */

export interface OutcomeLogSummary {
  /** ผลลัพธ์ที่วัดได้จริง (มีทั้งค่าก่อนและหลัง) — ไม่นับรายการที่เปิดค้าง */
  measured: number;
  /** บทเรียนที่เขียนปิดครบ (มี nextTime) */
  learnings: number;
  /** กฎที่เปลี่ยนเพราะผลจริง */
  rulesChanged: number;
  /** รายการที่ขึ้นถึง validated ตามประตูนี้ (ไม่ใช่ตาม confidenceOf ดิบ) */
  validated: number;
}

export function outcomeLogSummary(s?: OutcomeLogState): OutcomeLogSummary {
  const rs = listOf(s);
  return {
    measured: rs.filter((r) => measuredChange(r) != null).length,
    learnings: rs.filter((r) => r.learning && r.learning.nextTime.trim()).length,
    rulesChanged: rs.filter((r) => r.ruleChanged && r.learning).length,
    validated: rs.filter((r) => recordLevel(r).level === 'validated').length,
  };
}

/* ── ⑥ พาข้อมูลออก — lock-in ต้องเป็น "ย้ายแล้วเสียดาย" ไม่ใช่ "ย้ายไม่ได้" ──
 * (`ECO_LOCKIN_RULE` ใน `moatLoop.ts` · มีตั้งแต่วันแรกเหมือน `processRegister`/`innovation`) */

const csvCell = (v: unknown): string => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function outcomeCsv(s?: OutcomeLogState): string {
  const head = [
    'การตัดสินใจ', 'ใครตัดสิน', 'วันที่ตัดสิน', 'ข้ออ้าง', 'สมมติฐาน', 'วิธีวัด',
    'ชนิดข้ออ้าง', 'ค่าก่อน', 'ค่าหลัง', 'ส่วนต่าง', 'ตัวอย่าง',
    'บทเรียน', 'รอบหน้าจะทำต่างจากเดิม', 'กฎที่เปลี่ยน', 'พูดได้แค่ไหน', 'ยังขาด',
  ];
  const rows = listOf(s).map((r) => [
    r.decision, r.decidedBy, r.decidedAt, r.claim, r.hypothesis, r.method,
    r.claimKind === 'rate' ? 'อัตรา' : 'จำนวนนับ',
    r.baseline ?? 'ไม่มี', r.after ?? 'ยังไม่วัด',
    measuredChange(r) ?? 'เทียบไม่ได้', r.sampleSize ?? 'ไม่ทราบ',
    r.learning?.summary ?? '', r.learning?.nextTime ?? '', r.ruleChanged?.what ?? '',
    recordLevel(r).level,
    outcomeIssues(r).map((i) => i.code).join(' + '),
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

export function outcomeJson(s: OutcomeLogState | undefined, at: string): string {
  return JSON.stringify({
    exportedAt: at,
    summary: outcomeLogSummary(s),
    /** 🔴 ติดระดับที่ "ประตู" ตัดสินไปด้วย — ไฟล์ที่ส่งออกต้องพูดเรื่องความแน่นอนตรงกับในแอป */
    records: listOf(s).map((r) => ({ ...r, level: recordLevel(r), issues: outcomeIssues(r) })),
  }, null, 2);
}
