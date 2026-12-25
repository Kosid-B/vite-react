// ด่าน: subscription ต้องเป็นของเซิร์ฟเวอร์ — client ที่ถือของเก่าเขียนทับไม่ได้
//
// 🔴 บั๊กที่ปิด (Codex P1 บน PR #516): webhook เขียน subscription โดยไม่ขยับ `rev`
//    ⇒ แท็บที่เปิดค้างอีกเครื่องเซฟ snapshot ของตัวเองทับ = แพ็กที่เพิ่งจ่ายหาย พร้อมใบเสร็จ
//
// ⚠️ เทสต์นี้รันฐานข้อมูลไม่ได้ (ไม่มี Postgres ใน CI) ⇒ อ่าน **ไฟล์ migration ตัวจริง**
//    และบังคับคุณสมบัติที่ถ้าหายไปแล้วด่านจะใช้ไม่ได้ · การพิสูจน์ว่าทำงานจริงทำบน production
//    ด้วยการสวมบทผู้ใช้ใน SQL (บันทึกไว้ใน CLAUDE.md) — เทสต์นี้กันการ "ถอยกลับ" เท่านั้น
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = 'supabase/migrations';
const file = readdirSync(DIR).find(f => f.includes('ws_subscription_server_owned'));

describe('subscription เป็นของเซิร์ฟเวอร์ (migration ตัวจริง)', () => {
  it('ไฟล์ migration ต้องยังอยู่', () => {
    expect(file, 'หา migration ws_subscription_server_owned ไม่เจอ').toBeTruthy();
  });

  const sql = file ? readFileSync(`${DIR}/${file}`, 'utf8') : '';
  const code = sql.replace(/^\s*--.*$/gm, '');   // ตัดคอมเมนต์ก่อนสแกน (กันผลบวกปลอมจากคำอธิบายตัวเอง)

  it('ต้องเป็น trigger ไม่ใช่ด่านใน RPC อย่างเดียว (wsSave มีทาง fallback upsert ตรง ๆ)', () => {
    expect(code).toMatch(/before\s+insert\s+or\s+update\s+of\s+data\s+on\s+public\.workspace_state/i);
    expect(code).toMatch(/execute\s+function\s+public\.guard_workspace_subscription\(\)/i);
  });

  it('BEFORE เท่านั้น — AFTER จะทำให้ mirror workspace_plan ถูกตั้งจากค่าที่ยังไม่ผ่านด่าน', () => {
    expect(code).not.toMatch(/create\s+trigger\s+trg_guard_ws_subscription[\s\S]*?\bafter\b/i);
  });

  it('แยกเซิร์ฟเวอร์จาก client ด้วย role ใน JWT แบบเดียวกับ sync_workspace_plan', () => {
    expect(code).toMatch(/request\.jwt\.claims/);
    expect(code).toMatch(/v_role\s*=\s*'service_role'/);
  });

  it('เซิร์ฟเวอร์เขียน = ขยับตัวนับ · ห้ามเชื่อค่า srvRev ที่ client ส่งมาอย่างเดียว', () => {
    expect(code).toMatch(/srvRev/);
    expect(code).toMatch(/greatest\(\s*v_old\s*,\s*v_new\s*\)\s*\+\s*1/);
  });

  it('client ที่ถือของเก่า → คง subscription ของเซิร์ฟเวอร์ไว้ (ไม่ใช่ปฏิเสธทั้งก้อน)', () => {
    expect(code).toMatch(/v_old\s*>\s*v_new/);
    expect(code).toMatch(/jsonb_set\([\s\S]*?'\{subscription\}'/);
  });

  it('🔑 ต้องกันค่าที่ไม่ใช่ตัวเลข — client ส่ง "abc" แล้วทั้ง transaction ล้มไม่ได้', () => {
    expect(code).toMatch(/~\s*'\^\[0-9\]\{1,15\}\$'/);
    // ห้าม cast ตรง ๆ โดยไม่ผ่านด่าน regex
    const rawCast = /->>\s*'srvRev'\s*\)?\s*::bigint/.test(code);
    expect(rawCast, 'cast srvRev ตรง ๆ = client ส่งค่าขยะมาแล้วเซฟไม่ได้ทั้งก้อน').toBe(false);
  });

  // 🔴 สองข้อนี้มาจากการรีวิวของอีกเธรด 25 ธ.ค. 69 — ทั้งคู่เป็น "ด่านที่ทำให้เซฟไม่ได้"
  //    ซึ่งอันตรายกว่าบั๊กที่ด่านนี้ตั้งมากัน ⇒ ต้องล็อกไว้ ไม่ใช่แค่แก้แล้วผ่านไป
  it('🔑 request.jwt.claims ที่เป็นสตริงว่างต้องไม่ทำให้การเขียนล้ม (connection ที่ใช้ซ้ำ)', () => {
    expect(code).toMatch(/nullif\(\s*current_setting\('request\.jwt\.claims',\s*true\s*\)\s*,\s*''\s*\)/);
    // ห้าม cast ผลของ current_setting ตรง ๆ โดยไม่ผ่าน nullif
    const rawCast = /current_setting\('request\.jwt\.claims',\s*true\)\s*\)?\s*::jsonb/.test(code);
    expect(rawCast, "''::jsonb = error ⇒ เซฟ workspace_state ไม่ได้ทั้งก้อน").toBe(false);
  });

  it('🔑 ตัวนับขยับเฉพาะตอน subscription เปลี่ยนจริง — ไม่ใช่ทุกครั้งที่ service_role เขียน', () => {
    expect(code).toMatch(/is\s+distinct\s+from/i);
    expect(code).toMatch(/tg_op\s*=\s*'INSERT'/);
  });

  it('🔑 srvRev ต้องถูกจำกัดจำนวนหลัก — ตัวเลขล้วนที่ล้น bigint ทำให้เซฟไม่ได้ทั้งก้อน', () => {
    // '9223372036854775808' ผ่าน /^[0-9]+$/ แต่ cast เป็น bigint ไม่ได้ ⇒ transaction ล้ม
    expect(code).toMatch(/~\s*'\^\[0-9\]\{1,15\}\$'/);
    expect(code, 'regex ที่ไม่จำกัดหลัก = เปิดทางให้ค่าล้น bigint').not.toMatch(/~\s*'\^\[0-9\]\+\$'/);
  });

  it('🔑 verify-slip ต้องอ่านกลับจากฐาน ไม่ใช่ตอบก้อนในหน่วยความจำ (srvRev มาจาก trigger)', () => {
    const fn = readFileSync('supabase/functions/verify-slip/index.ts', 'utf8')
      .replace(/^\s*\/\/.*$/gm, '');
    // upsert ต้องพ่วง select เพื่อให้ได้แถวที่ trigger เขียน srvRev ลงไปแล้ว
    expect(fn).toMatch(/\.upsert\([\s\S]{0,400}?\.select\(/);
    // และห้ามตอบ subscription จาก state ที่ประกอบเอง
    expect(fn, 'ตอบ state.subscription = client ได้ของที่ไม่มี srvRev')
      .not.toMatch(/subscription:\s*state\.subscription/);
  });

  it('ต้องบอกทางย้อนกลับไว้ในไฟล์', () => {
    expect(sql).toMatch(/drop trigger[\s\S]*trg_guard_ws_subscription/i);
  });

  it('ห้ามแตะ 0040 — ด่านเรื่อง rev เป็นคนละชั้นกับด่านนี้', () => {
    expect(code).not.toMatch(/create or replace function public\.ws_save_state/i);
  });
});
