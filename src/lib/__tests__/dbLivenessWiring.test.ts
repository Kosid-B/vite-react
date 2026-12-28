import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/* ด่านเฝ้า "กลไกเฝ้าฐาน" (ledger #126)
 *
 * 🔴 ทำไมต้องเฝ้าตัวกลไกเอง: บทเรียน `shipped-not-written` —
 *    เครื่องมือทุกตัว (tsc/vitest/eslint) ตรวจว่า "โค้ดถูก" ไม่มีตัวไหนตรวจว่า
 *    "โค้ดถูกเรียกใช้" ⇒ ถอด cron ออกจาก wrangler.jsonc แล้วทุกอย่างยังเขียว
 *    และชีพจรก็หยุดเต้นโดยไม่มีใครรู้ — ซึ่งคือความผิดชุดเดียวกับที่กลไกนี้แก้
 */

const root = resolve(__dirname, '../../..');
const server = readFileSync(resolve(root, 'src/server.ts'), 'utf8');
const wrangler = readFileSync(resolve(root, 'wrangler.jsonc'), 'utf8');

/** ตัดคอมเมนต์ออกก่อนสแกน — ไม่งั้นได้ผลบวกปลอมจากคอมเมนต์ที่อธิบายโค้ดเก่าของตัวเอง
 *  (บทเรียนเดียวกับ `ownershipBoundary.test.ts` ที่เคยจับ SQL ในคอมเมนต์ตัวเอง) */
const serverCode = server.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('สายเชื่อมของด่านเฝ้าฐาน', () => {
  it('Worker ต้องมีเส้นทาง /api/health/db', () => {
    expect(server, 'ไม่มีเส้นทางนี้ = ถามสถานะฐานไม่ได้เลย').toContain("'/api/health/db'");
  });

  it('ต้องใช้ตัวตัดสินกลาง ห้ามตัดสินเองในไฟล์ Worker', () => {
    expect(server).toMatch(/from '\.\/lib\/dbLiveness'/);
    expect(server, 'ต้องเรียก liveness() ไม่ใช่เขียนเงื่อนไขซ้ำ').toMatch(/liveness\(\{/);
  });

  it('🔴 คำตอบของด่านต้องห้าม cache — ด่านที่ตอบค่าเก่าคือด่านที่โกหก', () => {
    const i = server.indexOf("'/api/health/db'");
    expect(server.slice(i, i + 1400)).toMatch(/'cache-control': 'no-store'/);
  });

  it('🔴 สถานะ HTTP ต้องมาจาก httpStatusFor() ห้าม Worker ตัดสินเอง', () => {
    // รอบแรกเทสต์ข้อนี้ตรวจแค่ว่ามีสตริง 'status: l.verdict ===' กับ '503' อยู่ในไฟล์
    // ⇒ ปล่อยผ่านเงื่อนไขที่ให้ `answering` ตอบ 200 (บั๊กที่ Codex จับได้บน PR #513)
    // ⇒ ย้ายการตัดสินเข้าโมดูลที่เทสต์พฤติกรรมได้ แล้วด่านนี้เฝ้าแค่ว่า "ใช้ตัวนั้นจริงไหม"
    const i = server.indexOf("'/api/health/db'");
    const block = server.slice(i, i + 1400);
    expect(block, 'ต้องเรียก httpStatusFor(l)').toMatch(/status: httpStatusFor\(l\)/);
    expect(block, 'ห้ามเขียนเงื่อนไข verdict เองในไฟล์ Worker').not.toMatch(/status:[^,]*verdict ===/);
  });

  it('probe ต้องพยายาม "เขียน" ก่อน แล้วถอยไป "อ่าน" เฉพาะตอน 404', () => {
    expect(server).toContain('rpc/probe_db_write');
    const i = server.indexOf('async function probeDb');
    const body = server.slice(i, server.indexOf('export default', i));
    expect(body, 'ต้องถอยเฉพาะเมื่อ rpc ไม่มี (404) เท่านั้น').toMatch(/res\.status !== 404/);
  });

  it('🔴 cron ต้องใช้เกณฑ์เดียวกับ endpoint — isProven() ไม่ใช่เงื่อนไขของตัวเอง', () => {
    // บั๊กตัวเดียวกันเคยอยู่สองที่: endpoint ตอบ 200 ให้ `answering` และ cron ก็เงียบให้ด้วย
    // ⇒ แก้ที่เดียวไม่พอ · ด่านนี้บังคับว่าทั้งไฟล์ห้ามตัดสิน verdict เอง
    const i = server.indexOf('async scheduled(');
    const block = server.slice(i, i + 1200);
    expect(block, 'cron ต้องตัดสินด้วย isProven(l)').toMatch(/!isProven\(l\)/);
    expect(serverCode, 'ห้ามเทียบ verdict กับสตริงเองที่ไหนในโค้ดจริงของ Worker')
      .not.toMatch(/verdict\s*[!=]==\s*'/);
  });

  it('🔴 ต้องมี cron ใน wrangler.jsonc และ scheduled handler ใน Worker', () => {
    expect(wrangler, 'ไม่มี cron = ชีพจรไม่เต้น = ความเงียบกลับไปไม่มีความหมายเหมือนเดิม')
      .toMatch(/"crons":\s*\[/);
    expect(server, 'มี cron แต่ไม่มีตัวรับ = Cloudflare เรียกแล้วไม่มีอะไรเกิดขึ้น')
      .toMatch(/async scheduled\(/);
  });

  it('ความถี่ของ cron ต้องถี่กว่าเหตุการณ์จริงที่เคยเกิดมาก (33 ชม.)', () => {
    const m = /"crons":\s*\[\s*"([^"]+)"/.exec(wrangler);
    expect(m).not.toBeNull();
    const minute = m![1].split(' ')[0];
    const every = /^\*\/(\d+)$/.exec(minute);
    expect(every, `cron ต้องเป็นแบบทุก N นาที — ได้ "${m![1]}"`).not.toBeNull();
    expect(Number(every![1]), 'ถี่กว่า 60 นาที').toBeLessThanOrEqual(60);
  });

  it('🔴 /api/health เดิมต้องบอกตรง ๆ ว่าไม่ได้ตรวจฐาน', () => {
    const i = server.indexOf("'/api/health'");
    expect(server.slice(i, i + 400), 'ด่านที่ดูเหมือนตรวจแต่ไม่ได้ตรวจ อันตรายกว่าไม่มีด่าน')
      .toMatch(/ไม่ได้ตรวจฐาน/);
  });

  it('migration ของ probe ต้องอยู่ในรีโป และชื่อเป็น timestamp ตาม ADR-0017', () => {
    const files = readdirSync(resolve(root, 'supabase/migrations'));
    const f = files.filter((x) => x.includes('liveness_probe'));
    expect(f.length, 'ไม่มีไฟล์ migration = แก้ฐานโดยไม่มีไฟล์คู่กัน (ledger #108)').toBe(1);
    expect(f[0], 'ต้องเป็น <timestamp>_<ชื่อ>.sql').toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    const sql = readFileSync(resolve(root, 'supabase/migrations', f[0]), 'utf8');
    expect(sql, 'ตารางต้องโตไม่ได้').toMatch(/check \(id\)/);
    expect(sql, 'ต้องปิด anon ไม่ให้แตะตารางตรง').toMatch(/revoke all on public\.liveness_probe/);
    expect(sql, 'rpc ต้องเขียนจริง').toMatch(/update public\.liveness_probe/);
  });
});
