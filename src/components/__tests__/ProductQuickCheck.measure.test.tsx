import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';

/* กลไกกันไหลกลับของ "เครื่องคำนวณหน้าแรก" (ธ.ค. 2569)
 *
 * ค่าตั้งต้นที่ทำให้ต้องมีไฟล์นี้ — วัดจาก production 2026-12-24:
 *   `quickcheck_submissions` = **3 แถวใน 13 เดือน (21 พ.ย. · 2 ธ.ค. · 17 ธ.ค. 69) เทียบผู้เข้าชม 587**
 *   🔁 เคยเขียนที่นี่ว่า "0 แถวตลอดกาล" — **ผิด** (ledger #124 ⑤) · นั่นคือค่าที่นับเมื่อ 19 พ.ย.
 *   แล้วเรียกเป็น "ตลอดกาล" โดยไม่ได้นับซ้ำ · แถว 17 ธ.ค. เป็นผู้ใช้จริงที่กด CTA ด้วย
 *
 * 🔴 สาเหตุรากที่เจอ (ไม่ใช่ "ไม่มีคนสนใจ"):
 *   หน้านี้คิดผลให้สดทุกครั้งที่พิมพ์อยู่แล้ว (`shown` = true ตั้งแต่แรก)
 *   ⇒ ผู้ใช้ได้คำตอบก่อนจะถึงปุ่ม — ปุ่มจึงไม่มีเหตุผลให้กด
 *   แต่เดิมเราบันทึก "เฉพาะตอนกดปุ่ม" ⇒ เลข 0 วัดกลไกของเราเอง ไม่ได้วัดตลาด (ledger #43)
 *
 * และวัดตำแหน่งจริงบนเว็บ production (4 ความกว้าง · 2026-12-24) ก่อนแก้:
 *   320×568 ช่องแรก 613 (ใต้ขอบจอ 45px) · 375×603 ช่องแรก 614 (ใต้ 11px)
 *   390×664 ช่องแรก 747 (ใต้ 83px) · มีแค่ 360×640 ที่ผ่าน
 *   ⇒ ช่องแรกที่เห็นยังเป็น dropdown "ธุรกิจแบบไหน" ซึ่งไม่ใช่ตัวเลขของเขา
 *
 * เทสต์นี้ล็อกทั้งสองเรื่องไว้ ไม่ให้ไหลกลับเงียบ ๆ
 * ⚠️ jsdom วัดความสูงจริงไม่ได้ — ข้อ "ตำแหน่ง" จึงล็อกที่ **ลำดับใน DOM** แทน
 *    ส่วนตัวเลขพิกเซลต้องวัดซ้ำด้วยเบราว์เซอร์จริงหลัง deploy (GOTCHA #3)
 */

const rpc = vi.fn((..._a: unknown[]) => ({ then: () => {} }));
vi.mock('../../lib/supabase', () => ({
  isSupabaseEnabled: true,
  supabase: { rpc: (...a: unknown[]) => rpc(...a) },
}));
vi.mock('../../lib/analytics', () => ({ track: vi.fn() }));
vi.mock('../../lib/landingFunnel', () => ({
  currentFunnelSession: () => '00000000-0000-4000-8000-000000000000',
}));

import ProductQuickCheck, { AUTOSAVE_MS } from '../ProductQuickCheck';

const SRC = readFileSync('src/components/ProductQuickCheck.tsx', 'utf8');

afterEach(() => { cleanup(); vi.useRealTimers(); });
beforeEach(() => { rpc.mockClear(); });

/** ช่อง "ราคาขาย/หน่วย" ที่ผู้ใช้เห็นจริง */
function priceField() {
  return screen.getByText(/ราคาขาย\/หน่วย/).parentElement!.querySelector('input')!;
}

