import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  INNOVATION_COMPONENTS, INNOVATION_PS, INNOVATION_STAGES, INNOVATION_SOURCES,
  ABSORPTIVE_DIMENSIONS, ADOPTER_GROUPS, INNOVATION_IS_NOT, CHASM_NOTE, CHEAPEST_FIRST,
  KOTTER_8, ADKAR, MIN_IDEAS_BEFORE_SELECT, MIN_ADOPTERS_FOR_RATE, THRESHOLD_STATUS,
  STAGE_REQUIRING_FULL_DEFINITION, PULL_SOURCES,
  stageIndex, missingComponents, ideaIssues, absorptionGap, innovationBottleneck,
  refuseMoreIdeas, changeApproach, adkarStuck, emptyInnovation, demoInnovation,
  innovationCsv, innovationJson, innovationBlock,
  type IdeaRecord, type InnovationState,
} from '../innovationEngine';
import { MIN_SAMPLE_FOR_RATE } from '../decisionRules';

const idea = (o: Partial<IdeaRecord> = {}): IdeaRecord => ({
  id: 'i1',
  title: 'ขายชุดเดิมให้ออฟฟิศรายเดือน',
  newness: 'firm',
  benefitThb: 12000,
  benefitBasis: '20 กล่อง × กำไร 15 บาท × 20 วัน × 2 ที่',
  source: 'users',
  pType: 'position',
  degree: 'incremental',
  stage: 'select',
  reason: 'ได้ลูกค้าที่สั่งซ้ำ ทำให้กำไรต่อเดือนคาดการณ์ได้',
  ...o,
});

/** สภาพที่ผ่านทุกคอขวด — ใช้เป็นฐานแล้วถอดทีละชิ้นเพื่อดูว่าด่านจับได้ไหม */
const CLEAR: InnovationState = {
  ideas: [idea({ stage: 'launch', adopters: 12, absorptive: { acquisition: true, assimilation: true, transformation: true, exploitation: true } })],
  confirmedProblems: 2,
  selectionCriteria: ['ทำได้ใน 14 วัน', 'ลงทุนไม่เกิน ฿5,000', 'วัดผลจากตัวเลขที่มีอยู่'],
  changePlan: true,
};

describe('ค่าคงที่ที่คัดจาก ENT501 (ห้ามเพี้ยนเงียบ ๆ)', () => {
  it('องค์ประกอบของนวัตกรรมมี 3 ข้อ และข้อ 2 คือประโยชน์เชิงเศรษฐกิจ', () => {
    expect(INNOVATION_COMPONENTS).toHaveLength(3);
    expect(INNOVATION_COMPONENTS.map((c) => c.key)).toEqual(['newness', 'economic', 'knowledge']);
    expect(INNOVATION_COMPONENTS[1].en).toBe('Economic Benefits');
  });

  it('4P ครบ 4 · กระบวนการ 7 ขั้นตามลำดับที่ห้ามสลับ', () => {
    expect(INNOVATION_PS.map((p) => p.key)).toEqual(['product', 'process', 'position', 'paradigm']);
    expect(INNOVATION_STAGES.map((s) => s.key)).toEqual(
      ['search', 'select', 'acquire', 'execute', 'launch', 'sustain', 'learn'],
    );
    // ขั้นย่อย 4 ขั้นของ Implementing ต้องอยู่ในกลุ่มเดียวกัน
    expect(INNOVATION_STAGES.filter((s) => s.group === 'implement')).toHaveLength(4);
  });

  it('absorptive capacity แบ่ง potential/realized ข้างละ 2 (Zahra & George)', () => {
    expect(ABSORPTIVE_DIMENSIONS.filter((d) => d.side === 'potential')).toHaveLength(2);
    expect(ABSORPTIVE_DIMENSIONS.filter((d) => d.side === 'realized')).toHaveLength(2);
  });

  it('แหล่งที่มาต้องมีทั้งฝั่งดึงจากลูกค้า และฝั่งผลักจากความรู้', () => {
    const keys = INNOVATION_SOURCES.map((s) => s.key);
    expect(keys).toContain('users');
    expect(keys).toContain('extremeUsers');
    expect(keys).toContain('knowledgePush');
    for (const p of PULL_SOURCES) expect(keys).toContain(p);
  });

  it('กลุ่มผู้รับนวัตกรรม 5 กลุ่ม และ Early Adopters เป็นกลุ่มที่ต้องเล็งก่อน', () => {
    expect(ADOPTER_GROUPS).toHaveLength(5);
    expect(ADOPTER_GROUPS[1].key).toBe('earlyAdopters');
  });

  it('🔴 บันทึกที่มาของคำว่า chasm ไว้ทั้งสองทาง — ห้ามอ้างข้างเดียวเป็นข้อเท็จจริง', () => {
    expect(CHASM_NOTE).toContain('Rogers');
    expect(CHASM_NOTE).toContain('Moore');
    expect(CHASM_NOTE).toContain('ยังไม่ได้ตรวจ');
  });

  it('Kotter 8 ขั้น · ADKAR 5 ขั้น', () => {
    expect(KOTTER_8).toHaveLength(8);
    expect(ADKAR.map((a) => a.key)).toEqual(['awareness', 'desire', 'knowledge', 'ability', 'reinforcement']);
  });
});

