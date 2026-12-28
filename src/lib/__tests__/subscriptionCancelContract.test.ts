import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

/** 🔴 บั๊กที่ด่านนี้กัน (Codex P1 · 25 ธ.ค. 2569)
 *  `stripe-create-checkout` สร้างเซสชัน `mode:"subscription"` = Stripe ตัดเงินทุกงวดเอง
 *  แต่ปุ่ม "ยกเลิกแพ็ก" เดิมเขียนแค่ `{ status:'cancelled' }` ลง workspace_state
 *  ⇒ ลูกค้าเห็นว่ายกเลิกแล้ว **แต่เงินยังถูกตัดต่อไปเรื่อย ๆ**
 *  ⇒ เป็นความเสียหายที่ผู้ใช้มองไม่เห็นจนกว่าจะขึ้นบิลรอบถัดไป
 *
 *  ด่านนี้อ่าน **ไฟล์จริง** (ตัดคอมเมนต์ก่อนสแกน) เพราะเทสต์ที่ตรวจแต่ค่าคงที่
 *  จับไม่ได้เลยว่า "โค้ดเรียกปลายทางจริงไหม"
 */
const strip = (src: string) =>
  src.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

const read = (p: string) => strip(readFileSync(p, 'utf8'));

const FN = 'supabase/functions/stripe-cancel-subscription/index.ts';
const WEBHOOK = 'supabase/functions/stripe-webhook/index.ts';
const SHARED = 'supabase/functions/_shared/subscription.ts';
const BILLING = 'src/pages/Billing.tsx';
const PAYMENTS = 'src/lib/payments.ts';

