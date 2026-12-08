import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  VALUE_LOOP, unmappedLoopSteps, loopBreak, MIN_GENOME_BRANCHES, THRESHOLD_STATUS,
  ECOSYSTEM_LADDER, ECO_LOCKIN_RULE, ecosystemRung,
  PURPLE_COW, MIN_RETELLS_FOR_SIGNAL, purpleCowVerdict,
  ORDER_RULE, moatLoopBlock, type LoopState,
} from '../moatLoop';
import { NORTH_STAR, MOAT_CLAIM, moatReadiness } from '../competitiveStrategy';
import { GENOME_BRANCHES } from '../businessGenome';

const ROOT = resolve(__dirname, '../../../');
const SKILL = readFileSync(resolve(ROOT, '.claude/skills/platform-ecosystem-moat/SKILL.md'), 'utf8');

/** วงจรที่ครบทุกขั้น — ใช้เป็นฐานแล้วทุบทีละขั้น */
const WHOLE: LoopState = {
  behaviorEvents: 51,
  firstPartyRows: 469,
  genomeBranchesComplete: 8,
  diagnosisAvailable: true,
  nextActionReady: true,
  humanDecisions: 2,
  outcomesRecorded: 1,
  learningsWritten: 1,
  rulesChangedByOutcome: 1,
};

describe('moatLoop — วงจรคุณค่า 9 ขั้น', () => {
  it('ห่วงโซ่ที่เจ้าของให้มาอยู่ครบ 9 ขั้น เรียงตามที่สั่ง', () => {
    expect(VALUE_LOOP.map((s) => s.en)).toEqual([
      'Customer Behavior', 'First-party Evidence', 'Business Genome', 'Diagnosis',
      'Next Best Action', 'Human Decision', 'Outcome', 'Learning', 'Proprietary Playbook',
    ]);
  });

  it('🔴 ทุกขั้นต้องแมปกลับเข้า NORTH_STAR.chain ได้ — ห้ามเป็นแหล่งความจริงที่สอง', () => {
    expect(unmappedLoopSteps()).toEqual([]);
  });

  it('ทุกขั้นต้องบอกได้ว่าของจริงอันไหนป้อนมัน + พังหน้าตาแบบไหน (ห้ามเป็นกล่องลอย)', () => {
    for (const s of VALUE_LOOP) {
      expect(s.from.length, `${s.key} ไม่บอกว่าของจริงอันไหนป้อน`).toBeGreaterThan(10);
      expect(s.provenBy.length, `${s.key} ไม่บอกว่ารู้ได้ยังไงว่าทำงาน`).toBeGreaterThan(10);
      expect(s.breaksAs.length, `${s.key} ไม่บอกว่าพังหน้าตาแบบไหน`).toBeGreaterThan(10);
    }
  });

  it('เกณฑ์จีโนมต้องไม่เกินจำนวนกิ่งที่มีจริง (แก้ businessGenome แล้วเกณฑ์ค้าง = แดง)', () => {
    expect(MIN_GENOME_BRANCHES).toBeLessThanOrEqual(GENOME_BRANCHES.length);
  });
});

describe('loopBreak — คืนขั้นที่ขาด "ข้อเดียว" และไม่ข้ามลำดับ', () => {
  it('ครบทุกขั้น = วงจรปิด แต่ยังห้ามสรุปว่ามี moat', () => {
    const v = loopBreak(WHOLE);
    expect(v.brokenAt).toBeNull();
    expect(v.loopCloses).toBe(true);
    expect(v.mustNotConclude).toContain('ห้ามสรุปว่ามี moat');
  });

  it('🔴 ตรวจพฤติกรรมไม่ได้ (null) ≠ ศูนย์ — ต้องห้ามสรุปว่าไม่มีคนสนใจ', () => {
    const v = loopBreak({ ...WHOLE, behaviorEvents: null });
    expect(v.brokenAt).toBe('behavior');
    expect(v.because).toContain('ตรวจไม่ได้');
    expect(v.mustNotConclude).toContain('ไม่เท่ากับศูนย์');
  });

  it('🔴 0 event = "ยังไม่พบ" ห้ามอ่านว่าตลาดไม่ตอบสนอง (zeroIsNotProof)', () => {
    const v = loopBreak({ ...WHOLE, behaviorEvents: 0 });
    expect(v.brokenAt).toBe('behavior');
    expect(v.mustNotConclude).toContain('ห้ามสรุปว่าตลาดไม่ตอบสนอง');
  });

  it('ทุบขั้นไหน ต้องได้ขั้นนั้น และต้องเป็นขั้นแรกที่ขาดเสมอ', () => {
    const cases: Array<[Partial<LoopState>, string]> = [
      [{ firstPartyRows: 0 }, 'evidence'],
      [{ genomeBranchesComplete: 1 }, 'genome'],
      [{ diagnosisAvailable: false }, 'diagnosis'],
      [{ nextActionReady: false }, 'nextAction'],
      [{ humanDecisions: 0 }, 'decision'],
      [{ outcomesRecorded: 0 }, 'outcome'],
      [{ learningsWritten: 0 }, 'learning'],
      [{ rulesChangedByOutcome: 0 }, 'playbook'],
    ];
    for (const [patch, expected] of cases) {
      expect(loopBreak({ ...WHOLE, ...patch }).brokenAt, JSON.stringify(patch)).toBe(expected);
    }
  });

  it('ขาดสองขั้นพร้อมกัน ต้องคืน "ขั้นที่มาก่อน" เท่านั้น (ห้ามคืนรายการยาว)', () => {
    const v = loopBreak({ ...WHOLE, genomeBranchesComplete: 0, learningsWritten: 0 });
    expect(v.brokenAt).toBe('genome');
  });

  it('ทุกคำตอบต้องมีทั้งสิ่งที่ทำต่อและสิ่งที่ห้ามสรุป (dmaic: ห้ามส่งการวิเคราะห์เปล่า)', () => {
    const states: LoopState[] = [
      WHOLE,
      { ...WHOLE, behaviorEvents: null },
      { ...WHOLE, firstPartyRows: 0 },
      { ...WHOLE, humanDecisions: 0 },
      { ...WHOLE, rulesChangedByOutcome: 0 },
    ];
    for (const s of states) {
      const v = loopBreak(s);
      expect(v.nextBestAction.length).toBeGreaterThan(10);
      expect(v.mustNotConclude.length).toBeGreaterThan(10);
    }
  });
});