describe('เกณฑ์ทุกตัวต้องติดป้าย และห้ามเป็น validated', () => {
  it('ไม่มีเกณฑ์ไหนเป็น validated (ยังไม่มีผลจริงของธุรกิจผู้ใช้)', () => {
    expect(Object.values(THRESHOLD_STATUS)).not.toContain('validated');
    expect(Object.keys(THRESHOLD_STATUS).length).toBeGreaterThanOrEqual(4);
  });

  it('ไม่เขียนเลขขั้นต่ำซ้ำ — ใช้ค่าเดียวกับทั้งระบบ', () => {
    expect(MIN_ADOPTERS_FOR_RATE).toBe(MIN_SAMPLE_FOR_RATE);
  });

  it('ขั้นที่บังคับว่าต้องครบ 3 องค์ประกอบ อยู่หลังขั้นเลือกสรร', () => {
    expect(stageIndex(STAGE_REQUIRING_FULL_DEFINITION)).toBeGreaterThan(stageIndex('select'));
  });
});

describe('องค์ประกอบที่ขาด', () => {
  it('ครบทั้ง 3 = ไม่ขาดอะไร', () => {
    expect(missingComponents(idea())).toEqual([]);
  });

  it('ไม่มีตัวเลขและไม่มีที่มา = ขาดข้อประโยชน์เชิงเศรษฐกิจ', () => {
    expect(missingComponents(idea({ benefitThb: null, benefitBasis: '' }))).toContain('economic');
  });

  it('ไม่ได้ตอบว่าความรู้มาจากไหน = ขาดข้อความรู้', () => {
    expect(missingComponents(idea({ source: null }))).toContain('knowledge');
  });
});

