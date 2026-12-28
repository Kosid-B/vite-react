// สัญญา CORS ระหว่างเบราว์เซอร์กับ edge function — ด่านที่เกิดจากความผิดจริง (Codex P1 · 25 ธ.ค. 2569)
//
// 🔴 ความผิด: `stripe-create-checkout` / `verify-slip` / `verify-topup-slip` ตอบ preflight ว่าอนุญาตแค่
//    `authorization, content-type` ⇒ **เบราว์เซอร์บล็อก POST ตั้งแต่ก่อนถึงเซิร์ฟเวอร์** ⇒ ปุ่มจ่ายเงินตายเงียบ
//    ทั้งที่โค้ดฝั่งเซิร์ฟเวอร์ถูกทุกบรรทัด · ทดสอบด้วย curl ไม่เจอ เพราะ curl ไม่ทำ preflight
//
// 🔑 เหตุที่ต้องมี `apikey` + `x-client-info`: `supabase.functions.invoke` ไม่ได้ยิง fetch เปล่า ๆ —
//    custom fetch ของ supabase-js `headers.set("apikey", …)` เสมอ และ client headers มี `X-Client-Info`
//    (ตรวจจาก `node_modules/@supabase/supabase-js/dist/index.mjs` + `functions-js/FunctionsClient.js`)
//    ⇒ ทั้งสองเป็น header ที่ไม่ใช่ simple header ⇒ เข้า `Access-Control-Request-Headers` ของ preflight
//
// ด่านนี้อ่าน **ไฟล์จริงทั้งสองฝั่ง**: หาชื่อฟังก์ชันที่ถูกเรียกจากเบราว์เซอร์ใน `src/` เอง
// แล้วเปิด `supabase/functions/<ชื่อ>/index.ts` ตรวจ allowlist ⇒ เพิ่มการเรียกใหม่แล้วลืมแก้ CORS = แดงทันที
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(process.cwd(), 'src');
const FUNCTIONS = join(process.cwd(), 'supabase', 'functions');

/** header ที่ supabase-js ส่งเองทุกครั้ง + ที่ invoke ใช้ — ขาดตัวใดตัวหนึ่ง = เบราว์เซอร์บล็อก */
const REQUIRED_HEADERS = ['authorization', 'x-client-info', 'apikey', 'content-type'] as const;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === '__tests__' || name === 'node_modules') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

/** ชื่อฟังก์ชันที่โค้ดฝั่งเบราว์เซอร์เรียกจริง (ทั้ง functions.invoke และตัวห่อ invokeFn) */
function invokedFromBrowser(): string[] {
  const re = /(?:functions\.invoke|invokeFn)\s*(?:<[^>]*>)?\(\s*['"]([a-z0-9-]+)['"]/g;
  const names = new Set<string>();
  for (const file of walk(SRC)) {
    const code = readFileSync(file, 'utf8');
    for (const m of code.matchAll(re)) names.add(m[1]);
  }
  // Dynamic checkout selection must be covered in addition to literal invokes.
  const billing = readFileSync(join(SRC, 'pages', 'Billing.tsx'), 'utf8');
  expect(billing).toMatch(/const stripeCheckoutEndpoint = stripeCheckoutFunctionName\(\)/);
  expect(billing).toMatch(/functions\.invoke\(stripeCheckoutEndpoint\s*,/);
  const selector = readFileSync(join(SRC, 'lib', 'qaStripePreview.ts'), 'utf8');
  const fn = selector.match(/export function stripeCheckoutFunctionName\(\)[\s\S]*?\n\}/);
  expect(fn, 'missing dynamic checkout selector').toBeTruthy();
  for (const m of fn![0].matchAll(/['"]([a-z0-9-]+-checkout)['"]/g)) names.add(m[1]);
  return [...names].sort();
}

/** Resolve the real shared implementation of the two thin checkout entrypoints. */
function handlerCode(fn: string): string {
  const entry = readFileSync(join(FUNCTIONS, fn, 'index.ts'), 'utf8');
  if (fn === 'stripe-create-checkout' || fn === 'ceo-stripe-qa-create-checkout') {
    const mode = fn === 'stripe-create-checkout' ? 'standard' : 'dedicated-qa';
    expect(entry).toMatch(/import\s+\{\s*ceoStripeCheckoutHandler\s*\}\s+from\s+["']\.\.\/_shared\/ceoStripeCheckoutHandler\.ts["']/);
    expect(entry).toContain(`Deno.serve(ceoStripeCheckoutHandler("${mode}"))`);
    return readFileSync(join(FUNCTIONS, '_shared', 'ceoStripeCheckoutHandler.ts'), 'utf8');
  }
  return entry;
}

function allowHeadersOf(fn: string): string {
  const code = handlerCode(fn);
  const m = code.match(/["']Access-Control-Allow-Headers["']\s*:\s*["']([^"']+)["']/);
  expect(m, `${fn}: ไม่พบ Access-Control-Allow-Headers ในไฟล์จริง`).toBeTruthy();
  return m![1].toLowerCase();
}

describe('CORS ของ edge function ที่เบราว์เซอร์เรียก', () => {
  const names = invokedFromBrowser();

  it('หาการเรียกจาก src/ ได้จริง (ด่านนี้ต้องไม่กลายเป็น no-op)', () => {
    expect(names.length).toBeGreaterThanOrEqual(8);
    // ท่อรับเงินทั้งสามทางต้องอยู่ในรายการเสมอ — ถ้าหาย แปลว่า regex หรือโค้ดเปลี่ยน ไม่ใช่ว่าปลอดภัยขึ้น
    for (const fn of ['stripe-create-checkout', 'ceo-stripe-qa-create-checkout', 'verify-slip', 'verify-topup-slip']) {
      expect(names, `หาการเรียก ${fn} จาก src/ ไม่เจอ`).toContain(fn);
    }
  });

  it.each(invokedFromBrowser())('%s อนุญาต header ที่ supabase-js ส่งเองครบ', (fn) => {
    const allowed = allowHeadersOf(fn);
    for (const h of REQUIRED_HEADERS) {
      expect(allowed, `${fn}: preflight ไม่อนุญาต "${h}" ⇒ เบราว์เซอร์จะบล็อกคำขอนี้`).toContain(h);
    }
  });

  it('ท่อรับเงินต้องรับ POST และ OPTIONS (preflight ต้องมีคนตอบ)', () => {
    for (const fn of ['stripe-create-checkout', 'ceo-stripe-qa-create-checkout', 'verify-slip', 'verify-topup-slip']) {
      const code = handlerCode(fn);
      expect(code).toMatch(/Access-Control-Allow-Methods["']\s*:\s*["'][^"']*POST/i);
      expect(code, `${fn}: ไม่มีสาขาตอบ OPTIONS`).toMatch(/req\.method\s*===\s*["']OPTIONS["']/);
    }
  });
});
