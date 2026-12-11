import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ด่าน "คำสั่งที่ให้เจ้าของรัน" — ledger #120 · 11 ธ.ค. 2569
 *
 * 🔴 ความผิดที่ด่านนี้กัน: ส่งคำสั่งให้เจ้าของรันโดย **ย่อจากความจำ** แล้วพังสองชั้น
 *    · `vercel git disconnect --project …` ⇒ CLI 54.20.0 ตอบ
 *      `Error: unknown or unexpected option: --project`
 *      ⚠️ เอกสาร `/docs/cli/global-options` เขียนว่า `--project` เป็น **global option**
 *        ⇒ **เอกสารไม่ใช่หลักฐานว่าคำสั่งรันได้ · เชื่อ CLI**
 *    · `\` ขึ้นบรรทัดใหม่ (ของ bash) ⇒ PowerShell ตอบ
 *      `Missing expression after unary operator '--'`
 *      🔑 **เครื่องเจ้าของเป็น Windows/PowerShell** — ไม่ใช่สภาพแวดล้อม bash ของเซสชันนี้
 *
 * ⚠️ **ด่านนี้ครอบได้แค่คำสั่งที่อยู่ในรีโป** — คำสั่งที่พิมพ์ในแชตไม่มีอะไรตรวจได้เลย
 *    ⇒ ห้ามอ้างว่ามีด่านคุมความผิดนี้ทั้งหมด (บทเรียน #119: การเขียนกฎไม่ใช่กลไก)
 */

const ROOT = join(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const CLAUDE = read('CLAUDE.md');
const LEDGER = read('docs/LESSONS-LEDGER.md');

/** แฟล็กที่ **ยืนยันแล้วว่า CLI ปฏิเสธ** — เพิ่มได้เมื่อเจอของจริงเท่านั้น ห้ามเดา */
const REJECTED_BY_CLI: ReadonlyArray<readonly [string, string]> = [
  ['vercel git disconnect', '--project'],
];

/**
 * 🔴 ต้องสแกนเฉพาะ **code span / code block** ไม่ใช่บรรทัดดิบ
 *    รอบแรกสแกนทั้งบรรทัดแล้วได้ผลบวกปลอมจาก **ประโยคที่อธิบายแฟล็กนั้นเอง**
 *    (`\`vercel git disconnect\` ไม่มี option \`--project\``) — เอกสารต้องพูดถึงแฟล็กที่ห้ามได้
 *    ตระกูลเดียวกับผลบวกปลอมของ `ownershipBoundary` ที่เกิดจากคอมเมนต์ของตัวเอง
 */
/** บรรทัดที่เป็น "คำสั่งให้คัดไปรัน" = ขึ้นต้นด้วยชื่อโปรแกรม หรือการตั้งตัวแปรของ PowerShell */
const CMD_START = /^(npx|vercel|npm|node|git|gh|supabase|wrangler|\$env:)/;

