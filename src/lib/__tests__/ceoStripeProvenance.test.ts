import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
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

/** 🔴 นิยามฟังก์ชัน **ที่มีผลจริง** = ไฟล์ migration ตัวหลังสุดที่ `create or replace` มัน
 *  (migration เรียงตามชื่อไฟล์) — อ่าน 0035 ตรง ๆ = อ่าน "ของเดิม" ไม่ใช่ "ของที่ใช้อยู่" */
const MIG_DIR = resolve(root, 'supabase/migrations');
function effectiveDefinitionOf(fn: string): { file: string; sql: string } {
  const hit = readdirSync(MIG_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .filter((f) => new RegExp(`create or replace function public\\.${fn}\\b`, 'i')
      .test(readFileSync(resolve(MIG_DIR, f), 'utf8')));
  const file = hit.length ? hit[hit.length - 1] : '';
  return { file, sql: file ? readFileSync(resolve(MIG_DIR, file), 'utf8') : '' };
}
const syncPlan = effectiveDefinitionOf('sync_workspace_plan');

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

  /** 🔁 **ข้อนี้เคยยืนยันสิ่งตรงข้าม** — เคยล็อกว่า trigger ดัน `updated_at` แม้แพ็กไม่เปลี่ยน
   *  โดยเรียกมันว่า "ต้นเหตุ" ซึ่งถูกในเชิงวินิจฉัย แต่ผิดในเชิงสิ่งที่ควรคงไว้
   *  🔴 Codex เจอ P1 ข้อที่สามว่า **การ sync ใน transaction แก้ไม่ได้** เพราะงานอื่นเขียน
   *     `workspace_state` ด้วย service_role นอก transaction ได้ตลอดเวลา
   *     (ยืนยันแล้ว: `daily-ceo-report/index.ts:169` ใช้ SERVICE_ROLE client เขียน `workspace_state`)
   *  ⇒ แก้ที่ราก: `updated_at` ต้องแปลว่า "แพ็กเปลี่ยนเมื่อไร" ไม่ใช่ "มีใครเขียน state เมื่อไร"
   *  🟢 ปลอดภัยที่จะแคบลง: ไม่มีโค้ดแอปอ่าน `workspace_plan.updated_at` (อ่านแต่คอลัมน์ `plan`) */
  it('🔴 นิยามที่มีผลจริง ต้องดัน `updated_at` เฉพาะตอนแพ็กเปลี่ยน', () => {
    expect(syncPlan.file, 'หาไฟล์ที่นิยาม sync_workspace_plan ไม่เจอ').not.toBe('');
    const code = sqlCode(syncPlan.sql).replace(/\s+/g, ' ');
    expect(
      code,
      `นิยามที่มีผลอยู่ใน ${syncPlan.file} — ถ้ามันยังดัน updated_at ทุกครั้ง ด่าน provenance ` +
        'จะถูกงานอื่นที่เขียน workspace_state ด้วย service_role ทำพังได้ตลอดเวลา (P1 · PR #505)',
    ).toMatch(/updated_at = case when workspace_plan\.plan is distinct from excluded\.plan then excluded\.updated_at else workspace_plan\.updated_at end/i);
    // ค่าแพ็กยังต้อง mirror ทุกครั้งเหมือนเดิม — แคบแค่ timestamp ไม่ใช่แคบการ sync
    expect(code).toMatch(/set plan = excluded\.plan/i);
  });

  it('0035 ยังเป็นของเดิมที่ถูกแทนที่ (ไม่ได้แก้ migration ที่ apply ไปแล้ว)', () => {
    expect(sqlCode(aiUsageSql)).toMatch(
      /on conflict \(workspace_id\) do update set plan = excluded\.plan, updated_at = now\(\)/i,
    );
    expect(syncPlan.file, 'นิยามที่มีผลต้องมาจาก migration ตัวใหม่ ไม่ใช่ 0035').not.toBe('0035_ai_usage.sql');
  });

  it('เหตุผลของการแคบ timestamp ต้องอยู่ในไฟล์ migration จริง (ledger #41)', () => {
    expect(syncPlan.sql).toContain('daily-ceo-report');
    expect(syncPlan.sql).toContain('when the plan last changed');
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

/** ตำแหน่งของ "การคืนค่าแพ็กจาก mirror ที่เชื่อถือได้" ในเส้นทางบันทึกใบแจ้งหนี้อย่างเดียว */
function trustedPlanRestore(body: string) {
  const code = sqlCode(body).replace(/\s+/g, ' ');
  const write = code.search(/update\s+public\.workspace_state\s+set\s+data\s*=/i);
  // 🔁 รูปเดิมคือ `else … v_sub := v_sub || jsonb_build_object('plan',coalesce(v_plan…))`
  //    ตอนนี้แข็งกว่านั้น: เส้นทางบันทึกใบแจ้งหนี้อย่างเดียวตั้ง `v_plan_out` จาก mirror
  //    แล้วเอกสารถูก **ประกอบขึ้นใหม่** จากรายการคีย์ที่ประกาศชัด โดย `plan` มาจาก `v_plan_out`
  //    ⇒ ตรึงค่าคงที่ใหม่แทนรูปเดิม ไม่ใช่ยกเลิกด่าน
  const restore = code.search(/else[\s\S]{0,400}?v_plan_out\s*:=\s*coalesce\(\s*v_plan/i);
  const built = code.search(/jsonb_build_object\(\s*'plan'\s*,\s*v_plan_out/i);
  return { write, restore, built };
}

/** 🔴 **ช่องยกระดับสิทธิ์** — Codex เจอเป็น P1 ข้อที่สองบน PR #505 · ยืนยันเองครบสายแล้ว
 *
 *  `public.ws_save_state` (migration 0040) เป็น `security definer` และ `grant execute … to authenticated`
 *  ⇒ **สมาชิก workspace เขียน `workspace_state.data` ได้ทั้งก้อน** รวม `subscription.plan`
 *  ⇒ ตั้งเป็น `'scale'` เองได้ · การเขียนของสมาชิก **ไม่** ปลุก `trg_sync_workspace_plan`
 *     (trigger ทำงานเฉพาะ role = service_role) ⇒ mirror ที่เชื่อถือได้ยังไม่ขยับ **จึงยังดูปกติ**
 *  🔴 แต่เมื่อ rpc นี้ (service_role) เขียน `workspace_state` ซ้ำในเส้นทาง "บันทึกใบแจ้งหนี้อย่างเดียว"
 *     (replay / คืนเงินบางส่วน — ไม่มี branch ให้สิทธิ์ไหนรัน) มันเขียน `v_sub` ที่อ่านมาจาก JSON เดิม
 *     ⇒ ค่า plan ที่สมาชิกแก้เองถูกบันทึกโดย service_role ⇒ trigger คัดลอกเข้า `workspace_plan`
 *     ⇒ **ได้โควตาฝั่งเซิร์ฟเวอร์ของแพ็กที่ไม่ได้จ่ายเงิน**
 *  ⚠️ ด่าน provenance ด้านบนช่วยไม่ได้ เพราะมันเทียบ **mirror** ไม่ได้ตรวจค่า plan ใน JSON ที่กำลังจะเขียน
 *  ⚠️ และต้องพูดให้ตรง: การ sync provenance (แก้ P1 ข้อแรก) **ทำให้เส้นทางนี้ทำซ้ำได้เรื่อย ๆ**
 *     ของเดิม provenance จะเพี้ยนแล้วกั้นตัวเองไว้โดยบังเอิญ — ไม่ใช่การป้องกันที่ตั้งใจ แต่หายไปจริง
 *  ⇒ เส้นทางนี้ต้อง **คืนค่า plan จาก mirror** ก่อนเขียนเสมอ
 */
describe('🔴 เส้นทางบันทึกใบแจ้งหนี้อย่างเดียว ต้องไม่พาค่าแพ็กที่สมาชิกแก้เองไปถึง mirror', () => {
  const body = functionBody(reconcileSql, 'ceo_stripe_reconcile_invoice_v2');

  it('ข้อเท็จจริงที่ช่องนี้ยืนอยู่บน: สมาชิกเขียน workspace_state.data ได้จริง', () => {
    const save = readFileSync(resolve(root, 'supabase/migrations/0040_ws_save_compare_and_set.sql'), 'utf8');
    const code = sqlCode(save);
    expect(code).toMatch(/create or replace function public\.ws_save_state/i);
    expect(code).toMatch(/security definer/i);
    expect(code).toMatch(/grant execute on function public\.ws_save_state\(uuid, jsonb\) to authenticated/i);
    expect(code).toMatch(/set data = excluded\.data/i);
  });

  it('🔴 เส้นทางบันทึกใบแจ้งหนี้อย่างเดียว ต้องเอา plan มาจาก mirror และประกอบเอกสารใหม่', () => {
    const { write, restore, built } = trustedPlanRestore(body);
    expect(write).toBeGreaterThan(-1);
    expect(
      restore,
      'ไม่เจอการตั้ง v_plan_out จาก mirror ในเส้นทางที่ไม่มีการเปลี่ยนสิทธิ์ ⇒ สมาชิกตั้ง ' +
        'subscription.plan เองแล้วรอ service_role เขียนทับซ้ำ จะได้โควตาแพ็กที่ไม่ได้จ่ายเงิน (P1 · PR #505)',
    ).toBeGreaterThan(-1);
    expect(built, 'เอกสารต้องถูกประกอบใหม่โดย plan มาจาก v_plan_out').toBeGreaterThan(-1);
    expect(restore, 'ต้องตัดสินค่าก่อนประกอบเอกสาร').toBeLessThan(built);
    expect(built, 'ต้องประกอบเอกสารก่อนเขียน').toBeLessThan(write);
  });

  it('เหตุผลต้องอยู่ในไฟล์ SQL จริง ไม่ใช่แค่ในเทสต์ (ledger #41)', () => {
    expect(reconcileSql).toContain('ws_save_state');
    expect(reconcileSql).toContain('never paid for');
  });
});

/** การ "ตัดสินความเป็นเจ้าของสิทธิ์" ที่อ่านจาก JSON ซึ่งสมาชิกแก้ได้ — ต้องไม่มีเหลืออยู่เลย
 *  จับเฉพาะการ **เปรียบเทียบ** · การ *เขียน* ค่า `stripeSubscriptionId` ลง JSON ยังทำได้ตามปกติ */
function ownershipFromMutableJson(sql: string): string[] {
  const code = sqlCode(sql).replace(/\s+/g, ' ');
  const hits: string[] = [];
  for (const m of code.matchAll(/->>\s*'stripeSubscriptionId'\s*=\s*p_subscription/gi)) hits.push(m[0]);
  for (const m of code.matchAll(/subscription_id\s*=\s*v_sub\s*->>\s*'stripeSubscriptionId'/gi)) hits.push(m[0]);
  return hits;
}

/** 🔴 **ช่องหลบการถอนสิทธิ์** — Codex เจอเป็น P1 ข้อที่สี่บน PR #505 · ยืนยันเองแล้ว
 *
 *  สมาชิกล้างหรือเปลี่ยน `subscription.stripeSubscriptionId` ผ่าน `ws_save_state` ได้
 *  โดยไม่แตะ `workspace_plan` และไม่แตะ provenance ⇒ ดูเหมือนไม่มีอะไรเกิดขึ้น
 *  🔴 แล้วพอ webhook **คืนเงินเต็มจำนวน** หรือ **ยกเลิก** เข้ามา:
 *   · ตัวคืนเงิน: `v_scoped` เป็น false ⇒ คืน `'recorded'` ก่อนถึง branch ถอนสิทธิ์
 *     ⇒ **บันทึกการคืนเงินแล้ว แต่แพ็กที่จ่ายเงินยังอยู่** = คืนเงินแล้วยังได้ใช้ต่อ
 *   · ตัวยกเลิก: ด่านลดแพ็กอ่านค่าเดียวกัน ⇒ คืน `'canceled'` โดย **ไม่ได้ลดแพ็กจริง**
 *  ⇒ ผู้ใช้ "ยับยั้งการถอนสิทธิ์ของตัวเอง" ได้
 *
 *  🟢 แหล่งที่เชื่อถือได้มีอยู่แล้วแต่ไม่ได้ใช้: `v_intent` เป็น snapshot **ก่อน** การอัปเดต
 *     และด่าน mapping ที่หัวฟังก์ชันปฏิเสธ `p_subscription` ที่ขัดกับ `v_intent.subscription_id`
 *     ที่ไม่เป็น null อยู่แล้ว ⇒ `v_intent.subscription_id = p_subscription` แปลว่า
 *     "มีใบแจ้งหนี้ก่อนหน้าเปิดใช้ intent นี้กับ subscription นี้ไปแล้ว" ซึ่งสมาชิกแก้ไม่ได้
 */
describe('🔴 ความเป็นเจ้าของสิทธิ์ ต้องมาจาก intent ฝั่งเซิร์ฟเวอร์ ไม่ใช่ JSON ที่สมาชิกแก้ได้', () => {
  it('ไม่มีการตัดสินความเป็นเจ้าของจาก `stripeSubscriptionId` ใน JSON เหลืออยู่', () => {
    const hits = ownershipFromMutableJson(reconcileSql);
    expect(
      hits,
      'เทียบ stripeSubscriptionId จาก workspace_state เพื่อตัดสินสิทธิ์ ⇒ สมาชิกล้างค่าแล้ว ' +
        'ยับยั้งการคืนเงิน/ยกเลิกของตัวเองได้ (P1 · PR #505)',
    ).toEqual([]);
  });

  it('ตัวคืนเงินอ่านความเป็นเจ้าของจาก v_intent.subscription_id', () => {
    const code = sqlCode(functionBody(reconcileSql, 'ceo_stripe_reconcile_invoice_v2')).replace(/\s+/g, ' ');
    expect(code).toMatch(/v_scoped\s*:=\s*v_intent\.subscription_id\s*=\s*p_subscription/i);
    // ด่าน "มีเจ้าอื่นถืออยู่ไหม" ต้องอ่านจากตาราง intents ไม่ใช่จาก JSON
    expect(code).toMatch(/from public\.ceo_stripe_checkout_intents where workspace_id=v_workspace and state='active' and id<>p_intent/i);
  });

  it('ตัวยกเลิกก็ต้องอ่านจาก v_intent.subscription_id เช่นกัน', () => {
    const code = sqlCode(functionBody(reconcileSql, 'ceo_stripe_cancel_subscription_v2')).replace(/\s+/g, ' ');
    expect(code.length, 'หาเนื้อ ceo_stripe_cancel_subscription_v2 ไม่เจอ').toBeGreaterThan(200);
    expect(code).toMatch(/if v_intent\.subscription_id = p_subscription and/i);
  });

  it('การ "เขียน" stripeSubscriptionId ลง JSON ยังต้องทำได้ (ด่านนี้ห้ามเฉพาะการเทียบ)', () => {
    expect(sqlCode(reconcileSql)).toMatch(/'stripeSubscriptionId',p_subscription/);
    expect(ownershipFromMutableJson("v_sub := jsonb_build_object('stripeSubscriptionId',p_subscription);")).toEqual([]);
  });

  it('🔴 รูปร่างเดิมต้องถูกจับได้ (ยืนยันว่าด่านไม่ได้เขียวลอย ๆ)', () => {
    expect(ownershipFromMutableJson("v_scoped := v_sub->>'stripeSubscriptionId'=p_subscription;")).toHaveLength(1);
    expect(ownershipFromMutableJson("if v_state->'subscription'->>'stripeSubscriptionId'=p_subscription then")).toHaveLength(1);
    expect(ownershipFromMutableJson("where subscription_id=v_sub->>'stripeSubscriptionId' and state='active'")).toHaveLength(1);
    // คอมเมนต์ต้องซื้อด่านไม่ได้
    expect(ownershipFromMutableJson("-- v_scoped := v_sub->>'stripeSubscriptionId'=p_subscription")).toEqual([]);
  });

  it('เหตุผลต้องอยู่ในไฟล์ SQL จริง (ledger #41)', () => {
    expect(reconcileSql).toContain('veto their own revocation');
    expect(reconcileSql).toContain('never from workspace_state JSON');
  });
});

/** ชื่อตัวแปร/ตารางที่ถือ "ข้อมูลที่สมาชิกเขียนได้" ใน rpc สายเรียกเก็บเงิน
 *  (ทุกตัวมีต้นทางเดียวคือ `workspace_state.data` ซึ่ง `ws_save_state` ให้สมาชิกเขียนทั้งก้อน) */
const MEMBER_WRITABLE = ['workspace_state', 'v_data', 'v_sub', 'v_state'] as const;

/** ดึง "เงื่อนไขของ if/elsif ที่จบด้วย return" — คือจุดที่ข้ามการถอนสิทธิ์ได้
 *
 *  🔴 ทำไมเจาะเฉพาะรูปนี้: P1 ทั้งสี่ข้อของ PR #505 มีรากเดียวกัน — ตรรกะเรียกเก็บเงิน
 *     เชื่อ `workspace_state.data` ซึ่งสมาชิกเขียนได้ทั้งก้อน · และรูปที่ **อันตรายที่สุด**
 *     คือเงื่อนไขที่พา `return` ออกไปก่อนถึง branch ถอนสิทธิ์
 *     (คืนเงินแล้วแพ็กยังอยู่ · ยกเลิกแล้วไม่ลดแพ็ก)
 *  ⚠️ ขอบเขตที่พูดให้ตรง: ไม่ได้ห้ามอ่าน JSON **ทุกที่** — การอ่านเพื่อ *ประกอบค่าที่จะเขียน*
 *     (เช่น `case when jsonb_typeof(v_sub->'invoices')='array'` หรือ
 *      `if exists(... jsonb_array_elements(v_invoices) ...)` ที่เลือกว่าจะแทนที่หรือแทรกหน้า)
 *     ทำได้ เพราะมัน **ข้ามการถอนสิทธิ์ไม่ได้** · ของที่ข้ามได้คือเงื่อนไขที่ `return` */
function guardConditionsReadingMemberJson(body: string): string[] {
  const code = sqlCode(body).replace(/\s+/g, ' ');
  const out: string[] = [];
  // 🔴 `[^;]` สำคัญ: ถ้าใช้ `.*?` เฉย ๆ มันจะกินข้ามคำสั่งไปจนเจอ `then return` ที่อยู่ไกล
  //    แล้วอ่าน "ทั้งฟังก์ชัน" เป็นเงื่อนไขเดียว ⇒ ฟ้องทุกอย่าง (เจอจริงตอนเขียนเทสต์นี้เอง)
  //    เงื่อนไขของ plpgsql ไม่มี `;` อยู่ข้างใน จึงใช้ `;` เป็นขอบเขตได้
  for (const m of code.matchAll(/\b(?:if|elsif)\b([^;]*?)\bthen\s+return\b/gi)) {
    const cond = m[1];
    if (MEMBER_WRITABLE.some((v) => new RegExp(`\\b${v}\\b`).test(cond))) out.push(cond.trim());
  }
  return out;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  เส้นแบ่งแหล่งความจริงของสิทธิ์ — ทบทวนทั้ง rpc 24 ธ.ค. 2569
 * ═══════════════════════════════════════════════════════════════════════════
 * ไล่ครบ 7 ฟังก์ชันในสายเรียกเก็บเงินแล้ว ได้เส้นแบ่งสองชั้นที่ชัดเจน:
 *
 *  · `workspace_state.data.subscription` = **สิ่งที่แสดงผล** — สมาชิก *ทุกคน* เขียนได้ทั้งก้อน
 *    ผ่าน `ws_save_state` (security definer · grant to authenticated · `set data = excluded.data`)
 *  · `ceo_stripe_checkout_intents` / `ceo_stripe_paid_invoices` / `ceo_stripe_refunds` /
 *    `workspace_plan` = **สิทธิ์จริง** — service_role หรือ trigger เท่านั้นที่เขียนได้
 *
 * กฎสามข้อที่ตามมา (P1 ทั้งสี่ของ PR #505 คือการละเมิดข้อใดข้อหนึ่ง):
 *  ① ห้ามให้ค่าจาก `workspace_state.data` **ตัดสิน** อะไรในตรรกะเรียกเก็บเงิน  (P1 ②·④)
 *  ② ห้ามให้ค่าจาก `workspace_state.data` **ไหลเข้า** `workspace_plan`         (P1 ②)
 *  ③ `workspace_plan.updated_at` ต้องแปลว่า "แพ็กเปลี่ยนเมื่อไร"               (P1 ③)
 *
 * ⚠️ **สิ่งที่การทบทวนบอกว่า "ไม่ใช่ช่องโหว่" — เขียนไว้กันการแก้เกินจำเป็น**:
 *   · คีย์อื่นที่สมาชิกตั้งเอง (`status` · `currentPeriodEnd` · `trialEndDate`) รอดจากการเขียนของ
 *     service_role จริง **แต่ trigger อ่านแค่ `plan`** ⇒ ไม่ข้ามเส้นไปเป็นสิทธิ์ฝั่งเซิร์ฟเวอร์
 *   · `access.effectiveRank`/`isExpired` อ่าน `data.subscription` ⇒ **การกั้นหน้าเว็บเป็นการกั้น
 *     ฝั่งไคลเอนต์ตามดีไซน์เดิม** ไม่ใช่ของใหม่จาก PR นี้ · แก้ที่นี่ไม่ได้และไม่ควรแก้ที่นี่
 *
 * 🔴 **ข้อเท็จจริงที่ทำให้เรื่องนี้สำคัญกว่าที่เห็น**: ชั้นบังคับใช้แพ็กฝั่งเซิร์ฟเวอร์ชั้นเดียวที่มี
 *    คือโควตา AI ซึ่งอ่าน `workspace_plan` และ **ปิดอยู่ตามค่าเริ่มต้น**
 *    (`ENFORCE_AI_QUOTA`/`ENFORCE_AI_TOKENS` ต้องเป็น `'true'` ถึงจะทำงาน)
 *    ⇒ วันนี้คุณค่าของ `workspace_plan` คือ **ความถูกต้องของบันทึกการเงิน**
 *    ⇒ วันที่เปิดแฟล็ก มันจะกลายเป็นเรื่องเงินทันที ⇒ การแก้สี่ข้อนี้คือ **เงื่อนไขก่อนเปิดแฟล็ก**
 *      ไม่ใช่งานเก็บกวาด
 */
describe('เส้นแบ่งแหล่งความจริงของสิทธิ์ — ทั้ง rpc สายเรียกเก็บเงิน', () => {
  const BILLING_FUNCTIONS = [
    'ceo_stripe_reconcile_invoice_v2',
    'ceo_stripe_cancel_subscription_v2',
  ] as const;

  it('อ่านเนื้อทุกฟังก์ชันเจอจริง (กันผ่านเพราะหาไม่เจอ)', () => {
    for (const fn of BILLING_FUNCTIONS) {
      expect(functionBody(reconcileSql, fn).length, `หาเนื้อ ${fn} ไม่เจอ`).toBeGreaterThan(200);
    }
  });

  it.each(BILLING_FUNCTIONS)(
    '🔴 %s — เงื่อนไขที่พา `return` ต้องไม่อ่านข้อมูลที่สมาชิกเขียนได้',
    (fn) => {
      const bad = guardConditionsReadingMemberJson(functionBody(reconcileSql, fn));
      expect(
        bad,
        'เงื่อนไขที่ตัดสินว่าจะ return หรือไม่ อ่านจาก workspace_state ซึ่งสมาชิกเขียนได้ ' +
          `⇒ ข้ามการถอนสิทธิ์ของตัวเองได้ (P1 · PR #505): ${bad.join(' | ')}`,
      ).toEqual([]);
    },
  );

  /** 🔴 **กฎข้อที่ ④ — ที่การทบทวนรอบนี้เพิ่งได้มา**
   *  สมาชิกไม่ได้แก้ได้แค่ "ค่า" — เขา **ลบทั้งคีย์** ได้ด้วย (`ws_save_state` เขียน `data` ทั้งก้อน)
   *  และ `||` กับ `jsonb_set` ของ Postgres เป็น strict ⇒ คีย์ที่หายกลายเป็น SQL NULL แล้วแพร่ออกมา
   *  ⇒ `workspace_state.data` เป็น `not null` (0002) ⇒ เกิด exception ⇒ **ทั้ง transaction ย้อนกลับ**
   *  ⇒ การยกเลิก/คืนเงินไม่เกิดขึ้นเลย · webhook คืน 500 ไปเรื่อย ๆ · แพ็กที่จ่ายเงินยังอยู่
   *  ⇒ **การลบคีย์กลายเป็นวิธีปฏิเสธการถอนสิทธิ์** ซึ่งร้ายกว่าการแก้ค่า เพราะด่านอ่านค่าไม่ทันด้วยซ้ำ
   *  ⇒ ทุกการอ่าน JSON ที่สมาชิกคุมได้ ต้อง **normalize ก่อนใช้** ไม่ใช่แค่ "ไม่เชื่อเพื่อการตัดสิน" */
  /** 🔴 **หัวใจของ "ทางถูก" (เจ้าของสั่ง 24 ธ.ค. 2569)**
   *  แทนที่จะปะทีละรูปแบบ: ฝั่งเรียกเก็บเงิน **ประกอบเอกสาร `subscription` ขึ้นใหม่** จากรายการคีย์
   *  ที่ประกาศชัด แทนการ `||` ทับ JSON ของสมาชิก
   *  ⇒ ปิดทั้งสามกลไกพร้อมกัน: ค่าของสมาชิกทับฟิลด์เรียกเก็บเงินไม่ได้ · ยัดคีย์แปลกเข้ามาไม่ได้ ·
   *    และ "ลบคีย์/เก็บ `[]`" ทำให้ transaction ล้มไม่ได้ เพราะไม่มีการอ่านโครงเดิมมาต่อ
   *  ⚠️ คีย์ที่ยังพามา **3 ตัวเท่านั้น และแต่ละตัวถูกกรองชนิด** เพราะฟังก์ชันนี้ไม่ได้เป็นเจ้าของ:
   *     `invoices` (ประวัติที่มันต่อท้ายเอง) · `promptpayId` (ค่าร้านค้าที่แอปตั้ง) ·
   *     `reminderSentFor` (ด่านกันเตือนซ้ำของ billing-cron — ลบทิ้งแล้วอีเมลจะถูกส่งซ้ำ)
   *  🟢 ผลพลอยได้: `stripeSubscriptionId` ถูกเขียน **ทุกเส้นทาง** รวมเส้นทางบันทึกใบแจ้งหนี้อย่างเดียว
   *     ⇒ `hasStripeEvidence()` ของ billing-cron ปิดฉลากไว้ถาวร ⇒ cron ไม่มีวันต่ออายุให้เองซ้อน */
  it('🔴 ห้าม merge ทับ JSON ของสมาชิก — ต้องประกอบเอกสารจากรายการคีย์ที่ประกาศชัด', () => {
    const code = sqlCode(reconcileSql).replace(/\s+/g, ' ');
    const merges: string[] = [];
    for (const m of code.matchAll(/v_sub\s*:=\s*v_sub\s*\|\|/gi)) merges.push(m[0]);
    for (const m of code.matchAll(/->'subscription'\s*\)?\s*\|\|/gi)) merges.push(m[0]);
    for (const m of code.matchAll(/jsonb_set\([^,]+,\s*'\{subscription\}'\s*,\s*v_sub\s*\|\|/gi)) merges.push(m[0]);
    expect(
      merges,
      'ยังมีการ || ทับ JSON ของสมาชิก ⇒ ค่าของเขาทับฟิลด์เรียกเก็บเงินได้ · ยัดคีย์แปลกได้ · ' +
        `และลบคีย์/เก็บ [] ทำให้ transaction ล้มได้: ${merges.join(' | ')}`,
    ).toEqual([]);

    // ต้องมีการประกอบใหม่จริง ทั้งสองฟังก์ชัน (กันผ่านเพราะไม่มีการเขียนเลย)
    for (const fn of ['ceo_stripe_reconcile_invoice_v2', 'ceo_stripe_cancel_subscription_v2'] as const) {
      const body = sqlCode(functionBody(reconcileSql, fn)).replace(/\s+/g, ' ');
      expect(body, `${fn} ต้องประกอบเอกสาร subscription ขึ้นใหม่`).toMatch(
        /jsonb_build_object\(\s*'plan'\s*,/i,
      );
      expect(body, `${fn} ต้องเขียน stripeSubscriptionId ทุกเส้นทาง (ปิดฉลากให้ billing-cron)`).toMatch(
        /'stripeSubscriptionId'\s*,\s*p_subscription/i,
      );
      expect(body, `${fn} ต้องตั้ง autoRenew เอง ไม่รับจากสมาชิก`).toMatch(/'autoRenew'\s*,\s*false/i);
    }

    // คีย์ที่พามาต้องเป็น 3 ตัวนี้เท่านั้น และมีเหตุผลกำกับในไฟล์ (ledger #41)
    expect(reconcileSql).toContain('billing-cron');
    expect(reconcileSql).toContain('explicit key list');
  });

  it('🔴 ทุกการอ่าน workspace_state ต้อง normalize **ตามชนิด** ก่อนใช้ (ไม่ใช่แค่กัน NULL)', () => {
    const code = sqlCode(reconcileSql).replace(/\s+/g, ' ');
    // ทุกครั้งที่อ่าน data ลงตัวแปร ต้องมีการ normalize ตามชนิดตามมาติด ๆ
    const reads = [...code.matchAll(/select data into ([a-z_]+) from public\.workspace_state[^;]*;/gi)];
    expect(reads.length, 'ไม่เจอการอ่าน workspace_state เลย — โครงเปลี่ยนไป ให้ทบทวนด่านนี้').toBeGreaterThanOrEqual(2);
    const missing = reads
      .filter((m) => {
        const after = code.slice(m.index! + m[0].length, m.index! + m[0].length + 400);
        return !new RegExp(`jsonb_typeof\\(${m[1]}\\) is distinct from 'object'`, 'i').test(after);
      })
      .map((m) => m[1]);
    expect(
      missing,
      'อ่าน JSON ของสมาชิกแล้วไม่ normalize ตามชนิด ⇒ เก็บ `[]`/scalar ไว้ (ซึ่ง coalesce ไม่กรอง) ' +
        `⇒ jsonb_set โยน exception ⇒ ทั้ง transaction ย้อนกลับ ⇒ ถอนสิทธิ์ไม่สำเร็จ: ${missing.join(', ')}`,
    ).toEqual([]);
    // object ชั้นในก็ต้องถูกกรองชนิดเช่นกัน
    expect(code, 'v_sub ต้องถูกกรองชนิดก่อนใช้').toMatch(/jsonb_typeof\(v_sub\) is distinct from 'object'/i);
    expect(code, 'object ที่เอาไป || ต้องถูกกรองชนิด').toMatch(
      /case when jsonb_typeof\(v_state->'subscription'\)='object' then v_state->'subscription' else '\{\}'::jsonb end/i,
    );
    // 🔴 ห้ามเหลือรูป "coalesce อย่างเดียว" กับ object ที่เอาไป || — coalesce ไม่กรองชนิด
    expect(code).not.toMatch(/coalesce\([a-z_]+->'subscription','\{\}'::jsonb\)\s*\|\|/i);
  });

  it('🔴 v1 ที่ยังมีบั๊กเดิม ต้องถูกถอนออก ไม่ใช่ปล่อยไว้เฉย ๆ', () => {
    const retire = readdirSync(MIG_DIR)
      .filter((f) => f.endsWith('.sql'))
      .map((f) => readFileSync(resolve(MIG_DIR, f), 'utf8'))
      .join('\n');
    const code = sqlCode(retire).replace(/\s+/g, ' ');
    expect(
      code,
      'ceo_stripe_apply_invoice (v1) ยัง grant ให้ service_role และยังเขียนสิทธิ์จาก JSON ที่สมาชิกแก้ได้',
    ).toMatch(/drop function if exists public\.ceo_stripe_apply_invoice\(/i);
    expect(
      code,
      'ceo_stripe_cancel_subscription (v1) ยังกั้นการลดแพ็กด้วย JSON ที่สมาชิกแก้ได้',
    ).toMatch(/drop function if exists public\.ceo_stripe_cancel_subscription\(uuid,text,text\)/i);
    // ตัวที่ยังถูกเรียกอยู่ ห้ามถูกลบไปด้วย
    expect(code).not.toMatch(/drop function if exists public\.ceo_stripe_reserve_checkout/i);
  });

  it('ข้อเท็จจริงที่กฎนี้ยืนอยู่บน: บังคับใช้แพ็กฝั่งเซิร์ฟเวอร์ยังปิดตามค่าเริ่มต้น', () => {
    const quota = readFileSync(resolve(root, 'supabase/functions/_shared/quota.ts'), 'utf8');
    expect(quota).toMatch(/ENFORCE_AI_QUOTA"\)\s*!==\s*"true"/);
    expect(quota).toMatch(/ENFORCE_AI_TOKENS"\)\s*!==\s*"true"/);
  });

  it('ด่านนี้จับรูปเดิมได้ และไม่ฟ้องการอ่านเพื่อประกอบค่า', () => {
    // รูปเดิมของ P1 ④ — ต้องถูกจับ
    expect(guardConditionsReadingMemberJson(
      "if not coalesce(v_scoped,false) and v_sub->>'x' is null then return 'recorded'; end if;",
    )).toHaveLength(1);
    expect(guardConditionsReadingMemberJson(
      "if v_state->'subscription'->>'id'=p_subscription then return 'canceled'; end if;",
    )).toHaveLength(1);
    // อ่านเพื่อเลือกวิธีประกอบค่า (ไม่มี return) — ต้องไม่ถูกฟ้อง
    expect(guardConditionsReadingMemberJson(
      "if exists(select 1 from jsonb_array_elements(v_sub->'invoices') x) then v_invoices := x; end if;",
    )).toEqual([]);
    // คอมเมนต์ต้องซื้อด่านไม่ได้
    expect(guardConditionsReadingMemberJson(
      "-- if v_sub->>'x' is null then return 'recorded'; end if;",
    )).toEqual([]);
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

  it('🔴 รูปร่างที่ไม่มี `else` ตั้ง v_plan_out ต้องไม่ผ่าน (ช่องยกระดับสิทธิ์)', () => {
    const BUILD = "  v_sub := jsonb_build_object('plan', v_plan_out, 'status', v_status_out);";
    const noElse = `begin
  if v_cancel then
    v_plan_out := 'free';
  end if;
${BUILD}
${WRITE}
`;
    expect(trustedPlanRestore(noElse).restore).toBe(-1);

    const withElse = `begin
  if v_cancel then
    v_plan_out := 'free';
  else
    v_plan_out := coalesce(v_plan,'free');
  end if;
${BUILD}
${WRITE}
`;
    const shape = trustedPlanRestore(withElse);
    expect(shape.restore).toBeGreaterThan(-1);
    expect(shape.built).toBeGreaterThan(shape.restore);
    expect(shape.write).toBeGreaterThan(shape.built);
  });

  it('🔴 เอา plan จาก JSON เดิมแทน mirror ไม่นับ — นั่นคือค่าที่สมาชิกแก้เอง', () => {
    const fake = `begin
  if v_cancel then
    v_plan_out := 'free';
  else
    v_plan_out := v_sub->>'plan';
  end if;
  v_sub := jsonb_build_object('plan', v_plan_out);
${WRITE}
`;
    expect(trustedPlanRestore(fake).restore).toBe(-1);
  });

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
