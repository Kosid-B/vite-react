import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  provenance ของสิทธิ์ (entitlement) ต้องตามการเขียนของเราเองเสมอ
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 ที่มา: Codex เจอ **P1** บน PR #505 แล้วเราไล่ยืนยันเองครบสายเมื่อ 24 ธ.ค. 2569
 *
 * กลไกของบั๊ก (ยืนยันทีละชั้น ไม่ได้เชื่อตามรายงาน):
 *   ① `ceoStripeWebhookHandler.ts` สร้าง client ด้วย `SUPABASE_SERVICE_ROLE_KEY`
 *      ⇒ `request.jwt.claims.role = 'service_role'`
 *   ② trigger `trg_sync_workspace_plan` (migration 0035) ยิง **ทุกครั้งที่ service_role เขียน**
 *      `workspace_state.data` และสั่ง `updated_at = now()` **โดยไม่สนว่าแพ็กเปลี่ยนไหม**
 *   ③ ใน rpc `ceo_stripe_reconcile_invoice_v2` การเขียน `workspace_state` เป็น **แบบไม่มีเงื่อนไข**
 *      แต่ `entitlement_updated_at` ถูกตั้งเฉพาะใน branch ที่ให้/ถอนสิทธิ์
 *   ④ `now()` เป็น **เวลาเริ่ม transaction** (คงที่ทั้ง transaction) ⇒ ใน branch พวกนั้นสองค่าเท่ากันพอดี
 *      ⇒ ด่าน provenance ด้านบนผ่าน — **และนั่นคือเหตุผลที่บั๊กนี้มองไม่เห็นจนกว่าจะมี replay**
 *   ⑤ ตอน Stripe ส่ง invoice เดิมซ้ำในอีก transaction: ไม่มี branch ไหนรัน
 *      ⇒ `workspace_plan.updated_at` ขยับ (จาก ②) แต่ `entitlement_updated_at` ไม่ขยับ
 *      ⇒ ครั้งถัดไปด่าน provenance คืน `'recorded'` **ตลอดไป** = ต่ออายุ/คืนเงินเงียบ ๆ ไม่ทำงาน
 *      และการจัดการ subscription ใช้ไม่ได้ เพราะมันต้องการสองค่านี้ตรงกัน
 *
 * 🔴 ทำไมต้องเป็นด่านแบบ "อ่านโครง SQL":
 *    แฮร์เนสออฟไลน์ของ #505 (`scripts/verify-ceo-*.mjs`) รัน **handler ฝั่ง TS** ด้วย adapter สังเคราะห์
 *    ⇒ ไม่มีอะไรรัน SQL เลยสักบรรทัด · และเซสชันคลาวด์ไม่มี Postgres ให้รัน
 *    ⇒ พิสูจน์ด้วยการ "รันจริง" ไม่ได้ ⇒ สิ่งที่ทำได้คือ **ล็อกค่าคงที่เชิงโครงสร้าง**
 *    ⚠️ พูดให้ตรง: ด่านนี้ยืนยันว่า **มีคำสั่ง sync อยู่หลังการเขียน** ไม่ได้ยืนยันว่า
 *       Postgres ให้ผลลัพธ์ตามนั้น — นั่นต้องรันบนฐานจริงซึ่งอยู่นอกมือเซสชันนี้
 */

const root = resolve(__dirname, '../../..');
const RECONCILE = 'supabase/migrations/20261221144500_ceo_stripe_invoice_refund_reconcile.sql';
const reconcileSql = readFileSync(resolve(root, RECONCILE), 'utf8');
const aiUsageSql = readFileSync(resolve(root, 'supabase/migrations/0035_ai_usage.sql'), 'utf8');

/** ตัดคอมเมนต์ SQL (`-- …`) ออกก่อนตรวจ — คำอธิบายต้องซื้อด่านนี้ไม่ได้ */
function sqlCode(sql: string): string {
  return sql
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n');
}

/** ดึงเนื้อฟังก์ชัน plpgsql ตามชื่อ — คืน '' เมื่อหาไม่เจอ (ให้เทสต์ล้มแทนที่จะผ่านเงียบ) */
function functionBody(sql: string, name: string): string {
  const start = sql.indexOf(`create function public.${name}(`);
  if (start < 0) return '';
  const begin = sql.indexOf('begin', start);
  const end = sql.indexOf('end $$;', begin);
  if (begin < 0 || end < 0) return '';
  return sql.slice(begin, end);
}

/** ตำแหน่งคำสั่งที่เขียน `workspace_state.data` และตำแหน่งคำสั่งที่ sync provenance */
function provenanceShape(body: string) {
  const code = sqlCode(body);
  const write = code.search(/update\s+public\.workspace_state\s+set\s+data\s*=/i);
  // sync = อัปเดต entitlement_updated_at โดย "อ่านค่าจาก workspace_plan" (ไม่ใช่ now() ของ branch)
  const sync = code.search(
    /update\s+public\.ceo_stripe_checkout_intents[\s\S]{0,200}?entitlement_updated_at\s*=\s*\w+\.updated_at[\s\S]{0,200}?public\.workspace_plan/i,
  );
  return { write, sync, code };
}

