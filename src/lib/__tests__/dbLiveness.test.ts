import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  liveness, isProven, isStale, httpStatusFor, STALE_ALARM_SECONDS,
  type ProbeResult,
} from '../dbLiveness';

/* ด่านเฝ้า "ฐานยังรับเขียนอยู่ไหม" (ledger #126)
 *
 * ค่าตั้งต้นที่ทำให้ต้องมีไฟล์นี้ — วัดจริง 24 ธ.ค. 2569:
 *   ฐาน production ถูก pause ~33 ชั่วโมง · `landing_funnel` และ `marketing_events`
 *   หยุดที่วินาทีเดียวกัน `2026-12-22 23:07:35` · ไม่มีใครรู้จนผมไปเรียก `get_project`
 *
 * 🔴 กฎที่ไฟล์นี้บังคับ: **ตรวจไม่ได้ ≠ ปกติ** และ **อ่านได้ ≠ เขียนได้**
 */

const NOW = '2026-12-24T09:00:00.000Z';
const w: ProbeResult = { kind: 'write', ok: true };
const r: ProbeResult = { kind: 'read', ok: true };

describe('ตัดสินสถานะฐาน', () => {
  it('probe แบบเขียนสำเร็จ = เขียวเต็ม และนับเป็นพิสูจน์แล้ว', () => {
    const l = liveness({ probe: w, now: NOW, lastOkAt: NOW });
    expect(l.verdict).toBe('writing');
    expect(l.light).toBe('🟢');
    expect(isProven(l)).toBe(true);
  });

  it('🔴 probe แบบอ่านสำเร็จ ห้ามนับเป็น "เขียนได้"', () => {
    const l = liveness({ probe: r, now: NOW, lastOkAt: NOW });
    expect(l.verdict).toBe('answering');
    expect(l.light).toBe('🟡');
    expect(isProven(l), 'อ่านได้ ≠ เขียนได้ — ฐานที่อ่านได้แต่เขียนไม่ได้ต้องไม่ผ่าน').toBe(false);
    expect(l.doesNotProve.join(' ')).toMatch(/ไม่ได้พิสูจน์ว่าเขียนได้/);
  });

  it('probe ล้ม = แดง และต้องไม่เดาสาเหตุ', () => {
    const l = liveness({ probe: { kind: 'write', ok: false, detail: 'HTTP 540', status: 540 }, now: NOW });
    expect(l.verdict).toBe('down');
    expect(l.light).toBe('🔴');
    expect(l.says).toMatch(/HTTP 540/);
    expect(l.doesNotProve.join(' '), 'ห้ามฟันธงว่าเพราะ pause').toMatch(/ยังไม่ได้บอกว่าเพราะอะไร/);
  });

  it('🔴 ยิงไม่ได้เลย = unknown ไม่ใช่เขียว และไม่ใช่ล่ม', () => {
    const l = liveness({ probe: { kind: 'none', ok: null }, now: NOW });
    expect(l.verdict).toBe('unknown');
    expect(isProven(l)).toBe(false);
    expect(l.doesNotProve.join(' ')).toMatch(/ไม่ได้แปลว่าฐานปกติ/);
    expect(l.doesNotProve.join(' ')).toMatch(/ไม่ได้แปลว่าฐานล่ม/);
  });
});

