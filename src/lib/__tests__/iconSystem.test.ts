import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ด่านของ "ระบบไอคอน" — ขั้น ① ของงาน UX (8 ธ.ค. 2569)
 *
 * 🔁 **ตัวเลขแก้แล้ว 11 ธ.ค. 2569** — เดิมเขียน "emoji 1,848 จุด · <svg> แค่ 44" ซึ่งผิด
 *    (นับบรรทัดไม่ใช่จำนวนครั้ง · และ Sidebar ใช้ inline <svg> มาก่อนแล้ว 34 จาก 53)
 * 🟢 นับใหม่: emoji ทุกที่ **3,978** · เฉพาะที่เรนเดอร์ออกจอ (JSX text) **929** · <svg> **53**
 *    ⇒ "ไอคอน" ในหน้าเนื้อหาคือ emoji ซึ่งคุมรูป/สี/ขนาดไม่ได้ และ screen reader อ่านออกเสียง
 *
 * ด่านนี้เฝ้า 3 อย่างที่พังเงียบได้:
 *   ① `Icon.tsx` แอบเขียนสีตายตัว ⇒ ชนธีม (GOTCHA #4b: เข้มบนเข้ม contrast 1.00)
 *   ② ชื่อไอคอนกับรูปไม่ตรงกัน หรือมีไอคอนที่ไม่มีใครเรียก (โค้ดตายที่ยังต้องดูแล)
 *   ③ emoji ไหลกลับเข้า JSX ของหน้าที่ย้ายแล้ว
 */

const ROOT = join(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

const ICON_SRC = read('src/components/Icon.tsx');
const AICOMPANY = read('src/pages/AICompany.tsx');
/** หน้าจอที่ย้ายมาใช้ Icon แล้ว — เพิ่มไฟล์ที่นี่เมื่อย้ายเสร็จ */
const MIGRATED: ReadonlyArray<readonly [string, string]> = [
  ['src/pages/AICompany.tsx', AICOMPANY],
  ['src/components/MarketValidation.tsx', read('src/components/MarketValidation.tsx')],
  ['src/components/Integrations.tsx', read('src/components/Integrations.tsx')],
  ['src/components/PersonalBrand.tsx', read('src/components/PersonalBrand.tsx')],
  ['src/components/SkillInvestmentPlan.tsx', read('src/components/SkillInvestmentPlan.tsx')],
  ['src/components/CSuiteReports.tsx', read('src/components/CSuiteReports.tsx')],
];

/**
 * ไฟล์ที่ย้ายแล้วแต่ **มี inline <svg> อยู่ก่อน** ⇒ เข้ากฎ "ห้ามมี <svg> เอง" ไม่ได้
 * 🔴 ไม่ลดเกณฑ์ของ MIGRATED — แยกรายการ เพราะเงื่อนไขของมันคนละชุดจริง
 *    `Sidebar.tsx` มี inline <svg> 34 ตัวมาตั้งแต่ก่อนระบบไอคอน (ไอคอนเมนูเดิม)
 *    ที่ต้องเฝ้าในไฟล์นี้คือ **ป้ายเมนูและไอคอนล็อกต้องไม่เป็น emoji**
 */
const SIDEBAR = read('src/components/Sidebar.tsx');

/** ตัดคอมเมนต์ออก — เอกสารพูดถึง emoji/สีได้ แต่โค้ดห้ามใช้ */
function codeOnly(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** ตัดเนื้อใน string literal ออก ⇒ เหลือเฉพาะสิ่งที่อยู่ในตำแหน่ง JSX text */
function stripStringLiterals(src: string): string {
  let out = '';
  for (let i = 0; i < src.length; ) {
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch;
      i += 1;
      while (i < src.length) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === q) { i += 1; break; }
        i += 1;
      }
      out += ' ';
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu;

function iconNamesFromUnion(src: string): string[] {
  const m = src.match(/export type IconName =([\s\S]*?);/);
  if (!m) return [];
  return [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
}

function iconNamesFromPaths(src: string): string[] {
  const m = src.match(/const PATHS: Record<IconName, string> = \{([\s\S]*?)\n\};/);
  if (!m) return [];
  return [...m[1].matchAll(/^\s{2}([a-z]+):/gm)].map((x) => x[1]);
}

describe('ระบบไอคอน — Icon.tsx', () => {
  it('ใช้ currentColor และไม่มีสีตายตัวเลย', () => {
    const code = codeOnly(ICON_SRC);
    expect(code).toContain('currentColor');
    // สีตายตัวทุกรูปแบบที่คุมธีมไม่ได้
    const hardColors = code.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g) ?? [];
    expect(hardColors, `เจอสีตายตัวใน Icon.tsx: ${hardColors.join(', ')}`).toEqual([]);
  });

  it('ซ่อนจาก screen reader เป็นค่าตั้งต้น และเปิดได้เมื่อมี label', () => {
    const code = codeOnly(ICON_SRC);
    expect(code).toMatch(/aria-hidden=\{label \? undefined : true\}/);
    expect(code).toMatch(/aria-label=\{label\}/);
  });

  it('ชื่อไอคอนกับรูปตรงกันทุกตัว ไม่มีชื่อที่ไม่มีรูป และไม่มีรูปที่ไม่มีชื่อ', () => {
    const names = iconNamesFromUnion(ICON_SRC).sort();
    const paths = iconNamesFromPaths(ICON_SRC).sort();
    expect(names.length).toBeGreaterThan(0);
    expect(paths).toEqual(names);
  });

  it('ทุกไอคอนที่ประกาศ มีหน้าจอเรียกใช้จริง — ห้ามมีไอคอนตาย', () => {
    const names = iconNamesFromUnion(ICON_SRC);
    const callers = [...MIGRATED.map(([, src]) => src), SIDEBAR].join('\n');
    const unused = names.filter((n) => !callers.includes(`name="${n}"`));
    expect(unused, `ไอคอนที่ประกาศแล้วไม่มีใครเรียก: ${unused.join(', ')}`).toEqual([]);
  });
});

describe('ระบบไอคอน — หน้าจอที่ย้ายแล้ว', () => {
  it('หัวข้อแผง/ป้ายกลุ่มทุกอันไม่มี emoji เหลืออยู่', () => {
    const dirty: string[] = [];
    let seen = 0;
    for (const [file, src] of MIGRATED) {
      const headings = src
        .split('\n')
        .filter((l) => /className="(ai-panel-hd|ai-goal-lbl|ai-mission-label|intg-group)"?/.test(l));
      seen += headings.length;
      for (const l of headings) if (EMOJI.test(l)) dirty.push(`${file}: ${l.trim()}`);
    }
    expect(seen).toBeGreaterThanOrEqual(11);
    expect(dirty, `หัวข้อยังมี emoji:\n${dirty.join('\n')}`).toEqual([]);
  });

  it('ทุกไฟล์ที่ย้ายแล้ว เรียก Icon และไม่ประกาศ svg เองซ้ำ', () => {
    for (const [file, src] of MIGRATED) {
      expect(src, `${file} ต้อง import Icon`).toMatch(/from '\.{1,2}\/(components\/)?Icon'/);
      const inlineSvg = codeOnly(src).match(/<svg/g) ?? [];
      expect(inlineSvg, `${file} ต้องวาดไอคอนผ่าน <Icon> ไม่ใช่ <svg> ตรง ๆ`).toEqual([]);
    }
  });

  /**
   * 🔒 ล็อกค่าให้ "เท่ากับ" ไม่ใช่ "ไม่เกิน" — ตามแบบ emotionalArc.BASELINE_DEBT
   *    ลดลงได้ (ดีขึ้น) แต่ต้องมาแก้เลขนี้ด้วย ⇒ เปลี่ยนแล้วรู้ตัวทุกครั้ง
   *
   * 🔴 ที่เหลือ 39 ไม่ใช่ "ยังทำไม่เสร็จเพราะขี้เกียจ" — emoji อีก 109 จุดในไฟล์อยู่ใน
   *    **สตริงที่ถูกบันทึกลง workspace_state** (ชื่อเรื่องรออนุมัติ · ฟีดงาน · avatar ของ agent)
   *    ⇒ แก้ = เปลี่ยนข้อมูลของผู้ใช้ ไม่ใช่เปลี่ยนหน้าจอ ⇒ ต้องทำแยกรอบพร้อม migration
   */
  it('emoji ที่อยู่ในตำแหน่ง JSX text เท่ากับค่าที่ล็อกไว้', () => {
    const jsxOnly = stripStringLiterals(codeOnly(AICOMPANY));
    const count = (jsxOnly.match(EMOJI) ?? []).length;
    // ก่อนขั้น ① = 54 · ย้ายหัวข้อแผง 15 บรรทัด = 16 จุด (🧑‍💼 เป็น ZWJ sequence นับ 2) ⇒ 38
    // ⚠️ รอบแรกผมรายงานฐานเป็น 55 เพราะ regex ที่ใช้วัดนับ **ลูกศรข้อความ `→` (U+2192)**
    //    เป็น emoji ด้วย — ซึ่งไม่ใช่: ลูกศรข้อความแสดงผลเหมือนกันทุกเครื่อง ไม่ต้องแทนด้วยไอคอน
    //    ⇒ ด่านนี้จึงไม่นับช่วง U+2190–U+21FF (บทเรียนเดียวกับ ledger #43: เลขนี้วัดของจริง หรือวัดบั๊กของเครื่องมือวัด)
    expect(count).toBe(38);
  });
});

/**
 * เมนูข้าง — อยู่ **ทุกจอของผู้ใช้ทุกคน** ⇒ ความไม่สม่ำเสมอที่นี่เห็นบ่อยที่สุดในแอป
 * วัดก่อนขั้น ④ (11 ธ.ค. 2569): 14 เมนูไม่มี emoji แต่ 3 เมนูยังมี (🏙️ 💓 🤝)
 *   และ `🔒` ถูกเขียนซ้ำ **14 จุด** ในคลาส `.nav-lock`
 */
describe('ระบบไอคอน — เมนูข้าง (Sidebar)', () => {
  it('ป้ายเมนูทุกอันไม่มี emoji เหลืออยู่', () => {
    // 🔴 ต้องกรองบรรทัดจากซอร์ส **ก่อน** ตัด string literal — ชื่อคลาสอยู่ใน
    //    `className="nav-item"` ซึ่งเป็น string literal เอง ⇒ ตัดก่อนแล้วจะกรองไม่เจออะไรเลย
    //    (เจอจริงรอบนี้: ด่านผ่านเพราะไม่มีบรรทัดให้ตรวจ — ตระกูลเดียวกับ ledger #43)
    const lines = codeOnly(SIDEBAR)
      .split('\n')
      .filter((l) => /nav-label|nav-item|focus-eyebrow|focus-unlock/.test(l));
    expect(lines.length, 'กรองบรรทัดเมนูไม่เจอ = ด่านไม่ได้ตรวจอะไร').toBeGreaterThanOrEqual(10);
    // 🔴 `✦` (U+2726) เป็น **สัญลักษณ์ตัวพิมพ์ ไม่ใช่ emoji** — แสดงผลเหมือนกันทุกเครื่อง
    //    ไม่มีสีของตัวเอง และ screen reader ไม่อ่านชื่อมัน ⇒ ไม่ต้องแทนด้วยไอคอน
    //    (เหตุผลเดียวกับลูกศร `→` ที่บันทึกไว้ในด่าน AICompany ด้านบน)
    //    ⚠️ ยกเว้นเฉพาะด่านนี้ ไม่แก้ `EMOJI` ส่วนกลาง เพราะมันล็อกเลข 38 ของ AICompany อยู่
    const TYPOGRAPHIC = /[\u2726\u2727]/g;
    const dirty = lines
      .map((l) => ({ raw: l, bare: stripStringLiterals(l).replace(TYPOGRAPHIC, '') }))
      .filter((x) => EMOJI.test(x.bare))
      .map((x) => x.raw.trim());
    expect(dirty, `ป้ายเมนูยังมี emoji:\n${dirty.join('\n')}`).toEqual([]);
  });

  it('ไอคอนล็อกใช้ <Icon> ทุกจุด ไม่ใช่ emoji — และมีคำอ่าน เพราะมันอยู่เดี่ยว ๆ', () => {
    const code = codeOnly(SIDEBAR);
    expect(code).not.toMatch(/nav-lock">🔒/);
    const locks = code.match(/className="nav-lock"><Icon name="lock" label="[^"]+"/g) ?? [];
    expect(locks.length, 'ทุก .nav-lock ต้องเป็น <Icon name="lock"> ที่มี label').toBeGreaterThanOrEqual(14);
  });

  it('เรียก Icon จากแหล่งเดียวกับที่เหลือ', () => {
    expect(SIDEBAR).toMatch(/from '\.\/Icon'/);
  });
});
