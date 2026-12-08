import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  outcomeIssues, measuredChange, sayOutcome, recordLevel, outcomeCsv, outcomeJson,
  addRecord, closeLearning, noteRuleChange, outcomeLogSummary,
  OUTCOME_THRESHOLD_STATUS, type OutcomeRecord, type OutcomeLogState,
} from '../outcomeLog';
import { confidenceOf } from '../evidenceGraph';
import { MIN_SAMPLE_FOR_RATE } from '../decisionRules';
import { loopStateFromApp, genomeBranchesComplete, bmcOutcomesWithActual } from '../loopStateFromApp';
import { loopBreak, MIN_GENOME_BRANCHES } from '../moatLoop';
import { DEFAULT_DATA } from '../../data';
import type { AppData } from '../../types';

const SRC = resolve(__dirname, '../');

/** ผลลัพธ์ที่ครบที่สุด: เป็นจำนวนนับ · มีค่าก่อน-หลัง · มีบทเรียนที่บอกรอบหน้า */
const FULL: OutcomeRecord = {
  id: 'o1',
  decision: 'ลงคลิปเรื่องต้นทุน 5 ชิ้น',
  decidedBy: 'owner',
  decidedAt: '2026-12-01T00:00:00Z',
  claim: 'คลิปเรื่องต้นทุนพาคนมาถึงเครื่องคำนวณได้',
  hypothesis: 'คนกรอกเครื่องคำนวณจะเพิ่มขึ้น',
  method: 'จำนวนคนกรอกเครื่องคำนวณ',
  claimKind: 'count',
  baseline: 1,
  after: 4,
  sampleSize: 4,
  learning: { summary: 'คลิปที่พูดถึงตัวเลขของเขาเองได้ผลกว่า', nextTime: 'เลิกขึ้นต้นด้วยชื่อฟีเจอร์', at: '2026-12-05T00:00:00Z' },
  updatedAt: '2026-12-05T00:00:00Z',
};

describe('outcomeLog — ประตูเดียวที่ตอบว่า "พูดได้แค่ไหน"', () => {
  it('ครบทุกช่อง + เป็นจำนวนนับ = validated ได้ และต้องบอกข้อที่ยังห้ามพูด', () => {
    const v = recordLevel(FULL);
    expect(v.level).toBe('validated');
    expect(v.mustNot).toContain('ห้ามขยายผลไปยังกลุ่มที่ไม่ได้วัด');
  });

  it('🔴 ไม่มีค่าก่อนลงมือ = เพดานอยู่ที่ observed (เทียบไม่ได้ ก็สรุปไม่ได้)', () => {
    const v = recordLevel({ ...FULL, baseline: null });
    expect(v.level).toBe('observed');
    expect(v.why).toContain('ไม่มีค่าก่อนลงมือ');
  });

  it('🔴 ข้ออ้างเป็นอัตราแต่ตัวอย่างไม่ถึงเกณฑ์ = เพดาน observed', () => {
    const v = recordLevel({ ...FULL, claimKind: 'rate', sampleSize: MIN_SAMPLE_FOR_RATE - 1 });
    expect(v.level).toBe('observed');
    expect(v.why).toContain(String(MIN_SAMPLE_FOR_RATE));
  });

  it('อัตราที่ตัวอย่างถึงเกณฑ์ = validated ได้', () => {
    expect(recordLevel({ ...FULL, claimKind: 'rate', sampleSize: MIN_SAMPLE_FOR_RATE }).level).toBe('validated');
  });

  it('🔴 รูที่ไฟล์นี้ปิด — `confidenceOf` ดิบ ให้ validated ทั้งที่ยังเทียบไม่ได้', () => {
    const noBaseline = { ...FULL, baseline: null };
    // ของเดิมมองแค่ว่า "ช่องกรอกครบไหม" ⇒ ตัวอย่าง 1 ราย + โน้ตบรรทัดเดียว = พิสูจน์แล้ว
    expect(confidenceOf({
      claim: noBaseline.claim, hypothesis: noBaseline.hypothesis, method: noBaseline.method,
      observed: 'x', outcome: 'y', learning: 'z', sampleSize: 1,
    })).toBe('validated');
    // ประตูนี้ต้องเข้มกว่า
    expect(recordLevel(noBaseline).level).not.toBe('validated');
  });

  it('บทเรียนที่ไม่บอกว่ารอบหน้าจะทำต่างจากเดิม ไม่นับเป็นบทเรียน', () => {
    const r = { ...FULL, learning: { summary: 'ได้ผลดี', nextTime: '   ', at: 'x' } };
    expect(recordLevel(r).level).toBe('observed');
    expect(outcomeIssues(r).map((i) => i.code)).toContain('LEARNING_WITHOUT_NEXT');
  });

  it('สิ่งที่ยังไม่ครบต้องชี้ได้เป็นรหัส ไม่ใช่คำบ่น', () => {
    expect(outcomeIssues({ ...FULL, baseline: null, after: null }).map((i) => i.code))
      .toEqual(['NO_BASELINE', 'NO_AFTER']);
    expect(outcomeIssues({ ...FULL, claimKind: 'rate', sampleSize: 3 }).map((i) => i.code))
      .toContain('RATE_WITHOUT_SAMPLE');
    expect(outcomeIssues({ ...FULL, learning: undefined, ruleChanged: { what: 'ลดเกณฑ์', at: 'x' } })
      .map((i) => i.code)).toContain('RULE_WITHOUT_LEARNING');
    expect(outcomeIssues(FULL)).toEqual([]);
  });

  it('🔴 เทียบไม่ได้ ต้องเป็น null ห้ามเป็น 0', () => {
    expect(measuredChange({ ...FULL, baseline: null })).toBeNull();
    expect(measuredChange({ ...FULL, after: null })).toBeNull();
    expect(measuredChange(FULL)).toBe(3);
  });

  it('🔴 ผลเป็นศูนย์ ต้องพูดว่า "ยังไม่พบ" ไม่ใช่ "ไม่มี"', () => {
    expect(sayOutcome({ ...FULL, after: 0 })).toContain('ยังไม่พบ');
    expect(sayOutcome({ ...FULL, baseline: null })).toContain('เทียบไม่ได้');
    expect(sayOutcome(FULL)).toContain('เพิ่มขึ้น 3');
  });

  it('🏷️ เกณฑ์เป็น policy/hypothesis เท่านั้น', () => {
    for (const v of Object.values(OUTCOME_THRESHOLD_STATUS)) expect(['policy', 'hypothesis']).toContain(v);
  });
});