describe('ideaIssues — ยังอยู่ขั้นต้นเตือน · เลยขั้นลงมือแล้วกั้น', () => {
  it('ขาดองค์ประกอบตอนยังอยู่ขั้นค้นหา = warn ไม่ใช่ blocker (ห้ามกั้นการสำรวจ)', () => {
    const out = ideaIssues(idea({ stage: 'search', source: null }));
    const miss = out.filter((i) => i.what.includes('ความรู้'));
    expect(miss).toHaveLength(1);
    expect(miss[0].level).toBe('warn');
  });

  it('ขาดองค์ประกอบตอนลงทุนไปแล้ว = blocker', () => {
    const out = ideaIssues(idea({ stage: 'execute', source: null }));
    expect(out.find((i) => i.what.includes('ความรู้'))?.level).toBe('blocker');
  });

  it('🔴 มีตัวเลขแต่ไม่มีที่มา = blocker ทุกขั้น', () => {
    const out = ideaIssues(idea({ stage: 'search', benefitBasis: '' }));
    const hit = out.find((i) => i.what.includes('ไม่มีที่มา'));
    expect(hit?.level).toBe('blocker');
    expect(hit?.next).toContain('คิดจากอะไร');
  });

  it('เหตุผลที่ชี้ไปที่ "ระบบเรามีฟีเจอร์นี้อยู่แล้ว" ไม่ผ่าน GOLDEN QUESTION', () => {
    const out = ideaIssues(idea({ reason: 'ระบบเรามีฟีเจอร์นี้อยู่แล้ว' }));
    expect(out.some((i) => i.what.includes('GOLDEN QUESTION'))).toBe(true);
  });

  it('"ใหม่ระดับโลก" ที่ยังไม่มีวิธีทดลอง = warn ให้ไปตรวจคู่แข่งก่อน', () => {
    const out = ideaIssues(idea({ newness: 'world' }));
    expect(out.some((i) => i.what.includes('ใหม่ระดับโลก'))).toBe(true);
  });

  it('radical ที่ไม่ได้มาจากฝั่งลูกค้า = warn (W2: ต้องมีทั้ง Push และ Pull)', () => {
    const out = ideaIssues(idea({ degree: 'radical', source: 'inspiration' }));
    expect(out.some((i) => i.what.includes('radical'))).toBe(true);
    // มาจากฝั่งลูกค้าแล้วไม่ต้องเตือน
    expect(ideaIssues(idea({ degree: 'radical', source: 'extremeUsers' }))
      .some((i) => i.what.includes('radical'))).toBe(false);
  });

  it('ปล่อยแล้วไม่ได้วัดผู้รับ = blocker · วัดแล้วได้ 0 = warn ที่พูดว่า "ยังไม่พบ"', () => {
    expect(ideaIssues(idea({ stage: 'launch', adopters: null }))
      .find((i) => i.what.includes('ยังไม่ได้วัด'))?.level).toBe('blocker');
    const zero = ideaIssues(idea({ stage: 'launch', adopters: 0 }))
      .find((i) => i.what.includes('ยังไม่พบผู้รับ'));
    expect(zero?.level).toBe('warn');
    expect(zero?.why).toContain('ยังไม่พบ');
  });

  it('มีผลลัพธ์แล้วแต่ไม่มีบทเรียน = blocker (ขั้น Learning)', () => {
    const out = ideaIssues(idea({
      evidence: { claim: 'c', hypothesis: 'h', method: 'ทดลอง 2 สัปดาห์', observed: 'มีคนสั่ง', outcome: '3 ออฟฟิศสั่งจริง' },
    }));
    expect(out.find((i) => i.what.includes('บทเรียน'))?.level).toBe('blocker');
  });
});

describe('absorptionGap — "รู้แล้ว" ไม่เท่ากับ "ใช้แล้ว"', () => {
  it('ยังไม่เริ่มเลย', () => {
    expect(absorptionGap({}).verdict).toBe('none');
  });
  it('รู้แล้วแต่ไม่ได้ใช้ = knowing-not-doing และต้องอ้าง Zahra & George', () => {
    const g = absorptionGap({ acquisition: true, assimilation: true });
    expect(g.verdict).toBe('knowing-not-doing');
    expect(g.gap).toBe(2);
    expect(g.say).toContain('Zahra & George');
  });
  it('ทำไปโดยไม่เข้าใจที่มา', () => {
    expect(absorptionGap({ transformation: true, exploitation: true }).verdict).toBe('doing-without-knowing');
  });
  it('ครบทั้งสองฝั่ง = balanced', () => {
    expect(absorptionGap({ acquisition: true, assimilation: true, transformation: true, exploitation: true }).verdict)
      .toBe('balanced');
  });
});