describe('ความเก่าของสัญญาณ', () => {
  it('คิดอายุจาก lastOkAt ได้ถูก', () => {
    const l = liveness({
      probe: { kind: 'write', ok: false }, now: NOW,
      lastOkAt: '2026-12-24T08:00:00.000Z',
    });
    expect(l.staleSeconds).toBe(3600);
  });

  it('🔴 ไม่รู้ว่าเคยสำเร็จเมื่อไร = เข้าข่ายเตือน (fail-closed)', () => {
    const l = liveness({ probe: { kind: 'write', ok: false }, now: NOW, lastOkAt: null });
    expect(l.staleSeconds).toBeNull();
    expect(isStale(l), 'ไม่รู้ ต้องไม่เงียบ').toBe(true);
  });

  it('เกณฑ์เตือนต้องสั้นกว่าเหตุการณ์จริงที่เคยเกิด (33 ชม.)', () => {
    expect(STALE_ALARM_SECONDS).toBeLessThan(33 * 60 * 60);
    const l = liveness({
      probe: { kind: 'write', ok: false }, now: NOW,
      lastOkAt: '2026-12-22T23:07:35.000Z',
    });
    expect(isStale(l), 'เหตุการณ์จริงครั้งที่แล้วต้องถูกจับได้').toBe(true);
  });

  it('เพิ่งสำเร็จ = ยังไม่เตือน', () => {
    const l = liveness({ probe: w, now: NOW, lastOkAt: NOW });
    expect(isStale(l)).toBe(false);
  });
});

describe('ไฟล์นี้ต้องไม่กลายเป็นคำกล่าวอ้างลอย ๆ', () => {
  const src = readFileSync(resolve(__dirname, '../dbLiveness.ts'), 'utf8');

  it('ต้องไม่มี import ที่ทำ I/O — ตรรกะล้วนถึงจะเทสต์ได้ครบ', () => {
    expect(src, 'ไฟล์ตัดสินต้องไม่ยิงเน็ตเอง').not.toMatch(/^import .*(supabase|fetch)/m);
  });

  it('ต้องบอกไว้ในไฟล์ว่าทำไมดู "แถวล่าสุด" แทนไม่ได้', () => {
    expect(src).toMatch(/ไม่มีคนมา/);
    expect(src).toMatch(/ท่อตาย/);
  });
});

describe('สถานะ HTTP ของด่าน — 200 เฉพาะเมื่อพิสูจน์ว่าเขียนได้', () => {
  /* 🔴 บั๊กจริงที่ Codex จับได้บน PR #513:
   *    เดิมเขียน `verdict === 'writing' || verdict === 'answering' ? 200 : 503`
   *    ⇒ rpc หายไป → ท่อถอยไปอ่านเงียบ ๆ → ตอบ 200 → เครื่องมือเฝ้าอ่านว่าเขียว
   *      ทั้งที่ "การเขียน" ไม่ได้ถูกตรวจอีกต่อไปแล้ว
   *    เทสต์รอบแรกปล่อยผ่านเพราะตรวจรูปร่างสตริงในไฟล์ ไม่ใช่พฤติกรรม  */

  it('🟢 writing = 200', () => {
    expect(httpStatusFor(liveness({ probe: w, now: NOW, lastOkAt: NOW }))).toBe(200);
  });

  it('🔴 answering (rpc หาย ถอยไปอ่าน) ต้องเป็น 503 ไม่ใช่ 200', () => {
    const l = liveness({ probe: r, now: NOW, lastOkAt: NOW });
    expect(l.verdict).toBe('answering');
    expect(httpStatusFor(l), 'ถอยไปอ่านแล้วตอบ 200 = ซ่อนว่าเลิกตรวจการเขียนไปแล้ว').toBe(503);
  });

  it('🔴 down และ unknown ต้องเป็น 503 ทั้งคู่', () => {
    expect(httpStatusFor(liveness({ probe: { kind: 'write', ok: false }, now: NOW }))).toBe(503);
    expect(httpStatusFor(liveness({ probe: { kind: 'none', ok: null }, now: NOW }))).toBe(503);
  });

  it('ต้องผูกกับ isProven() ที่เดียว — สถานะใหม่ในอนาคตปิดเองโดยปริยาย', () => {
    const all = [
      liveness({ probe: w, now: NOW, lastOkAt: NOW }),
      liveness({ probe: r, now: NOW, lastOkAt: NOW }),
      liveness({ probe: { kind: 'write', ok: false }, now: NOW }),
      liveness({ probe: { kind: 'none', ok: null }, now: NOW }),
    ];
    for (const l of all) {
      expect(httpStatusFor(l) === 200, `${l.verdict} ต้องตรงกับ isProven()`).toBe(isProven(l));
    }
  });
});
