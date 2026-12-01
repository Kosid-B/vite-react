import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PHASES, MIN_OPTIONS, DO_NOTHING, FAST_SIGNAL_DAYS } from '../dmaic';

/* ผูก skill `writing-plans` เข้ากับค่าคงที่จริงใน dmaic.ts
 * แก้ตัวเลขในโค้ดแล้วไม่แก้ skill = แดง (แพตเทิร์นเดียวกับ caseStudyStageFit.test.ts)
 *
 * 🔴 ทำไมไม่สร้าง lib ใหม่: skill นี้คุม "วิธีทำงาน" ไม่ใช่ตรรกะของธุรกิจผู้ใช้
 *    lib ที่ไม่มีใครเรียก = ของที่ `shipped-not-written` เตือนไว้เอง ⇒ ผูกกับของที่ถูกเรียกอยู่แล้วแทน */
const ROOT = resolve(__dirname, '../../../');
const SKILL = readFileSync(resolve(ROOT, '.claude/skills/writing-plans/SKILL.md'), 'utf8');
/** เนื้อหาหลัง frontmatter — ลำดับคำใน `description` ไม่ใช่ลำดับของเนื้อหา */
const BODY = SKILL.replace(/^---\n[\s\S]*?\n---\n/, '');

describe('writing-plans — รูปแบบ skill', () => {
  it('frontmatter ชื่อตรงกับชื่อโฟลเดอร์ และมี description ให้ระบบหยิบไปใช้ได้', () => {
    expect(SKILL.startsWith('---\n')).toBe(true);
    expect(SKILL).toMatch(/^name: writing-plans$/m);
    expect(SKILL).toMatch(/^description: ".{80,}"$/m);
  });
});

describe('writing-plans ต้องตรงกับ dmaic.ts (แหล่งความจริงของตัวเลข)', () => {
  it('🔴 อ้างกรอบเวลารู้ผลเท่ากับ FAST_SIGNAL_DAYS เป๊ะ', () => {
    expect(SKILL).toContain('FAST_SIGNAL_DAYS');
    const claimed = [...SKILL.matchAll(/(\d+)\s*วัน/g)].map((m) => Number(m[1]));
    expect(claimed, 'skill ต้องระบุจำนวนวันเป็นตัวเลข').not.toHaveLength(0);
    expect(claimed, `ต้องมี ${FAST_SIGNAL_DAYS} วันอยู่ในเอกสาร`).toContain(FAST_SIGNAL_DAYS);
  });

  it('ลำดับเฟส DMAIC ในเอกสารต้องเรียงเหมือนในโค้ดเป๊ะ (สลับใน dmaic.ts แล้วไม่แก้ skill = แดง)', () => {
    expect(BODY).toContain(PHASES.join(' → '));
  });

  it('บังคับว่าแผนเกิดหลัง Improve และต้องมีทางเลือกครบตามเกณฑ์ + "ไม่ทำอะไรเลย"', () => {
    expect(SKILL).toContain('Improve');
    expect(SKILL).toContain(DO_NOTHING);
    expect(SKILL).toMatch(new RegExp(`≥\\s*${MIN_OPTIONS}\\s*ทาง`));
  });
});

describe('writing-plans — กฎที่ทำให้มันไม่ใช่แค่เทมเพลตแผน', () => {
  it('🔴 ขั้นที่ไม่มีวิธีตรวจ ไม่ใช่ขั้น', () => {
    expect(SKILL).toMatch(/ขั้นที่ไม่มีวิธีตรวจ ไม่ใช่ขั้น/);
    expect(SKILL).toContain('npm run ci');
  });

  it('🔴 ห้ามวัดขนาดขั้นเป็นนาที (เวลาเป็นหน่วยที่โกหกง่าย)', () => {
    expect(SKILL).toMatch(/ห้ามวัดขนาดขั้นเป็นนาที/);
  });

  it('🔴 ห้ามให้ "ทดสอบ" เป็นขั้นสุดท้าย', () => {
    expect(SKILL).toMatch(/ห้ามให้ .ทดสอบ. เป็นขั้นสุดท้าย/);
  });

  it('ต้องมีทางถอย + เงื่อนไขหยุด (กันเดินต่อเพราะลงแรงไปเยอะแล้ว)', () => {
    expect(SKILL).toContain('ทางถอย');
    expect(SKILL).toContain('เงื่อนไขหยุด');
  });

  it('ของที่ควบคุมไม่ได้ต้องเป็นเส้นขนาน ไม่ใช่ขั้นกลางแผน', () => {
    expect(SKILL).toContain('เส้นขนาน');
  });

  it('คงกฎความถูกต้องของโปรเจกต์ไว้: 0 = ยังไม่พบ · ตรวจไม่ได้ต้องบอกว่าเพราะอะไร', () => {
    expect(SKILL).toContain('zeroIsNotProof');
    expect(SKILL).toMatch(/ตรวจไม่ได้/);
  });

  it('ชี้ไปที่โค้ดเป็นแหล่งความจริง ไม่ใช่ตัวเอกสาร', () => {
    expect(SKILL).toContain('src/lib/dmaic.ts');
  });
});