describe('innovationBottleneck — คืนคอขวดข้อเดียวตามลำดับ ห้ามข้ามขั้น', () => {
  it('ไม่มีปัญหาที่ยืนยัน = คอขวดข้อแรก และห้ามสรุปทั้งสองทาง', () => {
    const v = innovationBottleneck({ ...CLEAR, confirmedProblems: 0 });
    expect(v.stuckAt).toBe('NO_CONFIRMED_PROBLEM');
    expect(v.mustNotConclude).toContain('ตลาดไม่ต้องการ');
    expect(v.moreIdeasHelps).toBe(false);
  });

  it('🔴 ไอเดียพอแล้วแต่ไม่เลือก = คอขวดอยู่ที่การเลือก ห้ามคิดเพิ่ม', () => {
    const many = Array.from({ length: MIN_IDEAS_BEFORE_SELECT }, (_, n) =>
      idea({ id: `x${n}`, stage: 'search' }));
    const v = innovationBottleneck({ ...CLEAR, ideas: many, selectionCriteria: [] });
    expect(v.stuckAt).toBe('IDEAS_WITHOUT_SELECTION');
    expect(v.mustNotConclude).toContain('ยังขาดไอเดีย');
    expect(v.nextBestAction).toContain('เกณฑ์การเลือก');
  });

  it('ไอเดียน้อยกว่าเกณฑ์ ยังไม่ถือว่าคอขวดอยู่ที่การเลือก', () => {
    const few = Array.from({ length: MIN_IDEAS_BEFORE_SELECT - 1 }, (_, n) =>
      idea({ id: `y${n}`, stage: 'search' }));
    expect(innovationBottleneck({ ...CLEAR, ideas: few }).stuckAt).not.toBe('IDEAS_WITHOUT_SELECTION');
  });

  it('เลือกแล้วแต่ความรู้ไม่ถูกแปลงเข้างาน = SELECTED_BUT_NOT_ABSORBED', () => {
    const v = innovationBottleneck({
      ...CLEAR,
      ideas: [idea({ stage: 'select', absorptive: { acquisition: true, assimilation: true } })],
    });
    expect(v.stuckAt).toBe('SELECTED_BUT_NOT_ABSORBED');
    expect(v.mustNotConclude).toContain('ใช้ไม่ได้กับธุรกิจเรา');
  });

  it('ลงมือแล้วแต่ไม่มีแผนพาคนเปลี่ยน = EXECUTING_WITHOUT_CHANGE_PLAN', () => {
    const v = innovationBottleneck({
      ...CLEAR,
      changePlan: false,
      ideas: [idea({ stage: 'execute', absorptive: { acquisition: true, assimilation: true, transformation: true, exploitation: true } })],
    });
    expect(v.stuckAt).toBe('EXECUTING_WITHOUT_CHANGE_PLAN');
    expect(v.nextBestAction).toContain('ADKAR');
  });

  it('ปล่อยแล้วไม่ได้วัด = LAUNCHED_WITHOUT_ADOPTION และห้ามตีความว่าศูนย์', () => {
    const v = innovationBottleneck({
      ...CLEAR,
      ideas: [idea({ stage: 'launch', adopters: null, absorptive: { acquisition: true, assimilation: true, transformation: true, exploitation: true } })],
    });
    expect(v.stuckAt).toBe('LAUNCHED_WITHOUT_ADOPTION');
    expect(v.mustNotConclude).toContain('ตรวจไม่ได้');
  });

  it('มีผลแต่ไม่มีบทเรียน = NO_LEARNING_LOOP', () => {
    const v = innovationBottleneck({
      ...CLEAR,
      ideas: [idea({
        stage: 'sustain', adopters: 5,
        absorptive: { acquisition: true, assimilation: true, transformation: true, exploitation: true },
        evidence: { claim: 'c', hypothesis: 'h', method: 'm', outcome: '3 ออฟฟิศสั่งจริง' },
      })],
    });
    expect(v.stuckAt).toBe('NO_LEARNING_LOOP');
  });

  it('ผ่านทุกขั้น = ไม่มีคอขวด และคิดไอเดียเพิ่มช่วยได้', () => {
    const v = innovationBottleneck(CLEAR);
    expect(v.stuckAt).toBeNull();
    expect(v.moreIdeasHelps).toBe(true);
    expect(v.mustNotConclude).toContain('เป็นระบบแล้ว');
  });

  it('สถานะเปล่า = ติดคอขวดข้อแรก (fail-closed)', () => {
    expect(innovationBottleneck(emptyInnovation()).stuckAt).toBe('NO_CONFIRMED_PROBLEM');
  });
});