describe('outcomeLog — ตัวแก้ข้อมูลต้องปฏิเสธของที่ไม่ครบ ไม่ใช่รับไว้เงียบ ๆ', () => {
  const base: OutcomeLogState = addRecord(undefined, { ...FULL, learning: undefined });

  it('ปิดบทเรียนโดยไม่บอกว่ารอบหน้าทำอะไร = ไม่บันทึก', () => {
    const after = closeLearning(base, 'o1', { summary: 'ดีขึ้น', nextTime: '', at: 'x' });
    expect(after.records[0].learning).toBeUndefined();
  });

  it('ปิดบทเรียนครบ = บันทึกและเลื่อนชั้นได้', () => {
    const after = closeLearning(base, 'o1', { summary: 'ดีขึ้น', nextTime: 'ทำสั้นลง', at: 'x' });
    expect(after.records[0].learning?.nextTime).toBe('ทำสั้นลง');
    expect(recordLevel(after.records[0]).level).toBe('validated');
  });

  it('🔴 เปลี่ยนกฎก่อนมีบทเรียน = ไม่บันทึก (เปลี่ยนเพราะความเห็น ไม่ใช่เพราะผล)', () => {
    expect(noteRuleChange(base, 'o1', 'ลดเกณฑ์ลง', 'x').records[0].ruleChanged).toBeUndefined();
    const withL = closeLearning(base, 'o1', { summary: 'a', nextTime: 'b', at: 'x' });
    expect(noteRuleChange(withL, 'o1', 'ปรับเกณฑ์คลิป', 'x').records[0].ruleChanged?.what).toBe('ปรับเกณฑ์คลิป');
  });

  it('สรุปต้องนับจากประตูนี้ ไม่ใช่จาก confidenceOf ดิบ', () => {
    const s = addRecord(addRecord(undefined, FULL), { ...FULL, id: 'o2', baseline: null });
    expect(outcomeLogSummary(s)).toEqual({ measured: 1, learnings: 2, rulesChanged: 0, validated: 1 });
    expect(outcomeLogSummary(undefined)).toEqual({ measured: 0, learnings: 0, rulesChanged: 0, validated: 0 });
  });
});

/** เหลือแต่โค้ดที่เครื่องรันจริง — ตัดคอมเมนต์และเนื้อในสตริงออกก่อน
 *  🔴 รอบแรกเขียนแบบจับสตริงตรง ๆ แล้วได้ **ผลบวกปลอม 2 ไฟล์** จากคอมเมนต์ของตัวเอง
 *     (บทเรียนเดียวกับ `ownershipBoundary.test.ts`: ด่านต้องอ่านโค้ด ไม่ใช่อ่านเอกสาร) */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``');
}