describe('ECO moat — บันไดระบบนิเวศ', () => {
  it('6 ขั้นต้องตรงกับขั้นตอนใน SKILL.md ตัวจริง (แก้ skill แล้วไม่แก้โค้ด = แดง)', () => {
    const steps = ['Position Audit', 'Wrap to Platform', 'Partner Map', 'Set the Standard', 'Lock the Bottleneck', 'Name the Category'];
    for (const s of steps) expect(SKILL).toContain(s);
    expect(ECOSYSTEM_LADDER).toHaveLength(steps.length);
    expect(ECOSYSTEM_LADDER.map((r) => r.rung)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('🔴 ตัวเลขปลดล็อกต้องไม่ต่ำกว่าบันได VRIO ที่มีอยู่ (ห้ามปลดง่ายกว่าของเดิม)', () => {
    // ที่ผู้ใช้ 0 ราย moatReadiness ปลดได้แค่ของที่ needsUsers = 0
    const atZero = moatReadiness(0);
    expect(atZero.later.length).toBeGreaterThan(0);
    // ขั้นที่ต้องมีพันธมิตร/ชุมชน ห้ามเปิดที่ 0 ราย
    const openAtZero = ECOSYSTEM_LADDER.filter((r) => r.needsUsers === 0).map((r) => r.key);
    expect(openAtZero).toEqual(['position', 'wrap']);
  });

  it('🔴 ตรวจผู้ใช้ไม่ได้ (null) = อยู่ขั้นต่ำสุด (fail-closed) ไม่ใช่ขั้นสูงสุด', () => {
    const r = ecosystemRung(null);
    expect(r.now.key).toBe('position');
    expect(r.locked).toHaveLength(ECOSYSTEM_LADDER.length - 1);
    expect(r.why).toContain('fail-closed');
  });

  it('ขั้นขยับตามจำนวนผู้ใช้จริง ไม่ใช่ตามความตั้งใจ', () => {
    expect(ecosystemRung(0).now.key).toBe('wrap');
    expect(ecosystemRung(4).now.key).toBe('wrap');
    expect(ecosystemRung(5).now.key).toBe('partner');
    expect(ecosystemRung(30).now.key).toBe('category');
  });

  it('🔴 lock-in ต้องเป็น "ย้ายแล้วเสียดาย" ห้ามเป็น "ย้ายไม่ได้"', () => {
    expect(ECO_LOCKIN_RULE).toContain('ย้ายแล้วเสียดาย');
    expect(ECO_LOCKIN_RULE).toContain('ไม่ใช่ "ย้ายไม่ได้"');
    expect(ECO_LOCKIN_RULE).toContain('export');
  });
});

describe('วัวสีม่วง — remarkable วัดที่คนอื่นเล่าต่อ ไม่ใช่ที่เราประกาศ', () => {
  it('🔴 ประโยคที่ห้ามพูดถึงตัวเอง ต้องมีอยู่จริงและมีเหตุผลกำกับ', () => {
    expect(PURPLE_COW.mustNotClaim).toContain('เราแตกต่าง');
    expect(PURPLE_COW.mustNotClaim).toContain('นี่คือวัวสีม่วงของเรา');
    expect(PURPLE_COW.whyNotClaim).toContain('ผู้ตัดสินคือคนฟัง');
  });

  it('🔴 ของที่ไม่ใช่หลักฐานการเล่าต่อ ต้องถูกเขียนแยกไว้ (ยอดไลก์ของเราเอง/แอดที่จ่ายเงิน)', () => {
    const joined = PURPLE_COW.notRetell.join(' ');
    expect(joined).toContain('โพสต์ของเราเอง');
    expect(joined).toContain('จ่ายเงิน');
    // branded search ต้องอยู่บนสุดของสิ่งที่นับได้ เพราะปลอมไม่ได้
    expect(PURPLE_COW.countsAsRetell[0]).toContain('branded search');
  });

  it('วัดไม่ได้ = ห้ามอ้างทั้งสองทาง (ทั้งว่าโดดเด่นและว่าไม่โดดเด่น)', () => {
    const r = purpleCowVerdict(null, null);
    expect(r.verdict).toBe('unmeasurable');
    expect(r.say).toContain('ห้ามอ้างทั้ง');
  });

  it('🔴 0 การเล่าต่อ = "ยังไม่พบ" ไม่ใช่ "ไม่มีใครสนใจ"', () => {
    const r = purpleCowVerdict(0, 469);
    expect(r.verdict).toBe('not-yet-found');
    expect(r.say).toContain('ยังไม่พบ');
  });

  it('นับได้ แต่ยังไม่ถึงเกณฑ์ = พูดได้แค่ "เกิดขึ้นแล้ว" ห้ามพูดว่า "เป็นแนวโน้ม"', () => {
    const r = purpleCowVerdict(MIN_RETELLS_FOR_SIGNAL - 1, 469);
    expect(r.verdict).toBe('counted');
    expect(r.say).toContain('ห้ามพูดว่า "เป็นแนวโน้ม"');
  });

  it('ถึงเกณฑ์ = อ่านเป็นสัญญาณได้ แต่ยังต้องมีตัวอย่างพอก่อนพูดเป็นอัตรา', () => {
    const r = purpleCowVerdict(MIN_RETELLS_FOR_SIGNAL, 469);
    expect(r.verdict).toBe('signal');
    expect(r.say).toContain('ก่อนพูดเป็นอัตรา');
  });
});

describe('ลำดับระหว่างสองกรอบ + กฎเดิมที่ยังผูกอยู่', () => {
  it('🔴 วัวสีม่วงมาก่อนระบบนิเวศ พร้อมเหตุผลเชิงโครงสร้าง', () => {
    expect(ORDER_RULE.first).toBe('purple-cow');
    expect(ORDER_RULE.then).toBe('ecosystem');
    expect(ORDER_RULE.why).toContain('พันธมิตร');
  });

  it('🔴 กฎใหม่ห้ามยกเลิกข้อห้ามเดิม — ต้องอ้าง MOAT_CLAIM.mustNotClaim ที่มีอยู่จริง', () => {
    expect(MOAT_CLAIM.mustNotClaim.length).toBeGreaterThan(0);
    expect(ORDER_RULE.stillBound.join(' ')).toContain('MOAT_CLAIM.mustNotClaim');
    expect(ORDER_RULE.stillBound.join(' ')).toContain('assessDifferentiation');
  });

  it('🏷️ ทุกเกณฑ์เป็น policy/hypothesis — ห้ามมีตัวไหนเป็น validated', () => {
    const values = Object.values(THRESHOLD_STATUS);
    expect(values.length).toBeGreaterThan(0);
    for (const v of values) expect(['policy', 'hypothesis']).toContain(v);
  });
});

describe('moatLoopBlock — บล็อกบริบทต้องพาข้อห้ามไปด้วย ไม่ใช่พาแต่ผัง', () => {
  it('มีทั้งวงจร · บันได · ข้อห้ามของวัวสีม่วง · ลำดับ · และกฎเรื่องศูนย์', () => {
    const b = moatLoopBlock();
    expect(b).toContain('พฤติกรรมลูกค้า');
    expect(b).toContain('ตำราของเราเอง');
    expect(b).toContain('ย้ายแล้วเสียดาย');
    expect(b).toContain('นี่คือวัวสีม่วงของเรา');
    expect(b).toContain('ยังไม่พบ');
    expect(b).toContain('purple-cow');
  });

  it('ขั้นในบล็อกต้องมาจาก VALUE_LOOP จริง ไม่ได้พิมพ์ซ้ำ', () => {
    const b = moatLoopBlock();
    expect(b).toContain(VALUE_LOOP.map((s) => s.th).join(' → '));
    // และต้องแมปกับบันไดกลยุทธ์ตัวเดิมได้ทั้งหมด
    expect(new Set(VALUE_LOOP.map((s) => s.maps)).size).toBeLessThanOrEqual(NORTH_STAR.chain.length);
  });
});