describe('refuseMoreIdeas — POD ของฟีเจอร์นี้', () => {
  it('ติดคอขวด = คืนประโยคที่ขึ้นต้นว่ายังไม่ควรคิดไอเดียเพิ่ม', () => {
    const say = refuseMoreIdeas(emptyInnovation());
    expect(say).not.toBeNull();
    expect(say).toContain('ยังไม่ควรคิดไอเดียเพิ่ม');
    expect(say).toContain('สิ่งที่ควรทำคือ');
  });
  it('ไม่ติดคอขวด = ไม่กั้น (คืน null)', () => {
    expect(refuseMoreIdeas(CLEAR)).toBeNull();
  });
});

describe('changeApproach / adkarStuck', () => {
  it('เปลี่ยนกระบวนทัศน์หรือแบบพลิก → Kotter (องค์กรทั้งก้อน)', () => {
    expect(changeApproach('paradigm', 'incremental').use).toBe('kotter');
    expect(changeApproach('process', 'radical').use).toBe('kotter');
    expect(changeApproach('paradigm', 'incremental').steps).toHaveLength(8);
  });
  it('ค่อยเป็นค่อยไปและไม่ใช่กระบวนทัศน์ → ADKAR (ทีละคน)', () => {
    const a = changeApproach('position', 'incremental');
    expect(a.use).toBe('adkar');
    expect(a.steps).toHaveLength(5);
  });
  it('คืนขั้นแรกที่ยังไม่ผ่าน · ครบแล้วคืน null', () => {
    expect(adkarStuck({ awareness: true })?.key).toBe('desire');
    expect(adkarStuck({ awareness: true, desire: true, knowledge: true, ability: true, reinforcement: true })).toBeNull();
  });
});

describe('ตัวอย่าง 10 วินาที — ต้องจับของที่หน้าจออ้างว่าจับได้', () => {
  const d = demoInnovation();
  it('มีไอเดียที่ตัวเลขไม่มีที่มา (POS) และระบบจับได้เป็น blocker', () => {
    const pos = d.ideas.find((i) => i.title.includes('POS'));
    expect(pos).toBeTruthy();
    expect(ideaIssues(pos!).some((i) => i.level === 'blocker' && i.what.includes('ไม่มีที่มา'))).toBe(true);
  });
  it('มีของที่ "รู้แล้วแต่ยังไม่ได้ใช้" อยู่จริง', () => {
    expect(d.ideas.some((i) => absorptionGap(i.absorptive ?? {}).verdict === 'knowing-not-doing')).toBe(true);
  });
  it('ตัวอย่างต้องติดคอขวดจริง ไม่ใช่ตัวอย่างที่ผ่านหมด (ไม่งั้นไม่เห็นคุณค่า)', () => {
    expect(innovationBottleneck(d).stuckAt).not.toBeNull();
  });
});

describe('พาข้อมูลออกได้ตั้งแต่วันแรก (lock-in = ย้ายแล้วเสียดาย ไม่ใช่ย้ายไม่ได้)', () => {
  it('CSV มีหัวคอลัมน์ครบและ escape เครื่องหมายคำพูด', () => {
    const csv = innovationCsv({ ...CLEAR, ideas: [idea({ title: 'ชุด "พิเศษ"' })] });
    expect(csv.split('\n')[0]).toContain('ขาดองค์ประกอบ');
    expect(csv).toContain('""พิเศษ""');
  });
  it('JSON ระบุกรอบที่ใช้และเวลา export', () => {
    const j = JSON.parse(innovationJson(CLEAR, '2026-11-30T00:00:00Z')) as { framework: string; exportedAt: string };
    expect(j.framework).toContain('ENT501');
    expect(j.exportedAt).toBe('2026-11-30T00:00:00Z');
  });
  it('ไอเดียที่ยังไม่ได้วัดผู้รับ ต้องไม่ถูก export เป็นเลข 0', () => {
    expect(innovationCsv({ ...CLEAR, ideas: [idea({ adopters: null })] })).toContain('ยังไม่ได้วัด');
  });
});