describe('เครื่องคำนวณต้องบันทึกตอนผู้ใช้แก้ตัวเลข ไม่ใช่ตอนกดปุ่ม', () => {
  it('แก้ราคาขายแล้วรอ → ขึ้น DB เองโดยไม่ต้องกดปุ่ม', () => {
    vi.useFakeTimers();
    render(<ProductQuickCheck onGetStarted={() => {}} />);
    fireEvent.change(priceField(), { target: { value: '250' } });
    expect(rpc, 'ยังไม่ควรยิงทันที — ต้องรอให้พิมพ์จบก่อน').not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(AUTOSAVE_MS + 50); });
    expect(rpc).toHaveBeenCalledWith('track_quickcheck', expect.anything());
  });

  it('ตัวเลขตัวอย่างของเราห้ามขึ้น DB แม้รอนานแค่ไหน', () => {
    vi.useFakeTimers();
    render(<ProductQuickCheck onGetStarted={() => {}} />);
    act(() => { vi.advanceTimersByTime(AUTOSAVE_MS * 20); });
    expect(rpc, 'ข้อมูลที่ดูเหมือนจริงแต่ไม่จริง อันตรายกว่าไม่มีข้อมูล (ledger #11)').not.toHaveBeenCalled();
  });

  /* 🔴 รูที่ Codex จับได้ใน PR #507 (ธ.ค. 2569)
   *   `touched` เป็น true ทันทีที่แตะช่องไหนก็ได้ — รวม dropdown และชื่อสินค้า
   *   และ `canSubmit` ก็ true อยู่แล้วตั้งแต่เรนเดอร์แรก เพราะ DEMO = ราคา 50 ทุน 30
   *   ⇒ แค่เปลี่ยน dropdown แล้วรอ 1.2 วินาที = ตัวเลขตัวอย่างของเราขึ้น DB เป็นของเขา
   *   ⇒ `quickcheck_agg` เพี้ยนทั้งแผง (การกระจายตามประเภทธุรกิจ · มัธยฐาน · นับ verdict)
   *   เส้นแบ่งที่ถูกคือ **แก้ตัวเลข** ไม่ใช่ **แตะอะไรก็ได้** */
  it('เปลี่ยน dropdown อย่างเดียวแล้วรอ — ห้ามขึ้น DB', () => {
    vi.useFakeTimers();
    render(<ProductQuickCheck onGetStarted={() => {}} />);
    const sel = screen.getByText(/ธุรกิจแบบไหน/).parentElement!.querySelector('select')!;
    fireEvent.change(sel, { target: { value: 'service' } });
    act(() => { vi.advanceTimersByTime(AUTOSAVE_MS * 5); });
    expect(rpc, 'ตัวเลขยังเป็น DEMO ทั้งชุด — เขียนลงตารางไม่ได้').not.toHaveBeenCalled();
  });

  it('พิมพ์ชื่อสินค้าอย่างเดียวแล้วรอ — ห้ามขึ้น DB', () => {
    vi.useFakeTimers();
    render(<ProductQuickCheck onGetStarted={() => {}} />);
    const el = screen.getByText(/ขายอะไร/).parentElement!.querySelector('input')!;
    fireEvent.change(el, { target: { value: 'ข้าวมันไก่' } });
    act(() => { vi.advanceTimersByTime(AUTOSAVE_MS * 5); });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('กดหัวข้อโดยไม่แก้ตัวเลข — ห้ามขึ้น DB (ปิดรูเดิมที่มีมาก่อนด้วย)', () => {
    render(<ProductQuickCheck onGetStarted={() => {}} />);
    const sel = screen.getByText(/ธุรกิจแบบไหน/).parentElement!.querySelector('select')!;
    fireEvent.change(sel, { target: { value: 'service' } });   // ทำให้ touched = true
    const topic = document.querySelectorAll('button');
    for (const b of topic) if (/ลูกค้า|ราคา|ต้นทุน|ขาย/.test(b.textContent ?? '')) { fireEvent.click(b); break; }
    expect(rpc, 'ทางกดหัวข้อก็ต้องผ่านประตูเดียวกัน').not.toHaveBeenCalled();
  });

  it('พิมพ์ติด ๆ กันต้องยิงครั้งเดียว ไม่ใช่ทุกตัวอักษร', () => {
    vi.useFakeTimers();
    render(<ProductQuickCheck onGetStarted={() => {}} />);
    const el = priceField();
    for (const v of ['1', '12', '125', '1250']) fireEvent.change(el, { target: { value: v } });
    act(() => { vi.advanceTimersByTime(AUTOSAVE_MS + 50); });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe('สิ่งที่อยู่เหนือขอบจอต้องเป็นตัวเลขของผู้ใช้', () => {
  it('ช่องที่บังคับ (ราคาขาย · ต้นทุน) ต้องมาก่อนช่องที่ไม่บังคับทุกช่อง', () => {
    render(<ProductQuickCheck onGetStarted={() => {}} />);
    const labels = [...document.querySelectorAll('label')].map((l) => l.textContent ?? '');
    const required = labels.findIndex((t) => /ราคาขาย\/หน่วย/.test(t));
    const optional = [/ธุรกิจแบบไหน/, /ขายอะไร/, /ขายได้\/เดือน/, /ค่าใช้จ่ายคงที่/]
      .map((re) => labels.findIndex((t) => re.test(t)));
    expect(required, 'ต้องมีช่องราคาขาย').toBeGreaterThan(-1);
    for (const i of optional) {
      expect(i, 'ต้องมีช่องนี้อยู่ — ย้ายลำดับ ไม่ใช่ตัดทิ้ง').toBeGreaterThan(-1);
      expect(
        required,
        'ช่องบังคับต้องมาก่อน — จอแรกมือถือแพงเกินกว่าจะใช้กับช่องที่ข้ามได้',
      ).toBeLessThan(i);
    }
  });

  it('ป้าย "ไม่ต้องสมัคร" ต้องยังอยู่ และอยู่ใต้ปุ่ม', () => {
    /* 🔴 ห้ามแก้เรื่องขอบจอด้วยการ "ตัดของที่คลายกังวลทิ้ง"
     *   คำว่า ไม่ต้องสมัคร คือเหตุผลที่คนยอมกรอกตั้งแต่แรก (PLG: ให้ก่อน ขอทีหลัง)
     *   ⇒ ย้ายลงได้ ตัดทิ้งไม่ได้ */
    render(<ProductQuickCheck onGetStarted={() => {}} />);
    expect(screen.getAllByText(/ไม่ต้องสมัคร/).length, 'ป้ายนี้ห้ามหายจากหน้า').toBeGreaterThan(0);
    const btn = SRC.indexOf('ดูกำไรจริงของผม');
    const badge = SRC.indexOf('className="pqc-badge"');
    expect(badge, 'ยังต้องมีป้ายนี้ในซอร์ส').toBeGreaterThan(-1);
    expect(badge, 'ป้ายเหนือฟอร์ม = ดันช่องกรอกตกใต้ขอบจอ (วัดจริงบน production 390×664)').toBeGreaterThan(btn);
  });

  it('ย่อหน้าอธิบายต้องอยู่ใต้ปุ่ม ไม่ใช่เหนือฟอร์ม', () => {
    const btn = SRC.indexOf('ดูกำไรจริงของผม');
    const lead = SRC.indexOf('className="pqc-lead"');
    expect(btn).toBeGreaterThan(-1);
    expect(lead, 'ยังต้องมีย่อหน้านี้อยู่ — ย้ายที่ ไม่ใช่ตัดทิ้ง').toBeGreaterThan(-1);
    expect(lead, 'ย่อหน้าเหนือฟอร์ม = ดันช่องกรอกตกใต้ขอบจอ').toBeGreaterThan(btn);
  });
});

describe('ความล้มเหลวของการวัดผลต้องมีคนเห็น', () => {
  it('ห้ามกลืน error ของ track_quickcheck เงียบ ๆ', () => {
    expect(
      SRC,
      'เดิมเขียน .then(() => {}, () => {}) ⇒ rpc ล้มกี่ครั้งก็ไม่มีใครรู้ แล้วเราจะอ่าน 0 ผิดอีกรอบ',
    ).not.toMatch(/track_quickcheck[^;]*then\(\s*\(\)\s*=>\s*\{\s*\}\s*,\s*\(\)\s*=>\s*\{\s*\}\s*\)/s);
    expect(SRC, 'ต้องส่งความล้มเหลวเข้า client_errors').toMatch(/reportError\([^)]*'quickcheck\.track'\)/);
  });
});