describe('ข้อเท็จจริงที่บั๊กนี้ยืนอยู่บน — ต้องยังจริง ไม่งั้นเหตุผลของด่านเปลี่ยน', () => {
  it('trigger ของ 0035 ยิงเมื่อ service_role เขียน workspace_state.data', () => {
    const code = sqlCode(aiUsageSql);
    expect(code).toMatch(/create trigger trg_sync_workspace_plan/i);
    expect(code).toMatch(/after insert or update of data on public\.workspace_state/i);
    expect(code).toMatch(/v_role\s*=\s*'service_role'/);
  });

  it('🔴 trigger ดัน `updated_at = now()` แม้แพ็กไม่เปลี่ยน — นี่คือต้นเหตุ', () => {
    const code = sqlCode(aiUsageSql);
    expect(
      code,
      'ถ้า trigger ถูกแก้ให้ดัน updated_at เฉพาะตอนแพ็กเปลี่ยน ให้กลับมาทบทวนด่านนี้ใหม่',
    ).toMatch(/on conflict \(workspace_id\) do update set plan = excluded\.plan, updated_at = now\(\)/i);
  });

  it('ผู้เรียก rpc ใช้ service_role จริง (ไม่งั้น trigger ไม่ยิง และเรื่องนี้ไม่เกิด)', () => {
    const handler = readFileSync(
      resolve(root, 'supabase/functions/_shared/ceoStripeWebhookHandler.ts'),
      'utf8',
    );
    expect(handler).toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(handler).toContain('ceo_stripe_reconcile_invoice_v2');
  });
});

describe('ceo_stripe_reconcile_invoice_v2 — ทุกการเขียนต้องพา provenance ไปด้วย', () => {
  const body = functionBody(reconcileSql, 'ceo_stripe_reconcile_invoice_v2');

  it('อ่านเนื้อฟังก์ชันเจอจริง (กันผ่านเพราะหาไฟล์/ฟังก์ชันไม่เจอ)', () => {
    expect(body.length, `หาเนื้อ ceo_stripe_reconcile_invoice_v2 ใน ${RECONCILE} ไม่เจอ`).toBeGreaterThan(500);
  });

  it('ฟังก์ชันนี้ "เทียบ provenance" จริง — ถ้าไม่เทียบ ด่านนี้ก็ไม่มีความหมาย', () => {
    const code = sqlCode(body);
    expect(code).toMatch(/v_plan_updated\s+is\s+distinct\s+from\s+v_expected_updated/i);
  });

  it('🔴 ต้องมีการ sync provenance จาก workspace_plan "หลัง" การเขียน workspace_state', () => {
    const { write, sync } = provenanceShape(body);
    expect(write, 'ไม่เจอคำสั่งเขียน workspace_state.data — โครงเปลี่ยนไป ให้ทบทวนด่านนี้').toBeGreaterThan(-1);
    expect(
      sync,
      'เขียน workspace_state แล้วไม่ได้ sync entitlement_updated_at จาก workspace_plan ' +
        '⇒ replay invoice ซ้ำจะทำให้ provenance หลุดกันถาวร (P1 · PR #505)',
    ).toBeGreaterThan(-1);
    expect(sync, 'คำสั่ง sync ต้องอยู่ "หลัง" การเขียน ไม่งั้นมันอ่านค่าก่อน trigger ดัน').toBeGreaterThan(write);
  });
});

describe('ด่านนี้จับของจริงได้ ไม่ใช่เขียวเพราะไฟล์วันนี้', () => {
  const guard = (sqlBody: string) => {
    const { write, sync } = provenanceShape(sqlBody);
    return write > -1 && sync > write;
  };

  const WRITE = `  update public.workspace_state set data=jsonb_set(coalesce(v_data,'{}'::jsonb),'{subscription}',v_sub),updated_at=now()
    where workspace_id=v_workspace;`;
  const SYNC = `  update public.ceo_stripe_checkout_intents c set entitlement_updated_at=wp.updated_at
    from public.workspace_plan wp
    where c.id=p_intent and wp.workspace_id=v_workspace;`;

  it('🔴 รูปร่าง "ก่อนแก้" (เขียนอย่างเดียว) ต้องไม่ผ่าน', () => {
    expect(guard(`begin\n${WRITE}\n  return 'duplicate';\n`)).toBe(false);
  });

  it('รูปร่าง "หลังแก้" ต้องผ่าน', () => {
    expect(guard(`begin\n${WRITE}\n${SYNC}\n  return 'duplicate';\n`)).toBe(true);
  });

  it('🔴 sync ที่อยู่ "ก่อน" การเขียน ต้องไม่ผ่าน (อ่านค่าก่อน trigger ดัน = ไม่แก้อะไร)', () => {
    expect(guard(`begin\n${SYNC}\n${WRITE}\n  return 'duplicate';\n`)).toBe(false);
  });

  it('🔴 คอมเมนต์ที่พูดถึงการ sync ต้องซื้อด่านไม่ได้', () => {
    const commented = SYNC.split('\n')
      .map((l) => `  -- ${l.trim()}`)
      .join('\n');
    expect(guard(`begin\n${WRITE}\n${commented}\n  return 'duplicate';\n`)).toBe(false);
  });

  it('🔴 ตั้ง entitlement_updated_at=now() เฉย ๆ ไม่นับเป็น sync — branch ที่ไม่รันก็ยังไม่รัน', () => {
    const fake = `  update public.ceo_stripe_checkout_intents set entitlement_updated_at=now() where id=p_intent;`;
    expect(guard(`begin\n${WRITE}\n${fake}\n  return 'duplicate';\n`)).toBe(false);
  });
});