function commandSpans(md: string): string[] {
  const out: string[] = [];
  // ① บรรทัดในบล็อก ``` … ``` ที่ **ขึ้นต้นด้วยชื่อโปรแกรมหรือการตั้งตัวแปรของเชลล์**
  //    🔴 ไม่เอาทุกบรรทัด เพราะบล็อกใน CLAUDE.md ผสมคำอธิบายกับคำสั่งอยู่ด้วยกัน
  //       (เช่นบล็อก Deploy Flow ทั้งก้อนเป็น ``` แต่ส่วนใหญ่เป็นประโยคอธิบาย)
  for (const m of md.matchAll(/```[^\n]*\n([\s\S]*?)```/g)) {
    for (const raw of m[1].split('\n')) {
      const t = raw.trim();
      if (CMD_START.test(t)) out.push(t);
    }
  }
  // ② inline code span ที่ "ขึ้นต้นด้วยชื่อโปรแกรม" = เจตนาให้คัดไปรัน
  for (const m of md.matchAll(/`([^`\n]+)`/g)) {
    const t = m[1].trim();
    if (CMD_START.test(t)) out.push(t);
  }
  return out;
}

describe('คำสั่งใน CLAUDE.md ที่ให้เจ้าของรัน', () => {
  const SPANS = commandSpans(CLAUDE);

  it('อ่านคำสั่งออกมาได้จริง (ถ้าอ่านไม่ได้ = ด่านไม่ได้ตรวจอะไร)', () => {
    expect(SPANS.length).toBeGreaterThan(10);
    expect(SPANS.some((c) => /^npx vercel/.test(c))).toBe(true);
  });

  it('🔴 ห้ามมีแฟล็กที่ CLI ปฏิเสธจริง — ในตัวคำสั่ง (เอกสารพูดถึงได้)', () => {
    const bad: string[] = [];
    for (const [cmd, flag] of REJECTED_BY_CLI) {
      for (const span of SPANS) {
        if (span.includes(cmd) && span.includes(flag)) bad.push(span);
      }
    }
    expect(bad, `คำสั่งที่ CLI ปฏิเสธ:\n${bad.join('\n')}`).toEqual([]);
  });

  it('🔴 เทสต์นี้จับของจริงได้ (ทดสอบตัวด่านเอง ไม่ใช่เชื่อว่ามันทำงาน)', () => {
    const synthetic = 'ลองดู: `npx vercel git disconnect --project prj_x --yes`';
    const spans = commandSpans(synthetic);
    expect(spans.some((c) => c.includes('vercel git disconnect') && c.includes('--project'))).toBe(true);
    // และประโยคอธิบายต้องไม่ถูกจับ
    const prose = 'ไม่มี option `--project` บน `vercel git disconnect` นะ';
    const ps = commandSpans(prose);
    expect(ps.some((c) => c.includes('vercel git disconnect') && c.includes('--project'))).toBe(false);
  });

  it('🔴 ห้ามใช้ `\\` ขึ้นบรรทัดใหม่ — เครื่องเจ้าของเป็น PowerShell ไม่ใช่ bash', () => {
    const bad = CLAUDE.split('\n')
      .map((l, i) => ({ n: i + 1, l }))
      // ท้ายบรรทัดเป็น `\` = bash line continuation · ไม่นับ `\\` ที่เป็นการ escape ในข้อความ
      .filter(({ l }) => /[^\\]\\$/.test(l.trimEnd()))
      .map(({ n, l }) => `${n}: ${l.trim()}`);
    expect(bad, `บรรทัดที่ใช้ต่อบรรทัดแบบ bash:\n${bad.join('\n')}`).toEqual([]);
  });

  it('บล็อกคำสั่งที่ใช้ $env: ต้องบอกว่าเป็น PowerShell (ไม่งั้นคนอ่านเอาไปรันใน bash)', () => {
    const lines = CLAUDE.split('\n');
    const envLines = lines
      .map((l, i) => ({ n: i, l }))
      .filter(({ l }) => /\$env:[A-Z_]+/.test(l));
    expect(envLines.length, 'ไม่พบคำสั่ง PowerShell ให้ตรวจ = ด่านไม่ได้ตรวจอะไร').toBeGreaterThan(0);
    for (const { n } of envLines) {
      // ต้องมีคำว่า PowerShell อยู่ภายใน 8 บรรทัดก่อนหน้า
      const near = lines.slice(Math.max(0, n - 8), n).join('\n');
      expect(/PowerShell/i.test(near), `บรรทัด ${n + 1} ใช้ $env: แต่ไม่ได้บอกว่าเป็น PowerShell`).toBe(true);
    }
  });

  it('ยังบันทึกทางที่ถูกไว้ครบ — env vars และคำเตือนเรื่อง --yes', () => {
    expect(CLAUDE).toMatch(/VERCEL_ORG_ID/);
    expect(CLAUDE).toMatch(/VERCEL_PROJECT_ID/);
    expect(CLAUDE, 'ต้องเตือนว่าห้ามใส่ --yes ก่อนอ่านชื่อ project').toMatch(/ห้ามใส่ `--yes`/);
  });

  it('🔴 fence ``` ต้องจับคู่ครบ — ผมเคยใส่ ``` ซ้อนในบล็อกที่เป็น ``` อยู่แล้ว', () => {
    const fences = (CLAUDE.match(/```/g) ?? []).length;
    expect(fences % 2, `จำนวน \`\`\` เป็นเลขคี่ (${fences}) ⇒ markdown เพี้ยนและตัวแยกคำสั่งอ่านผิด`).toBe(0);
  });

  /**
   * ด่านที่สอง — **สูตรวัดของนอกรีโปที่เขียนไว้ในรีโป** (ledger #121 · 11 ธ.ค. 2569)
   *
   * 🔴 ledger #119 ข้อ ② เขียนสูตรไว้ว่า commit status ของ Vercel ชื่อ `Vercel – <project>`
   *    ซึ่งจริง **เฉพาะตอนที่มี project ผูกอยู่หลายตัว** — เหลือตัวเดียว Vercel ตัดชื่อต่อท้ายออก
   *    ⇒ status กลายเป็น `Vercel` เฉย ๆ · `environment` เป็น `Preview` เฉย ๆ
   *    ⇒ ใครจับคู่ชื่อเต็มจะได้ **0 ทั้งที่ preview ยังทำงานปกติ** แล้วสรุปว่า "ไม่มี project ผูกแล้ว"
   *
   * 🔑 **ส่วนนี้ตรวจได้ ต่างจากที่ #119 ④ เขียนว่า "ไม่มีเทสต์คุมได้"** — ตัวสถานะอยู่นอกรีโปจริง
   *    แต่ **สูตรที่บอกวิธีอ่านสถานะ เป็นเนื้อหาในรีโป** ⇒ สูตรที่ผิดเป็นข้อบกพร่องที่เทสต์เห็นได้
   */
  it('🔴 สูตรอ่าน Vercel status ต้องเตือนว่าชื่อต่อท้ายหายเมื่อเหลือ project เดียว', () => {
    const lines = CLAUDE.split('\n');
    /**
     * 🔑 **ต้องวัดความใกล้ ไม่ใช่ว่า "มีคำนี้อยู่ที่ไหนก็ได้ในไฟล์"**
     *    รอบแรกเขียนเป็น `toMatch` ทั้งไฟล์ ⇒ mutation ที่ลบคำเตือนออกจาก **จุดที่อยู่ติดสูตร**
     *    ยังเขียว เพราะไปเจอคำเตือนของอีกจุด ⇒ ด่านไม่ได้ปักหมุดอะไรเลย
     */
    const RECIPE = /commits\/<sha>\/status/;
    const WARN = /ตัดชื่อต่อท้ายออก|ชื่อ project ต่อท้าย(หาย|ถูกตัด)/;
    const at = lines.map((l, i) => (RECIPE.test(l) ? i : -1)).filter((i) => i >= 0);
    expect(at.length, 'ไม่มีสูตรอ่าน commit status ใน CLAUDE.md เลย').toBeGreaterThanOrEqual(2);
    for (const i of at) {
      const near = lines.slice(Math.max(0, i - 8), i + 9).join('\n');
      expect(WARN.test(near), `สูตรที่บรรทัด ${i + 1} ไม่มีคำเตือนเรื่องชื่อต่อท้ายหายอยู่ใกล้ ๆ`).toBe(true);
    }
    // ห้ามบอกให้ตัดสินด้วยการจับคู่ชื่อเต็มอย่างเดียว — ต้องบอกให้ **นับ** status
    expect(CLAUDE).toMatch(/นับจำนวน status ที่ขึ้นต้นด้วย `Vercel`/);
  });

  it('🔴 ห้ามเขียนจำนวน Vercel project โดยไม่ติดวันวัด (ตัวเลขมีวันหมดอายุ · #119)', () => {
    const lines = CLAUDE.split('\n').filter((l) => /ผูกกับ Vercel เหลือ/.test(l));
    expect(lines.length).toBeGreaterThanOrEqual(1);
    for (const l of lines) {
      // ต้องมีวันที่วัดอยู่ในบรรทัดเดียวกัน ไม่ใช่ลอยอยู่คนละที่
      expect(l).toMatch(/วัดสด \d+ ธ\.ค\. 2569/);
    }
  });

  it('ledger #121 มีอยู่จริง และบอกว่าส่วนไหนตรวจได้ ส่วนไหนตรวจไม่ได้', () => {
    const row = LEDGER.split('\n').find((l) => l.startsWith('| 121 |'));
    expect(row, 'ไม่มีแถว #121 ใน ledger').toBeTruthy();
    // ต้องอ้างอาการจริงที่วัดได้ ไม่ใช่เล่าลอย ๆ
    expect(row).toContain('Vercel');
    /**
     * ต้องยอมรับว่า **ปิดไม่ครบ** — ไม่ใช่แค่เอ่ยคำว่า "นอกรีโป" ที่ไหนก็ได้ในแถว
     * (mutation รอบแรกลบคำยอมรับในกลไก ④ ออกแล้วยังเขียว เพราะคำนั้นโผล่ในกลไก ① ด้วย)
     */
    expect(row).toMatch(/ยังอ้างไม่ได้ว่าปิดครบ/);
    expect(row).toMatch(/อยู่นอกรีโป\*\* ต้องยิง endpoint ทุกรอบ/);
  });

  it('ledger #120 มีอยู่จริงและอ้างหลักฐานที่ตรวจได้', () => {
    expect(LEDGER).toMatch(/\|\s*120\s*\|/);
    expect(LEDGER).toMatch(/unknown or unexpected option: --project/);
    expect(LEDGER).toMatch(/Missing expression after unary operator/);
    // 🔴 ต้องยอมรับตรง ๆ ว่าด่านครอบไม่ถึงคำสั่งในแชต
    expect(LEDGER).toMatch(/คำสั่งที่พิมพ์ในแชตไม่มีอะไรตรวจได้เลย/);
  });
});
