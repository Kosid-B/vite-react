import { describe, it, expect } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ด่าน `.gitignore` — ของที่นอนในโฟลเดอร์เจ้าของ ต้องขึ้นรีโป public ไม่ได้
 * (ledger #78 · ของที่ค้างบน branch `claude/gitignore-owner-workfiles` ตั้งแต่ 20 พ.ย. 69)
 *
 * 🔴 **ทำไมต้องเรียก `git` ตัวจริง ไม่เขียน matcher เอง**
 *    บทเรียน #78 บอกตรง ๆ ว่า *"พิสูจน์ด้วย `git check-ignore` กับชื่อไฟล์จริง
 *    ไม่ใช่แค่เขียนกฎแล้วเชื่อ"* — เขียน matcher เองคือการเชื่อกฎของตัวเองอีกชั้น
 *
 * 🔴 **กับดักที่ทำให้ผมวัดผิดรอบแรก (14 ธ.ค. 69)**
 *    `git check-ignore -v` **พิมพ์กฎที่แมตช์ออกมาแม้เป็นกฎยกเว้น (`!…`)**
 *    ⇒ `.env.example` มี output ทั้งที่ **ไม่ได้ถูกกัน** (กฎที่แมตช์คือ `!.env.example`)
 *    ⇒ **"มี output" ≠ "ถูกกัน"** · ตัวตัดสินคือ **exit code** เท่านั้น (0 = กัน · 1 = ไม่กัน)
 */

const ROOT = join(__dirname, '..', '..', '..');

/** 0 = ถูกกัน · 1 = ไม่ถูกกัน · อย่างอื่น = เครื่องมือเองมีปัญหา */
function ignoreStatus(path: string): number {
  const r = spawnSync('git', ['check-ignore', '-q', '--no-index', '--', path], { cwd: ROOT });
  if (r.error) throw r.error;
  return r.status ?? -1;
}
const isIgnored = (p: string) => ignoreStatus(p) === 0;

/** ชื่อไฟล์จริงที่เคยนอนอยู่ในโฟลเดอร์เจ้าของ — ต้องถูกกันทุกตัว */
const MUST_IGNORE = [
  'QRpayment.png',            // 🔴 QR รับเงินผูกบัญชี K BIZ จริง
  'QR-kbiz.png',
  'backup-2026-07-07.json',   // 🔴 backup ฐานข้อมูล
  'batchinput.jsonl',
  'eval-batchinput.jsonl',
  'screen.mp4',
  'clip.mov',
  'image-001.png',
  'reference/a.txt',
  'การตลาด/b.docx',
  'งานแก้ไข/c.png',
  'แผนการตลาด.docx',
  'แผนการตลาด-2569.docx',
] as const;

/** ของจริงในรีโป — กฎต้องไม่กว้างจนบังพวกนี้ */
const MUST_NOT_IGNORE = [
  'public/icon-192.png',
  'docs/marketing/brand/btctraining-icon.png',
  'docs/marketing/social/assets/post-5-numbers.png',
  'docs/reference/a.md',      // `/reference/` ต้อง anchor ที่รากเท่านั้น
  'src/pages/LandingPage.tsx',
  '.env.example',             // ถูกยกเว้นด้วย `!.env.example` — กับดักของ `-v`
  'package.json',
] as const;

describe('.gitignore — ของเจ้าของห้ามขึ้นรีโป public', () => {
  it('เครื่องมือที่ใช้ตรวจเดินได้จริง (เดินไม่ได้ = ล้ม ห้าม skip)', () => {
    // ตัวตรวจที่ "ไม่ได้ตรวจ" อันตรายกว่าไม่มีตัวตรวจ (GOTCHA #4b)
    const v = execFileSync('git', ['--version'], { cwd: ROOT, encoding: 'utf8' });
    expect(v).toMatch(/^git version/);
    expect(readFileSync(join(ROOT, '.gitignore'), 'utf8').length).toBeGreaterThan(200);
  });

  it('🔴 ตัวตรวจแยก "ถูกกัน" ออกจาก "มีกฎแมตช์" ได้ (ทดสอบตัวด่านเอง)', () => {
    // ของที่ไม่มีกฎไหนแตะเลย
    expect(ignoreStatus('src/lib/access.ts')).toBe(1);
    // ของที่ถูกกันแน่ ๆ
    expect(ignoreStatus('node_modules/x.js')).toBe(0);
    // 🔑 ของที่ "มีกฎแมตช์ แต่เป็นกฎยกเว้น" — รอบแรกผมอ่านว่าถูกกัน = ผิด
    const verbose = spawnSync('git', ['check-ignore', '-v', '--no-index', '--', '.env.example'], { cwd: ROOT, encoding: 'utf8' });
    expect(verbose.stdout, '-v ต้องยังพิมพ์กฎยกเว้นออกมา (นี่คือกับดัก)').toContain('!.env.example');
    expect(ignoreStatus('.env.example'), 'แต่ exit code ต้องบอกว่าไม่ถูกกัน').toBe(1);
  });

  it.each(MUST_IGNORE)('ต้องถูกกัน: %s', (f) => {
    expect(isIgnored(f), `${f} ยังขึ้นรีโป public ได้`).toBe(true);
  });

  it.each(MUST_NOT_IGNORE)('ต้องไม่ถูกกัน: %s', (f) => {
    expect(isIgnored(f), `กฎกว้างเกินไป — ${f} ถูกบัง`).toBe(false);
  });

  it('🔴 ไฟล์ที่ track อยู่แล้ว ต้องไม่มีตัวไหนตรงกับกฎ ignore', () => {
    // กฎกว้างเกินจะไม่ลบไฟล์ที่ track แล้ว แต่ทำให้การแก้ครั้งต่อไป "หายเงียบ"
    const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, maxBuffer: 1 << 26 });
    const r = spawnSync('git', ['check-ignore', '--stdin', '-z', '--no-index'], { cwd: ROOT, input: tracked, maxBuffer: 1 << 26 });
    const hits = (r.stdout?.toString('utf8') ?? '').split('\0').filter(Boolean);
    expect(hits, `ไฟล์ที่ track แล้วแต่เข้าข่าย ignore: ${hits.slice(0, 5).join(', ')}`).toEqual([]);
  });

  it('เหตุผลของแต่ละกฎต้องยังอยู่ในไฟล์ (ลบกฎแล้วคนรอบหน้าต้องรู้ว่าทำไมมันเคยอยู่)', () => {
    const gi = readFileSync(join(ROOT, '.gitignore'), 'utf8');
    expect(gi).toMatch(/K BIZ/);                 // ทำไมต้องกัน QR
    expect(gi).toMatch(/backup ฐานข้อมูล/);
    expect(gi).toMatch(/anchor ที่รากเท่านั้น/); // ทำไม `/reference/` ต้องมีสแลชนำ
    expect(gi).toMatch(/public/);                // รีโปนี้เป็น public
  });
});
