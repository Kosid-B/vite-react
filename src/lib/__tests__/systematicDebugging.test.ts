import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/* ผูก skill `systematic-debugging` เข้ากับ **บทเรียนที่บันทึกไว้จริง**
 *
 * 🔴 กลไกหลักของไฟล์นี้: skill จะอ้าง `ledger #N` หรือ `GOTCHA #X` ที่ไม่มีอยู่จริงไม่ได้
 *    เพราะบทเรียนที่อ้างลอย ๆ = อำนาจที่ยืมมาโดยไม่มีใครตรวจได้ (กฎเดียวกับ beachhead-who-not-what:
 *    ห้ามอ้างกรอบเป็นอำนาจถ้ายังไม่ได้เปิดอ่านจริง) */
const ROOT = resolve(__dirname, '../../../');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');
const SKILL = read('.claude/skills/systematic-debugging/SKILL.md');
const LEDGER = read('docs/LESSONS-LEDGER.md');
const CLAUDE = read('CLAUDE.md');

/** เลขแถวที่มีอยู่จริงในตาราง ledger (คอลัมน์แรก) */
const ledgerRows = new Set(
  [...LEDGER.matchAll(/^\| *(\d+) *\|/gm)].map((m) => m[1]),
);
/** ชื่อ GOTCHA ที่มีอยู่จริงใน CLAUDE.md */
const gotchas = new Set([...CLAUDE.matchAll(/GOTCHA #(\d+[a-z]?)/g)].map((m) => m[1]));

describe('systematic-debugging — รูปแบบ skill', () => {
  it('frontmatter ชื่อตรงกับชื่อโฟลเดอร์ และมี description', () => {
    expect(SKILL.startsWith('---\n')).toBe(true);
    expect(SKILL).toMatch(/^name: systematic-debugging$/m);
    expect(SKILL).toMatch(/^description: ".{80,}"$/m);
  });
});

describe('🔴 ห้ามอ้างบทเรียนที่ไม่มีอยู่จริง', () => {
  const citedLedger = [...SKILL.matchAll(/ledger #(\d+)/g)].map((m) => m[1]);
  const citedGotcha = [...SKILL.matchAll(/GOTCHA #(\d+[a-z]?)/g)].map((m) => m[1]);

  it('ต้องอ้างบทเรียนของจริง ไม่ใช่เขียนกฎลอย ๆ', () => {
    expect(ledgerRows.size).toBeGreaterThan(50);
    expect(new Set(citedLedger).size).toBeGreaterThanOrEqual(4);
    expect(new Set(citedGotcha).size).toBeGreaterThanOrEqual(3);
  });

  it('ทุก `ledger #N` ที่อ้าง ต้องมีแถวนั้นจริงใน docs/LESSONS-LEDGER.md', () => {
    for (const n of citedLedger) {
      expect(ledgerRows.has(n), `skill อ้าง ledger #${n} แต่ไม่มีแถวนี้ในไฟล์จริง`).toBe(true);
    }
  });

  it('ทุก `GOTCHA #X` ที่อ้าง ต้องมีอยู่จริงใน CLAUDE.md', () => {
    for (const g of citedGotcha) {
      expect(gotchas.has(g), `skill อ้าง GOTCHA #${g} แต่ไม่มีใน CLAUDE.md`).toBe(true);
    }
  });
});

describe('systematic-debugging — ขั้นตอนที่ทำให้มันไม่ใช่แค่คำเตือน', () => {
  it('🔴 ขั้นแรกคือทำให้เกิดซ้ำ และห้ามตั้งสมมติฐานก่อน', () => {
    expect(SKILL).toMatch(/เกิดซ้ำไม่ได้ = ยังไม่รู้ว่าบั๊กคืออะไร/);
    expect(SKILL).toMatch(/ห้ามตั้งสมมติฐานก่อนขั้นนี้/);
  });

  it('บังคับถามว่าเลขนี้วัดของจริงหรือวัดบั๊กของเรา', () => {
    expect(SKILL).toMatch(/วัดบั๊กของเรา/);
  });

  it('บังคับตรวจว่าเครื่องมือที่ใช้ตรวจ เดินผ่านส่วนที่สงสัยจริงไหม', () => {
    expect(SKILL).toMatch(/เครื่องมือตรวจที่เดินไม่ครบ อันตรายกว่าไม่มีเครื่องมือ/);
    expect(SKILL).toContain('no-op');
  });

  it('บังคับอ่านของที่เครื่องใช้จริง ไม่ใช่ไฟล์ที่เราเขียน', () => {
    expect(SKILL).toContain('getComputedStyle');
    expect(SKILL).toContain('window.innerHeight');
  });

  it('🔴 แก้ทีละจุด', () => {
    expect(SKILL).toMatch(/แก้ 2 อย่างแล้วหาย คือยังไม่รู้ว่าอะไรแก้/);
  });

  it('🔴 ห้ามแก้ให้เขียวโดยไม่รู้สาเหตุ — ห้ามปิดเทสต์/ลดเกณฑ์/คอมมิตเปล่า', () => {
    expect(SKILL).toMatch(/ห้ามปิด\/ข้าม\/กักเทสต์/);
    expect(SKILL).toMatch(/ห้ามลดเกณฑ์ของด่าน/);
    expect(SKILL).toMatch(/ห้ามคอมมิตเปล่า/);
    expect(SKILL).toMatch(/ความแดงบางอย่างคือของที่ตั้งใจให้เห็น/);
  });

  it('คงกฎความถูกต้อง: 0 = ยังไม่พบ · unknown ≠ open', () => {
    expect(SKILL).toContain('zeroIsNotProof');
    expect(SKILL).toContain('unknown');
    expect(SKILL).toContain('open');
  });

  it('ปิดงานต้องเหลือ 3 อย่าง รวม "ยืนยันแดงจริง" และแถว ledger', () => {
    expect(SKILL).toContain('สาเหตุราก 1 ข้อ');
    expect(SKILL).toContain('ยืนยันแดงจริง');
    expect(SKILL).toContain('docs/LESSONS-LEDGER.md');
  });
});