describe('🔴 ด่านกันเลี่ยงประตู — ห้ามไฟล์อื่นเรียก confidenceOf ตรง', () => {
  /** 🔴 ต้องสแกน **ทั้ง 3 โฟลเดอร์** — ด่านรอบแรกดูแค่ `src/lib` ⇒ หน้าจอใน
   *  `components`/`pages` เรียกตรงเพื่อเลี่ยงเพดานได้ฟรี (ช่องที่แผงใหม่เปิดขึ้นมาเอง) */
  const DIRS = ['', '../components', '../pages'].map((x) => resolve(SRC, x));
  const CALLERS = (extra: string[] = []) => {
    const allow = new Set(['outcomeLog.ts', 'innovationEngine.ts', 'evidenceGraph.ts', 'businessGenome.ts', ...extra]);
    return DIRS.flatMap((dir) =>
      readdirSync(dir)
        .filter((f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !allow.has(f))
        .filter((f) => /\bconfidenceOf\s*\(/.test(codeOnly(readFileSync(resolve(dir, f), 'utf8')))));
  };

  it('มีได้แค่ outcomeLog.ts (ประตู) + innovationEngine.ts (เช็กว่ายังเป็นข้ออ้างเปล่าไหม)', () => {
    const offenders = CALLERS();
    expect(offenders, `ไฟล์เหล่านี้เรียก confidenceOf ตรง ⇒ เลี่ยงเพดานตัวอย่าง: ${offenders.join(', ')}`).toEqual([]);
  });

  it('ด่านยังจับของจริงได้ — ไม่ได้ยกเลิกไปเพราะตัดคอมเมนต์ (เทสต์สังเคราะห์)', () => {
    expect(/\bconfidenceOf\s*\(/.test(codeOnly('const x = confidenceOf(n);'))).toBe(true);
    expect(/\bconfidenceOf\s*\(/.test(codeOnly('// เพราะ confidenceOf() ใช้ช่องนี้'))).toBe(false);
    expect(/\bconfidenceOf\s*\(/.test(codeOnly("const s = 'confidenceOf (ต้องมี outcome)';"))).toBe(false);
    expect(/\bconfidenceOf\s*\(/.test(codeOnly('/* confidenceOf(x) */'))).toBe(false);
  });
});

describe('loopStateFromApp — เอนจินต้องได้รับข้อมูลจริง ไม่ใช่เขียนไว้เฉย ๆ', () => {
  const d = DEFAULT_DATA as AppData;

  it('🔴 ไม่ส่งตัวเลขฝั่งเซิร์ฟเวอร์ = วงจรค้างที่ขั้นแรกแบบ "ตรวจไม่ได้" (fail-closed)', () => {
    const v = loopBreak(loopStateFromApp(d));
    expect(v.brokenAt).toBe('behavior');
    expect(v.because).toContain('ตรวจไม่ได้');
  });

  it('มีพฤติกรรมแต่ไม่มีหลักฐานมือหนึ่ง = ค้างที่ evidence', () => {
    expect(loopBreak(loopStateFromApp(d, { behaviorEvents: 51, firstPartyRows: 0 })).brokenAt).toBe('evidence');
  });

  it('นับกิ่งจีโนมจากของที่กรอกไว้แล้วจริง (ไม่ถามซ้ำ) และไม่เกินจำนวนกิ่งที่มี', () => {
    const n = genomeBranchesComplete(d);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(n).toBeLessThanOrEqual(8);
  });

  it('🔴 BmcOutcome นับเป็น "ผลลัพธ์" ได้ แต่พาไปถึง "บทเรียน" ไม่ได้ ⇒ วงจรค้างที่ learning', () => {
    const withBmc: AppData = {
      ...d,
      actions: [{ done: false, title: 'ลงคลิป', desc: '', priority: 1 }],
      boardRoom: { decisions: [{ itemId: 'x', status: 'approved', at: 'x' }] },
      businessModel: {
        ...d.businessModel,
        outcomes: [{ id: 'b1', block: 'value', metric: 'คนกรอก', target: 10, actual: 4, note: 'ดีขึ้น', updatedAt: 'x' }],
      },
    } as AppData;
    expect(bmcOutcomesWithActual(withBmc)).toBe(1);
    const st = loopStateFromApp(withBmc, { behaviorEvents: 51, firstPartyRows: 469 });
    st.genomeBranchesComplete = MIN_GENOME_BRANCHES; // ข้ามขั้นจีโนมเพื่อตรวจขั้นถัดไป
    st.diagnosisAvailable = true;
    expect(st.outcomesRecorded).toBe(1);
    expect(st.learningsWritten).toBe(0);
    expect(loopBreak(st).brokenAt).toBe('learning');
  });

  it('ใส่ outcomeLog ที่ครบ + กฎเปลี่ยนเพราะผล ⇒ วงจรหมุนครบรอบ', () => {
    const full: AppData = {
      ...d,
      actions: [{ done: false, title: 'ลงคลิป', desc: '', priority: 1 }],
      boardRoom: { decisions: [{ itemId: 'x', status: 'approved', at: 'x' }] },
      outcomeLog: { records: [{ ...FULL, ruleChanged: { what: 'ปรับเกณฑ์คลิป', at: 'x' } }] },
    } as AppData;
    const st = loopStateFromApp(full, { behaviorEvents: 51, firstPartyRows: 469 });
    st.genomeBranchesComplete = MIN_GENOME_BRANCHES;
    st.diagnosisAvailable = true;
    const v = loopBreak(st);
    expect(v.brokenAt).toBeNull();
    expect(v.loopCloses).toBe(true);
  });

  it('งานปิดหมดแล้ว = ยังไม่มีสิ่งที่ลงมือได้ ⇒ ค้างที่ nextAction', () => {
    const noOpen: AppData = { ...d, actions: (d.actions ?? []).map((a) => ({ ...a, done: true })) };
    const st = loopStateFromApp(noOpen, { behaviorEvents: 51, firstPartyRows: 469 });
    st.genomeBranchesComplete = MIN_GENOME_BRANCHES;
    st.diagnosisAvailable = true;
    expect(loopBreak(st).brokenAt).toBe('nextAction');
  });
});

describe('OutcomeLogPanel — สัญญาของหน้าจอ (อ่านไฟล์จริง ไม่ใช่เชื่อว่าเขียนไว้)', () => {
  const PANEL = readFileSync(resolve(SRC, '../components/OutcomeLogPanel.tsx'), 'utf8');
  const BOARD = readFileSync(resolve(SRC, '../pages/BoardRoom.tsx'), 'utf8');

  it('🔴 ต้องถูก render จริงในหน้าห้องบอร์ด — คอมโพเนนต์ที่ไม่มีใครเรียก = ยังไม่เสร็จ', () => {
    expect(BOARD).toContain("import OutcomeLogPanel from '../components/OutcomeLogPanel'");
    expect(BOARD).toMatch(/<OutcomeLogPanel\s+data=\{data\}\s+onUpdate=\{onUpdate\}/);
  });

  it('ป้ายความแน่นอนมาจาก recordLevel() เท่านั้น — ห้ามหน้าจอคำนวณชั้นเอง', () => {
    expect(PANEL).toContain('recordLevel');
    expect(codeOnly(PANEL)).not.toMatch(/\bconfidenceOf\s*\(/);
    // ห้ามเขียนคำว่า validated เป็นเงื่อนไขของตัวเองในหน้าจอ
    expect(codeOnly(PANEL)).not.toMatch(/===\s*''validated''/);
  });

  it("🔴 ค่าก่อนลงมือกรอกได้ตอนสร้างเท่านั้น — ทางวัดผลห้ามเขียน baseline", () => {
    const measure = PANEL.slice(PANEL.indexOf('function measure'), PANEL.indexOf('function learn'));
    expect(measure).toContain('after:');
    expect(measure, 'ทางวัดผลเขียน baseline ได้ ⇒ เติมย้อนหลังกลายเป็น "ค่าก่อนลงมือ"').not.toContain('baseline:');
  });

  it('ปุ่มปิดบทเรียนต้องถูกปิดไว้จนกรอก "รอบหน้าจะทำต่างจากเดิม"', () => {
    expect(PANEL).toMatch(/disabled=\{!v\.summary\.trim\(\) \|\| !v\.nextTime\.trim\(\)\}/);
  });

  it('ต้องมีทางพาข้อมูลออกตั้งแต่วันแรก (lock-in = ย้ายแล้วเสียดาย)', () => {
    expect(PANEL).toContain('outcomeCsv');
    expect(PANEL).toContain('outcomeJson');
  });

  it('CSV/JSON ต้องพาระดับความแน่นอนออกไปด้วย — ไฟล์ที่ส่งออกห้ามพูดมั่นใจกว่าในแอป', () => {
    expect(outcomeCsv({ records: [FULL] })).toContain('validated');
    const j = JSON.parse(outcomeJson({ records: [{ ...FULL, baseline: null }] }, 'now'));
    expect(j.records[0].level.level).toBe('observed');
    expect(j.summary.validated).toBe(0);
  });
});
