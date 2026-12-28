// ด่านกันประตูเปิดทิ้งไว้ — fail-closed เสมอเมื่อไม่มี secret (Codex P1 · 25 ธ.ค. 2569 · ledger #130)
//
// 🔴 ความผิด: ปลายทางสาธารณะ (`verify_jwt = false`) เขียนด่านเป็น
//      `if (SECRET && given !== SECRET) return 403`
//    ⇒ **ไม่มี secret = ไม่ตรวจอะไรเลย** ⇒ ใครก็ได้ POST `paid:true` + `plan_id:"scale"`
//    เข้า `promptpay-webhook` แล้วได้แพ็กที่ไม่ได้จ่าย (เขียนด้วย service role + อัปเดต mirror ที่ระบบเชื่อถือ)
//    ตัวเดียวกันนี้เปิด `billing-cron` (ตัด/ต่ออายุทั้งระบบ) และท่อส่งอีเมลทุกตัวให้คนนอกสั่งทำงานได้
//
// 🟢 วัดจริงบน production 25 ธ.ค. 2569: `WEBHOOK_SECRET` และ `CRON_SECRET` **ถูกตั้งไว้แล้ว**
//    (ยิง secret ผิดใส่ `promptpay-webhook` → 403 · ใส่ `checkup-report` → 403)
//    ⇒ ประตูยัง **ไม่ได้เปิด** วันนี้ · แต่ลบ/ล้าง secret เมื่อไร เปิดทันทีโดยไม่มีอะไรเตือน
//    ⇒ รูปแบบที่ถูกคือ fail-closed: ไม่มี secret = ปฏิเสธ (แบบที่ `xendit-webhook`/`backup-export` ทำอยู่แล้ว)
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const FUNCTIONS = join(process.cwd(), 'supabase', 'functions');
const CONFIG = join(process.cwd(), 'supabase', 'config.toml');

/** ฟังก์ชันที่ประกาศ verify_jwt = false ใน config.toml ตัวจริง = เปิดรับคนนอก */
function publicFunctions(): string[] {
  const toml = readFileSync(CONFIG, 'utf8');
  const out: string[] = [];
  let current = '';
  for (const raw of toml.split('\n')) {
    const line = raw.trim();
    const header = line.match(/^\[functions\.([a-z0-9-]+)\]$/);
    if (header) { current = header[1]; continue; }
    if (current && /^verify_jwt\s*=\s*false$/.test(line)) { out.push(current); current = ''; }
  }
  return out.sort();
}

/** ตัดคอมเมนต์ก่อนสแกน — ไม่งั้นคำอธิบายของตัวเองกลายเป็นผลบวกปลอม */
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');

/** รูปแบบ fail-open: `if (SECRET && ... !== SECRET)` หรือ `if (SECRET) { …ตรวจ… }` */
const FAIL_OPEN = [
  /if\s*\(\s*([A-Za-z_][A-Za-z0-9_]*(?:SECRET|TOKEN|secret|token)[A-Za-z0-9_]*)\s*&&\s*[^)]*!==\s*\1\s*\)/,
  /if\s*\(\s*([A-Za-z_][A-Za-z0-9_]*(?:SECRET|TOKEN)[A-Za-z0-9_]*)\s*\)\s*\{/,
];

describe('ด่าน secret ของปลายทางสาธารณะต้อง fail-closed', () => {
  const names = publicFunctions();

  it('อ่าน config.toml ได้จริงและเจอปลายทางสาธารณะ (ด่านนี้ต้องไม่เป็น no-op)', () => {
    expect(names.length).toBeGreaterThanOrEqual(10);
    expect(names).toContain('promptpay-webhook');
    expect(names).toContain('billing-cron');
  });

  it.each(publicFunctions().filter((n) => existsSync(join(FUNCTIONS, n, 'index.ts'))))(
    '%s ไม่มีด่านแบบ fail-open',
    (fn) => {
      const code = stripComments(readFileSync(join(FUNCTIONS, fn, 'index.ts'), 'utf8'));
      for (const re of FAIL_OPEN) {
        const hit = code.match(re);
        expect(
          hit,
          `${fn}: ด่านเปิดเมื่อไม่มี secret — "${hit?.[0]}" ⇒ ลบ secret เมื่อไร ใครก็เรียกได้ทันที`,
        ).toBeNull();
      }
    },
  );

  it('ท่อที่ "เปิดแพ็ก/ตัดสิทธิ์" ต้องปฏิเสธเมื่อ secret ว่าง — ตรวจรูปประโยคตรง ๆ', () => {
    const must: Array<[string, RegExp]> = [
      ['promptpay-webhook', /if\s*\(\s*!WEBHOOK_SECRET\s*\|\|/],
      ['billing-cron', /if\s*\(\s*!CRON_SECRET\s*\|\|/],
      ['backup-export', /if\s*\(\s*!CRON_SECRET\s*\|\|/],
      ['xendit-webhook', /if\s*\(\s*!CALLBACK_TOKEN\s*\|\|/],
      ['hubspot-sync', /if\s*\(\s*!CRON_SECRET\s*\)\s*return/],
    ];
    for (const [fn, re] of must) {
      const code = stripComments(readFileSync(join(FUNCTIONS, fn, 'index.ts'), 'utf8'));
      expect(code, `${fn}: ไม่พบด่าน fail-closed`).toMatch(re);
    }
  });

  it('`stripe-webhook` ยังปฏิเสธเมื่อคีย์ไม่ครบ (503 not_configured)', () => {
    const code = stripComments(readFileSync(join(FUNCTIONS, 'stripe-webhook', 'index.ts'), 'utf8'));
    expect(code).toMatch(/if\s*\(\s*!STRIPE_SECRET_KEY\s*\|\|\s*!WEBHOOK_SECRET\s*\)/);
  });
});
