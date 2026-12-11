/* valueLoopView — แปลง LoopState/LoopVerdict เป็นสิ่งที่วาดบนหน้าจอได้ (11 ธ.ค. 2569)
 *
 * 🔴 ทำไมต้องมี: `moatLoop.loopBreak()` + `loopStateFromApp()` มีอยู่แล้วและถูกต้อง
 *    แต่ CLAUDE.md เขียนไว้เองว่า **"ยังไม่มี UI ⇒ ห้ามพูดว่าระบบวินิจฉัยวงจรให้ผู้ใช้แล้ว"**
 *    ไฟล์นี้คือชั้นที่ขาด — pure ทั้งไฟล์ ⇒ ทดสอบได้โดยไม่ต้องมีเบราว์เซอร์
 *
 * 🔴 ห้ามคิด "คะแนนรวมของวงจร" แม้แต่ตัวเดียว
 *    บทเรียนเดียวกับ `brandVisibility.MAX_BLIND_RATIO`: คะแนนที่เฉลี่ยช่องว่างเข้าไปด้วย
 *    คือตัวเลขที่อันตรายที่สุด ⇒ คืนเป็น **สามจำนวนแยกกัน** (ครบ / ค้าง / ตรวจไม่ได้)
 *
 * 🔴 `unknown` ≠ `pending` ≠ `stuck` (zeroIsNotProof)
 *    unknown = วัดไม่ได้จากที่นี่ · stuck = วัดได้แล้วและยังไม่ถึงเกณฑ์ · pending = ยังไม่ถึงคิว
 */

import { VALUE_LOOP, loopBreak, type LoopKey, type LoopState, type LoopVerdict } from './moatLoop';
import { GENOME_BRANCHES } from './businessGenome';

export type StepStatus = 'done' | 'stuck' | 'unknown' | 'pending';

export interface LoopStepView {
  key: LoopKey;
  th: string;
  status: StepStatus;
  /** ไอคอนกำกับสถานะ — สถานะต้องไม่สื่อด้วยสีเพียงอย่างเดียว */
  mark: '✓' | '!' | '?' | '·';
  /** คำอ่านสำหรับ screen reader และสำหรับมุมมองตาราง */
  statusLabel: string;
}

export interface AccumulatedTile {
  key: 'genome' | 'outcomes' | 'learnings' | 'rules';
  th: string;
  value: number;
  /** เพดานที่มีความหมาย — ไม่มี = ตัวนับเปล่า ห้ามแปลงเป็นเปอร์เซ็นต์ */
  of: number | null;
  /** หน้าที่ข้อมูลนี้อยู่ — ต้องกดไปถึงของจริงได้ ไม่ใช่ตัวเลขลอย */
  goto: 'bmc' | 'boardroom' | 'innovation';
}

export interface LoopView {
  steps: LoopStepView[];
  verdict: LoopVerdict;
  tiles: AccumulatedTile[];
  /** สามจำนวนแยกกัน — ห้ามรวมเป็นคะแนนเดียว */
  counts: { done: number; stuck: number; unknown: number; pending: number };
  /** ขั้นที่วัดไม่ได้จากหน้านี้ (ข้อมูลอยู่ฝั่งเซิร์ฟเวอร์) */
  unmeasurableHere: LoopKey[];
}

const LABEL: Record<StepStatus, string> = {
  done: 'ครบแล้ว',
  stuck: 'ค้างอยู่ที่ขั้นนี้',
  unknown: 'ตรวจไม่ได้จากหน้านี้',
  pending: 'ยังไม่ถึงขั้นนี้',
};

const MARK: Record<StepStatus, LoopStepView['mark']> = {
  done: '✓', stuck: '!', unknown: '?', pending: '·',
};

/** ขั้นที่ข้อมูลไม่ได้อยู่ใน AppData — ไม่ส่งตัวเลขเข้ามา = ตรวจไม่ได้ ไม่ใช่ศูนย์ */
export function unmeasurableSteps(s: LoopState): LoopKey[] {
  const out: LoopKey[] = [];
  if (s.behaviorEvents == null) out.push('behavior');
  if (s.firstPartyRows == null) out.push('evidence');
  return out;
}

export function loopView(s: LoopState): LoopView {
  const verdict = loopBreak(s);
  const blind = unmeasurableSteps(s);
  const brokenIdx = verdict.brokenAt
    ? VALUE_LOOP.findIndex((x) => x.key === verdict.brokenAt)
    : VALUE_LOOP.length;

  const steps: LoopStepView[] = VALUE_LOOP.map((step, i) => {
    let status: StepStatus;
    if (blind.includes(step.key)) status = 'unknown';
    else if (i < brokenIdx) status = 'done';
    else if (i === brokenIdx) status = 'stuck';
    else status = 'pending';
    return { key: step.key, th: step.th, status, mark: MARK[status], statusLabel: LABEL[status] };
  });

  const counts = {
    done: steps.filter((x) => x.status === 'done').length,
    stuck: steps.filter((x) => x.status === 'stuck').length,
    unknown: steps.filter((x) => x.status === 'unknown').length,
    pending: steps.filter((x) => x.status === 'pending').length,
  };

  const tiles: AccumulatedTile[] = [
    { key: 'genome', th: 'กิ่งจีโนมที่กรอกครบ', value: s.genomeBranchesComplete, of: GENOME_BRANCHES.length, goto: 'bmc' },
    { key: 'outcomes', th: 'ผลลัพธ์ที่บันทึกไว้', value: s.outcomesRecorded, of: null, goto: 'boardroom' },
    { key: 'learnings', th: 'บทเรียนที่ปิดแล้ว', value: s.learningsWritten, of: null, goto: 'boardroom' },
    { key: 'rules', th: 'กฎที่เปลี่ยนเพราะผลจริง', value: s.rulesChangedByOutcome, of: null, goto: 'innovation' },
  ];

  return { steps, verdict, tiles, counts, unmeasurableHere: blind };
}

/** ประโยคเดียวที่บอกว่าของที่สะสมไว้ "ย้ายออกได้" — ECO_LOCKIN_RULE: ย้ายแล้วเสียดาย ห้ามย้ายไม่ได้ */
export const EXPORT_NOTE = 'ข้อมูลทุกช่องนี้ส่งออกเป็น CSV/JSON ได้จากหน้าที่มันอยู่';