describe('innovationBlock — บล็อกบริบทที่ส่งเข้า AI', () => {
  const b = innovationBlock();
  it('พาองค์ประกอบ 3 ข้อและคำสั่งห้ามเสนอไอเดียเพิ่มเข้า prompt', () => {
    for (const c of INNOVATION_COMPONENTS) expect(b).toContain(c.th);
    expect(b).toContain('ห้ามเสนอให้คิดไอเดียเพิ่ม');
    expect(b).toContain('policy/hypothesis');
  });
  it('พาทางที่ถูกที่สุดเข้าไปด้วย', () => {
    expect(b).toContain(CHEAPEST_FIRST.p);
  });
});

/* ── ผูก SKILL.md และเอกสารที่มา เข้ากับค่าคงที่จริง ───────────────────────
 * เทสต์ที่ตรวจแต่โค้ด จับความผิดในเอกสารไม่ได้เลยสักข้อ (ledger #41)
 * ──────────────────────────────────────────────────────────────────────── */
const read = (p: string) => readFileSync(resolve(__dirname, '../../../', p), 'utf8');
const SKILL = read('.claude/skills/innovation/SKILL.md');
const DOC = read('docs/product/INNOVATION-ENGINE-V1.md');

describe('SKILL.md innovation ต้องตรงกับโค้ด', () => {
  it('ลิสต์คอขวดครบทั้ง 6 ข้อด้วยชื่อจริง', () => {
    for (const id of [
      'NO_CONFIRMED_PROBLEM', 'IDEAS_WITHOUT_SELECTION', 'SELECTED_BUT_NOT_ABSORBED',
      'EXECUTING_WITHOUT_CHANGE_PLAN', 'LAUNCHED_WITHOUT_ADOPTION', 'NO_LEARNING_LOOP',
    ]) expect(SKILL).toContain(id);
  });

  it('ลิสต์องค์ประกอบ 3 ข้อ · 4P ครบ 4 · ขั้นตอนครบ 7', () => {
    for (const c of INNOVATION_COMPONENTS) expect(SKILL).toContain(c.th);
    for (const p of INNOVATION_PS) expect(SKILL).toContain(p.th);
    for (const s of INNOVATION_STAGES) expect(SKILL).toContain(s.th);
  });

  it('ย้ำกฎความถูกต้อง: ห้ามอ้างว่าเทรนโมเดล · ห้ามมีเกณฑ์ validated · 0 ไม่ใช่ไม่มี', () => {
    expect(SKILL).toContain('ห้ามพูดว่า "เทรนโมเดลด้วยเอกสาร ENT501 แล้ว"');
    expect(SKILL).toContain('ห้ามมีตัวไหนเป็น `validated`');
    expect(SKILL).toContain('zeroIsNotProof');
  });

  it('ชี้ไปที่โค้ดเป็นแหล่งความจริง ไม่ใช่ตัวเอกสาร', () => {
    expect(SKILL).toContain('src/lib/innovationEngine.ts');
  });

  it('ห้ามลิสต์สิ่งที่ "ไม่ใช่นวัตกรรม" ขาดไปจากโค้ด', () => {
    for (const x of INNOVATION_IS_NOT) {
      const head = x.split(' (')[0];
      expect(SKILL.includes(head) || SKILL.includes(head.slice(0, 18))).toBe(true);
    }
  });
});

describe('เอกสารที่มา ต้องยังบอกความจริงเรื่องขอบเขต', () => {
  it('บอกว่าไม่ได้ fine-tune โมเดล', () => {
    expect(DOC).toContain('ไม่ได้ fine-tune');
  });
  it('คงบันทึกว่า 5 ไฟล์สแกนยังอ่านไม่ได้ (ห้ามอ้างเนื้อหาในนั้น)', () => {
    expect(DOC).toContain('ยังไม่ได้อ่าน');
    expect(DOC).toContain('CEMEX');
  });
  it('คงบันทึกข้อถกเถียงเรื่องเครดิต chasm', () => {
    expect(DOC).toContain('Moore');
    expect(DOC).toContain('Rogers');
  });
  it('บอกชัดว่าส่วนไหนของวิชา "ยังไม่ได้" เอาเข้าโค้ด', () => {
    expect(DOC).toContain('ยังไม่ได้เอาเข้าโค้ดรอบนี้');
    expect(DOC).toContain('Blue Ocean');
  });
});