describe('ยกเลิกแพ็กต้องถึงผู้ให้บริการจริง ไม่ใช่แค่เปลี่ยน JSON', () => {
  it('🔑 ต้องมี edge function สำหรับยกเลิก และประกาศใน config.toml ว่าต้องล็อกอิน', () => {
    expect(existsSync(FN), 'ไม่มีปลายทางยกเลิก = ปุ่มยกเลิกโกหกผู้ใช้').toBe(true);
    const cfg = readFileSync('supabase/config.toml', 'utf8');
    const block = cfg.slice(cfg.indexOf('[functions.stripe-cancel-subscription]'));
    expect(block.slice(0, 120)).toMatch(/verify_jwt\s*=\s*true/);
  });

  it('🔑 ต้องยกเลิกแบบ "ใช้ได้จนหมดรอบ" ไม่ใช่ตัดสิทธิ์ทันที (ลูกค้าจ่ายรอบนี้ไปแล้ว)', () => {
    const fn = read(FN);
    expect(fn).toMatch(/subscriptions\.update\(/);
    expect(fn).toMatch(/cancel_at_period_end:\s*true/);
    expect(fn, 'ห้ามลบ subscription ทิ้ง — ลูกค้ายังมีสิทธิ์จนหมดรอบที่จ่ายไปแล้ว')
      .not.toMatch(/subscriptions\.del\(/);
    // 🔁 เดิมห้าม `cancel(` ทั้งไฟล์ · วันนี้มีทาง `immediate` สำหรับ "ลบเวิร์กสเปซ" ซึ่งปลายทางกำลังจะหาย
    //    ⇒ ไม่ยกเลิกข้อห้าม แต่บังคับว่า **ทุกจุดที่เรียก cancel ต้องอยู่หลังด่าน `if (immediate)`**
    const calls = [...fn.matchAll(/subscriptions\.cancel\(/g)].map(m => m.index ?? -1);
    expect(calls.length, 'มีได้ทางเดียวเท่านั้น').toBeLessThanOrEqual(1);
    for (const at of calls) {
      expect(fn.slice(Math.max(0, at - 40), at), 'cancel ต้องถูกกั้นด้วย immediate เสมอ')
        .toMatch(/if \(immediate\) await stripe\.$/);
    }
  });

  it('🔑 ต้องตรวจสมาชิก workspace ก่อนยกเลิก', () => {
    const fn = read(FN);
    expect(fn).toMatch(/workspace_members/);
    expect(fn).toMatch(/not_a_member/);
  });

  it('🔑 อ่าน workspace_state ล้ม ต้องหยุด ห้ามเขียนทับ (upsert ส่งทั้งก้อน = แทนที่)', () => {
    const fn = read(FN);
    expect(fn).toMatch(/selErr/);
    expect(fn).toMatch(/if\s*\(\s*selErr\s*\)/);
  });

  it('🔑 fail-closed: จ่ายผ่าน Stripe แต่ไม่มี id ให้ยกเลิก = ต้องปฏิเสธ ห้ามบอกว่ายกเลิกแล้ว', () => {
    const fn = read(FN);
    expect(fn).toMatch(/provider_id_missing/);
    const guard = fn.indexOf('provider_id_missing');
    const update = fn.indexOf('subscriptions.update(');
    expect(guard, 'ด่านต้องมาก่อนการเขียนสถานะ').toBeGreaterThan(-1);
    expect(guard).toBeLessThan(update);
  });

  it('🔑 ต้องตอบ "ของที่ฐานเก็บจริง" ไม่ใช่ก้อนในหน่วยความจำ (trigger ใส่ srvRev ตอนเขียน)', () => {
    const fn = read(FN);
    expect(fn).toMatch(/\.(update|insert)\([\s\S]{0,400}?\.select\(/);
    expect(fn, 'ตอบ nextState.subscription ตรง ๆ = client ได้ของที่ไม่มี srvRev')
      .toMatch(/persisted\.subscription/);
  });

  /** 🔴 Codex P1 บน PR #525 เอง — `providerSubscriptionId` อยู่ใน `workspace_state`
   *  ซึ่ง **สมาชิกเขียนเองได้** (`ws_save_state` รับ data ทั้งก้อน)
   *  ⇒ ใส่ id ของ workspace อื่น แล้วกดยกเลิก = ยกเลิกแพ็กที่คนอื่นจ่ายเงิน
   *    ด้วยคีย์ระดับบัญชีของเราเอง · ด่านสมาชิกข้างบนกันไม่ได้ เพราะเขาเป็นสมาชิกของ ws ตัวเอง */
  it('🔑 ต้องถามเจ้าของจาก Stripe ก่อนยกเลิก ห้ามเชื่อ id ที่สมาชิกเขียนลงฐานเอง', () => {
    const fn = read(FN);
    const atRetrieve = fn.indexOf('subscriptions.retrieve(');
    const atUpdate = fn.indexOf('subscriptions.update(');
    expect(atRetrieve, 'ไม่ได้อ่านของจริงจาก Stripe = เชื่อ id ที่ผู้ใช้ยัดเข้ามา').toBeGreaterThan(-1);
    expect(atUpdate, 'ต้องยังมีการสั่งยกเลิกจริง').toBeGreaterThan(-1);
    expect(atRetrieve, 'ตรวจเจ้าของหลังสั่งยกเลิก = สายเกินไป').toBeLessThan(atUpdate);
    // เทียบกับ metadata ที่ checkout ติดมาให้ (`subscription_data.metadata.workspace_id`)
    expect(fn).toMatch(/workspace_id/);
    expect(fn).toMatch(/subscription_owner_mismatch/);
    expect(read('supabase/functions/stripe-create-checkout/index.ts')).toMatch(/ceoStripeCheckoutHandler\("standard"\)/);
    const checkout = read('supabase/functions/_shared/ceoStripeCheckoutHandler.ts');
    expect(checkout, 'ถ้า checkout ไม่ติด metadata ไปกับ subscription จะไม่มีอะไรให้เทียบเจ้าของ')
      .toMatch(/subscription_data:\s*\{\s*metadata/);
  });

  /** 🔴 Codex P1 ข้อสอง — `upsert` ส่ง data ทั้งก้อนที่อ่านไว้ **ก่อน** ยิง Stripe
   *  ⇒ ระหว่างรอปลายทาง เพื่อนร่วมทีมเซฟงานลงไป แล้วเราทับหายทั้งก้อน (รวม `rev` ที่เก่ากว่า)
   *  ⇒ ต้องเขียนแบบ compare-and-set บน `rev` ตัวเดียวกับที่ rpc `ws_save_state` ใช้ */
  it('🔑 ห้ามทับงานที่คนอื่นเซฟระหว่างรอ Stripe — ต้อง compare-and-set บน rev', () => {
    const fn = read(FN);
    expect(fn, 'upsert ก้อนที่อ่านไว้ก่อนยิง Stripe = ทับงานที่เพิ่งเซฟ')
      .not.toMatch(/\.upsert\(/);
    expect(fn, 'ต้องผูกการเขียนกับ rev ที่อ่านมา ไม่งั้นไม่รู้ว่ามีคนแทรก')
      .toMatch(/data->>?rev/);
    // 🔴 ยาม `rev` อย่างเดียวไม่พอ — `invoice.paid` ของ webhook **คง rev เดิม** แล้วเปลี่ยนแค่ subscription
    //    ⇒ ยาม rev มองไม่เห็นการจ่ายเงินที่เพิ่งลง ⇒ จะทับใบเสร็จ/แพ็ก/วันครบรอบหาย (Codex P1 รอบสาม)
    expect(fn, 'ต้องยามด้วย updated_at ด้วย เพราะ webhook เขียนโดยไม่ขยับ rev')
      .toMatch(/\.eq\("updated_at"/);
    expect(fn, 'ต้องอ่าน updated_at มาเทียบ ไม่ใช่แค่ data').toMatch(/select\("data,\s*updated_at"\)/);
    const webhook = read(WEBHOOK);
    expect(webhook, 'ถ้าวันหนึ่ง webhook ขยับ rev เอง ให้ทบทวนยามนี้ใหม่ (ยามรองจะเริ่มทำงาน)')
      .not.toMatch(/rev:\s*\(/);
    expect(fn, 'ชนกันแล้วต้องอ่านใหม่แล้วลองซ้ำ ไม่ใช่ยอมแพ้ทันที').toMatch(/SAVE_ATTEMPTS/);
    expect(fn, 'ยกเลิกที่ Stripe สำเร็จแล้วเขียนไม่ลง ต้องบอกผู้ใช้ว่าเงินหยุดแล้ว')
      .toMatch(/save_conflict/);
    // 🔴 ของล่าสุดอาจเป็นคนละ subscription (สมัครรอบใหม่ระหว่างที่เรารอ)
    //    แปะ "ยกเลิกแล้ว" ลงไป = ปุ่มยกเลิกหาย ทั้งที่ตัวใหม่ยังถูกตัดเงิน
    expect(fn, 'ต้องเทียบว่า id ที่โหลดใหม่ยังเป็นตัวที่เรายกเลิกไป')
      .toMatch(/latestId\s*!==\s*providerSubId/);
    expect(fn).toMatch(/subscription_changed/);
    expect(read(PAYMENTS)).toMatch(/subscription_changed/);
    const payments = read(PAYMENTS);
    expect(payments).toMatch(/save_conflict/);
    expect(payments, 'ต้องบอกว่าหยุดตัดเงินแล้ว ไม่ใช่ให้เข้าใจว่ายังถูกตัดอยู่')
      .toMatch(/save_conflict'[\s\S]{0,200}?หยุดการตัดเงิน/);
  });

  it('🔑 webhook ต้องเก็บ id ของ subscription ไว้ ไม่งั้นยกเลิกแทนลูกค้าไม่ได้เลย', () => {
    const w = read(WEBHOOK);
    expect(w).toMatch(/providerSubscriptionId:/);
    expect(w).toMatch(/provider:\s*"stripe"/);
    const shared = read(SHARED);
    expect(shared).toMatch(/providerSubscriptionId\?:\s*string/);
  });

  it('🔑 ปุ่มยกเลิกต้องเรียกปลายทางจริง และห้ามเขียน cancelled เองเมื่อปลายทางไม่สำเร็จ', () => {
    const b = read(BILLING);
    expect(b).toMatch(/cancelStripeSubscription\(/);
    // 🔴 anchor ที่ "ตัวฟังก์ชัน cancelSub" เท่านั้น — ไฟล์นี้มี `if (!res.ok)` ของทางตรวจสลิปด้วย
    //    (anchor กว้าง ๆ แล้วเจอของสาขาอื่น = ผลบวก/ลบปลอม)
    const start = b.indexOf('async function cancelSub(');
    expect(start, 'cancelSub ต้องเป็น async เพราะต้องรอปลายทางยืนยันก่อน').toBeGreaterThan(-1);
    const body = b.slice(start, b.indexOf('\n  }', start));
    expect(body).toMatch(/if\s*\(\s*!res\.ok\s*\)/);
    const fail = body.slice(body.indexOf('if (!res.ok)'));
    const failBranch = fail.slice(0, fail.indexOf('}') + 1);
    expect(failBranch, 'สาขาที่ล้มเหลวต้องไม่เรียก onUpdate').not.toMatch(/onUpdate\(/);
    expect(failBranch).toMatch(/setCancelErr\(/);
  });

  /** 🔴 Codex P1 ข้อสาม — เซิร์ฟเวอร์ merge มาดีแล้ว แต่ client ทับกลับ
   *  `onUpdate({ ...data, ... })` ใช้ `data` ที่อ่านไว้ **ก่อน** ยิงคำขอ ·
   *  `App.updateData` bump `rev` จากค่า local แล้ว `wsSave` ก้อนนั้นทั้งก้อน
   *  ⇒ งานที่เพื่อนร่วมทีมเซฟระหว่างรอ Stripe หายอีกรอบ ที่ชั้น client คราวนี้ */
  it('🔑 หลังยกเลิกสำเร็จ ต้องอ่านของล่าสุดจากฐานก่อน ห้ามแปะทับก้อนที่อ่านไว้ก่อนยิงคำขอ', () => {
    const b = read(BILLING);
    const start = b.indexOf('async function cancelSub(');
    expect(start).toBeGreaterThan(-1);
    const body = b.slice(start, b.indexOf('\n  }', start));
    const online = body.slice(body.indexOf('setCancelBusy(true)'));
    // 🔁 ย้ายการอ่าน+migrate+ตรวจ workspace ไปที่ App แล้ว (ledger #138)
    //    หน้านี้ถือ `data` ของ workspace ที่อาจถูกสลับไปแล้วระหว่างรอ ⇒ ตัดสินเองไม่ได้
    expect(online, 'ต้องส่งให้ App เป็นคนติดตั้งสถานะที่เซิร์ฟเวอร์ยืนยัน')
      .toMatch(/onServerSubscription\(wsId,\s*confirmed\)/);
    expect(online, 'หน้านี้ต้องไม่อ่านฐานเอง — ไม่มีทาง migrate และไม่รู้ว่าสลับ workspace ไปหรือยัง')
      .not.toMatch(/wsLoad\(/);
    expect(online, 'แปะลงบนก้อนเก่า = ทับงานที่เพิ่งเซฟ')
      .not.toMatch(/onUpdate\(\s*\{\s*\.\.\.data\b/);
    expect(online, 'เขียนไม่ได้ = ห้ามเงียบ ต้องบอกผู้ใช้ให้รีเฟรช')
      .toMatch(/if\s*\(\s*!applied\s*\)/);

    // 🔴 ฝั่ง App: ประตูเดียว แปะ **เฉพาะ subscription** ลงบนข้อมูลปัจจุบัน
    //    ห้ามอ่านคลาวด์แล้วแทนที่ทั้งก้อน (งานที่ยังไม่ทันเซฟหาย · subscription ที่ใหม่กว่าถูกทับ)
    const fn = read('src/App.tsx');
    const seg = fn.slice(fn.indexOf('const applyServerSubscription'));
    const head = seg.slice(0, 700);
    expect(head, 'ต้องตรวจว่ายังเป็น workspace เดิม ก่อนเขียนลงสถานะกลาง')
      .toMatch(/ws !== dataWsRef\.current\) return false;/);
    expect(head, 'ต้องแปะลงบนข้อมูล ณ วินาทีที่เขียน (dataRef) ไม่ใช่ภาพถ่ายเก่า')
      .toMatch(/updateData\(\{\s*\.\.\.dataRef\.current,\s*subscription\s*\}\)/);
    expect(head, 'ห้ามอ่านคลาวด์มาแทนที่ทั้งก้อนในทางนี้ — งานที่ยังไม่ทันเซฟจะหาย')
      .not.toMatch(/wsLoad\(/);
  });

  it('🔑 ห้ามตั้ง status cancelled ตอนกดยกเลิก — มันคือสถานะ "จบแล้ว" ที่ตัดสิทธิ์ทันที', () => {
    // 🔴 Codex P1 รอบห้า: `access.baseRank()` ให้สิทธิ์เฉพาะ active/past_due
    //    และ `isExpired()` ถือ cancelled = หมดอายุ โดยไม่ดู currentPeriodEnd
    //    ⇒ แปะ cancelled ตอนยังถือแพ็ก = ริบสิทธิ์ที่ลูกค้าจ่ายไปแล้ว ขัดกับกล่องยืนยันของเราเอง
    const access = read('src/lib/access.ts');
    expect(access, 'ถ้าวันหนึ่ง access ให้สิทธิ์ cancelled ด้วย ให้มาแก้ด่านนี้พร้อมกัน')
      .toMatch(/status === 'active' \|\| status === 'past_due'/);

    const fn = read(FN);
    // 🔴 ห้ามตัดด้วยความยาวคงที่ — ย้ายโค้ดนิดเดียวแล้วด่านเลื่อนไปคนละที่โดยไม่มีใครรู้
    //    (Codex P2 รอบหก) ⇒ ตัดตาม "ขอบของคำสั่งจริง" = ตั้งแต่ const nextState ถึงวงเล็บปิด
    const segStart = fn.indexOf('const nextState');
    expect(segStart, 'ไม่เจอก้อนสถานะที่จะเขียน = ด่านนี้ไม่ได้ตรวจอะไรเลย').toBeGreaterThan(-1);
    const seg = fn.slice(segStart, fn.indexOf('\n    };', segStart));
    expect(seg.length, 'ตัดก้อนไม่เจอปลาย').toBeGreaterThan(20);
    expect(seg, 'ปลายทางยกเลิกต้องไม่เขียน status cancelled')
      .not.toMatch(/status:\s*["']cancelled["']/);
    expect(seg, 'ต้องปิดการต่ออายุด้วยธงแยก ไม่ใช่สถานะปลายทาง')
      .toMatch(/cancelAtPeriodEnd:\s*true/);
    expect(seg).toMatch(/autoRenew:\s*false/);

    // ฝั่งหน้าจอ: ทั้งทางออฟไลน์และค่า fallback ต้องใช้ธงเดียวกัน
    const billing = read(BILLING);
    const cancel = billing.slice(billing.indexOf('async function cancelSub('));
    const body = cancel.slice(0, cancel.indexOf('\n  }'));
    expect(body, 'ทางออฟไลน์/ค่าสำรองก็ห้ามตัดสิทธิ์ทันทีเหมือนกัน')
      .not.toMatch(/status:\s*'cancelled'/);
    expect(body).toMatch(/cancelAtPeriodEnd:\s*true/);

    // จ่ายรอบใหม่ = ธงต้องถูกล้าง ไม่งั้นปุ่มยกเลิกหายทั้งที่ Stripe ตัดเงินอยู่
    expect(read(SHARED), 'applyPaidInvoice ต้องล้างธงยกเลิกเมื่อมีการจ่ายรอบใหม่')
      .toMatch(/cancelAtPeriodEnd:\s*false/);

    // 🔴 หน้าจอต้องถอดเหตุผลจาก `error.context` ก่อน — non-2xx ไม่มี `data.error` ให้อ่าน
    const payments = read(PAYMENTS);
    expect(payments, 'ต้องมีตัวถอดเหตุผลกลางไว้ใช้ร่วม').toMatch(/export async function fnErrorReason\(/);
    const team = read('src/pages/Team.tsx');
    expect(team, 'ลบบัญชีล้มเพราะหยุดเงินไม่ได้ ต้องบอกผู้ใช้ตรง ๆ ไม่ใช่ข้อความกลาง ๆ')
      .toMatch(/await fnErrorReason\(error\)/);
    expect(team).toMatch(/stripe_cancel_failed/);

    // ปุ่ม "ยกเลิกแพ็ก" ต้องหายหลังกดสำเร็จ (กดซ้ำ = งง) แต่ "ต่ออายุทันที" ต้องขึ้นมาแทน
    expect(billing).toMatch(/const cancelPending = Boolean\(sub\.cancelAtPeriodEnd\)/);
    expect(billing).toMatch(/sub\.status !== 'cancelled' && !cancelPending/);
  });

  it('🔑 ลบบัญชี = ต้องหยุดการตัดเงินที่ Stripe ก่อน และหยุดไม่ได้ต้องไม่ลบ', () => {
    // 🔴 Codex P1: ลบ workspace ทิ้ง = providerSubscriptionId หายไปด้วย และเจ้าของล็อกอินไม่ได้อีก
    //    ⇒ Stripe ตัดเงินต่อโดยไม่มีใครยกเลิกได้ · ย้อนกลับเองไม่ได้
    const del = read('supabase/functions/delete-account/index.ts');
    const cancelAt = del.search(/stripe\.subscriptions\.cancel\(/);
    const deleteWs = del.search(/from\("workspaces"\)\.delete\(\)/);
    expect(cancelAt, 'ต้องสั่งยกเลิกที่ Stripe').toBeGreaterThan(-1);
    expect(deleteWs, 'ต้องยังลบ workspace อยู่').toBeGreaterThan(-1);
    expect(cancelAt, 'ลำดับสำคัญ: หยุดเงินก่อน แล้วค่อยลบ').toBeLessThan(deleteWs);
    expect(del, 'ค่า providerSubscriptionId แก้เองได้ ⇒ ต้องพิสูจน์เจ้าของก่อนสั่งยกเลิก')
      .toMatch(/subscriptions\.retrieve\(/);
    expect(del).toMatch(/subscription_owner_mismatch/);
    expect(del, 'fail-closed: หยุดเงินไม่ได้ = ห้ามลบบัญชี')
      .toMatch(/stripe_cancel_failed/);
    expect(read('src/pages/Team.tsx'), 'ต้องบอกผู้ใช้เป็นภาษาคนว่าบัญชียังอยู่เพราะเงินยังหยุดไม่ได้')
      .toMatch(/stripe_cancel_failed/);
  });

  it('🔑 เหตุผลที่ยกเลิกไม่สำเร็จต้องเป็นภาษาคน ไม่ใช่รหัสดิบ และบอกว่าเงินยังถูกตัดอยู่', () => {
    const p = read(PAYMENTS);
    expect(p).toMatch(/cancelReasonText/);
    const txt = readFileSync(PAYMENTS, 'utf8');
    const seg = txt.slice(txt.indexOf('provider_id_missing'), txt.indexOf('provider_id_missing') + 400);
    expect(seg, 'ต้องบอกตรง ๆ ว่ายังตัดเงินอยู่ ไม่ใช่แค่ "ลองใหม่"').toMatch(/ยังทำงานอยู่|ยังถูกตัด/);
  });

  it('🔑 ปุ่ม "ต่ออายุทันที" ห้ามออกใบเสร็จ paid เองตอนออนไลน์', () => {
    // 🔴 Codex P1 (26 ธ.ค. 2569): ของเดิมเขียน status:'paid' + ยืดวันครบรอบฝั่งเบราว์เซอร์ล้วน ๆ
    //    ⇒ กดกี่ครั้งก็ได้รอบบิลใหม่ฟรี โดยไม่มีเงินเข้าเลยสักบาท
    const billing = read(BILLING);
    const start = billing.indexOf('async function renewNow');
    expect(start, 'ไม่เจอ renewNow = ด่านนี้ไม่ได้ตรวจอะไรเลย').toBeGreaterThan(-1);
    const body = billing.slice(start, billing.indexOf('\n  }', start));
    const guard = body.indexOf('isSupabaseEnabled');
    const paid = body.indexOf("status: 'paid'");
    expect(guard, 'ต้องแยกทางออนไลน์ออกจากโหมดในเครื่อง').toBeGreaterThan(-1);
    expect(paid, 'ยังมีการเขียนใบเสร็จในโหมดในเครื่องได้').toBeGreaterThan(-1);
    expect(guard, 'ด่านต้องมาก่อนการเขียนใบเสร็จ ไม่งั้นออนไลน์ก็ยังได้รอบฟรี').toBeLessThan(paid);
    expect(body, 'ออนไลน์ต้องส่งไปหน้าชำระเงินจริง').toMatch(/await payWithStripe\(sub\.plan/);
    expect(body, 'ต้องออกจากฟังก์ชันก่อนถึงการเขียนใบเสร็จ').toMatch(/return;[\s\S]*status: 'paid'/);
  });

  it('🔑 ลบเวิร์กสเปซ = ต้องหยุดการตัดเงินก่อน และหยุดไม่ได้ต้องไม่ลบ', () => {
    // 🔴 Codex P1 (26 ธ.ค. 2569): ทางลบ workspace เป็นคนละทางกับ delete-account
    //    `deleteWorkspace()` ลบแถวตรงจากเบราว์เซอร์ ⇒ workspace_state (และ id ที่ใช้ยกเลิก) หายตาม
    const team = read('src/pages/Team.tsx');
    const stop = team.search(/stopProviderBilling\(activeWs, \{ immediate: true \}\)/);
    const del = team.search(/deleteWorkspace\(activeWs\)/);
    expect(stop, 'ต้องหยุดเงินที่ผู้ให้บริการก่อน').toBeGreaterThan(-1);
    expect(del, 'ต้องยังลบเวิร์กสเปซอยู่').toBeGreaterThan(-1);
    expect(stop, 'ลำดับสำคัญ: หยุดเงินก่อน แล้วค่อยลบ').toBeLessThan(del);
    expect(team, 'fail-closed: หยุดไม่ได้ = ไม่ลบ').toMatch(/if \(!stop\.ok\)[\s\S]{0,400}return;/);
    const p = read(PAYMENTS);
    expect(p, 'ต้องมีประตูเดียวสำหรับสั่งหยุดเงิน').toMatch(/export async function stopProviderBilling\(/);
    expect(p, 'เงินหยุดแล้วแต่เขียนสถานะไม่ลง = ไปต่อได้').toMatch(/cancelledAtProvider/);
  });

  it('🔑 ปลายทางยกเลิกต้องรองรับ immediate และต้องยกเลิกทันทีจริง', () => {
    const fn = read(FN);
    expect(fn).toMatch(/const immediate = body\.immediate === true;/);
    expect(fn, 'immediate ต้องเรียก cancel ไม่ใช่ cancel_at_period_end')
      .toMatch(/if \(immediate\) await stripe\.subscriptions\.cancel\(providerSubId\);/);
    expect(fn, 'ทางปกติต้องยังเป็นสิ้นรอบ (ลูกค้าจ่ายรอบนี้ไปแล้ว)')
      .toMatch(/else await stripe\.subscriptions\.update\(providerSubId, \{ cancel_at_period_end: true \}\)/);
  });
});
