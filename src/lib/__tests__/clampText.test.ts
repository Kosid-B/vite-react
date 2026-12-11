import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CLAMP_LINES, OVERFLOW_TOLERANCE_PX, CLAMP_MEASURED,
  undecidableCharRange, isOverflowing, clampToggleLabel,
} from '../clampText';

/**
 * ด่านของ "ย่อข้อความไว้ใต้การแตะ" — ขั้น ② ของงาน UX (11 ธ.ค. 2569)
 *
 * 🔴 ความผิดที่ด่านนี้กัน: **ตั้งเกณฑ์ว่า "ยาวเกิน N อักขระถึงขึ้นปุ่ม"**
 *    วัดจริงบนหน้า `บริษัท AI` แล้วพบว่าจำนวนอักขระตัดสินไม่ได้ —
 *    มือถือล้นที่ ≥139 · เดสก์ท็อปล้นที่ ≥76 · และช่วง 76–97 **ทับซ้อน**
 *    ⇒ เกณฑ์อักขระให้ทั้ง "ปุ่มที่กดแล้วไม่มีอะไรกาง" และ "ใบที่ล้นแต่ไม่มีปุ่ม"
 *    ⇒ ต้องให้เบราว์เซอร์ตอบด้วย scrollHeight/clientHeight เท่านั้น
 */

const ROOT = join(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const CLAMP_LIB = read('src/lib/clampText.ts');
const CLAMP_TSX = read('src/components/ClampText.tsx');
const CSS = read('src/index.css');

/** ตัดคอมเมนต์และสตริงออกก่อนสแกน — ไม่งั้นคำอธิบายของเราเองทำให้ด่านแดงเอง */
const codeOnly = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');

describe('clampText — เบราว์เซอร์ตอบ ไม่ใช่จำนวนอักขระตอบ', () => {
  it('ตัดสินจาก scrollHeight/clientHeight', () => {
    expect(isOverflowing({ scrollHeight: 56, clientHeight: 38 })).toBe(true);
    expect(isOverflowing({ scrollHeight: 38, clientHeight: 38 })).toBe(false);
  });

  it('เผื่อ sub-pixel — ล้นไม่ถึง 1px ไม่นับว่าล้น (ไม่งั้นขึ้นปุ่มฟรีทุกใบ)', () => {
    expect(isOverflowing({ scrollHeight: 38 + OVERFLOW_TOLERANCE_PX, clientHeight: 38 })).toBe(false);
    expect(isOverflowing({ scrollHeight: 38 + OVERFLOW_TOLERANCE_PX + 0.5, clientHeight: 38 })).toBe(true);
  });

  it('ยังไม่ถูกวาด (clientHeight 0 เช่น jsdom/ซ่อนอยู่) = ตอบไม่ได้ ⇒ ไม่ขึ้นปุ่ม', () => {
    expect(isOverflowing({ scrollHeight: 120, clientHeight: 0 })).toBe(false);
    expect(isOverflowing({ scrollHeight: NaN, clientHeight: 38 })).toBe(false);
  });

  it('🔴 ช่วงที่จำนวนอักขระตัดสินไม่ได้ ต้องไม่ว่าง — นี่คือหลักฐานว่าห้ามใช้เกณฑ์อักขระ', () => {
    const r = undecidableCharRange();
    expect(r).not.toBeNull();
    const [lo, hi] = r!;
    expect(lo).toBeLessThanOrEqual(hi);
    expect(lo).toBe(CLAMP_MEASURED.desktop.minCharsThatOverflow);
    expect(hi).toBe(CLAMP_MEASURED.maxCharsThatFit);
  });

  it('🔴 ห้ามมีเกณฑ์ตามความยาวข้อความในโค้ดของระบบนี้', () => {
    for (const [name, src] of [['clampText.ts', CLAMP_LIB], ['ClampText.tsx', CLAMP_TSX]] as const) {
      const code = codeOnly(src);
      expect(code, `${name} ห้ามตัดสินจาก .length`).not.toMatch(/\.length\s*[<>]/);
      expect(code, `${name} ห้ามอ่านความยาวข้อความมาตัดสิน`).not.toMatch(/text\s*\.\s*length/);
    }
  });

  it('ค่าที่วัดได้ถูกล็อกไว้พร้อมวันที่และวิธีนับ (แก้ได้ต่อเมื่อวัดใหม่)', () => {
    expect(CLAMP_MEASURED.measuredAt).toBe('2026-12-11');
    expect(CLAMP_MEASURED.cards).toBe(61);
    expect(CLAMP_MEASURED.mobile).toEqual({ viewport: 390, descWidth: 330, minCharsThatOverflow: 139 });
    expect(CLAMP_MEASURED.desktop).toEqual({ viewport: 1320, descWidth: 219, minCharsThatOverflow: 76 });
    expect(CLAMP_MEASURED.maxCharsThatFit).toBe(97);
  });

  it('ป้ายปุ่มมีคำพูดเดียว', () => {
    expect(clampToggleLabel(false)).toBe('อ่านต่อ');
    expect(clampToggleLabel(true)).toBe('ย่อ');
  });
});

describe('ClampText.tsx — ของที่พังเงียบได้', () => {
  it('วัดใหม่เมื่อความกว้างเปลี่ยน (ResizeObserver) — ไม่งั้นหมุนจอแล้วปุ่มผิด', () => {
    expect(CLAMP_TSX).toMatch(/new ResizeObserver/);
    expect(CLAMP_TSX).toMatch(/\.disconnect\(\)/);
  });

  it('ปุ่มขึ้นเฉพาะเมื่อล้นจริง — ไม่ใช่ขึ้นทุกใบ', () => {
    expect(CLAMP_TSX).toMatch(/\{overflow\s*&&/);
  });

  it('วัดตอน "ย่ออยู่" เท่านั้น — ตอนกางแล้ว scrollHeight = clientHeight เสมอ ⇒ ปุ่มจะหายไปเอง', () => {
    expect(CLAMP_TSX).toMatch(/dataset\.expanded/);
  });

  it('เข้าถึงได้: ปุ่มบอกสถานะด้วย aria-expanded', () => {
    expect(CLAMP_TSX).toMatch(/aria-expanded=\{expanded\}/);
  });

  it('ใช้ isOverflowing จาก lib ไม่เขียนเงื่อนไขซ้ำในคอมโพเนนต์', () => {
    expect(CLAMP_TSX).toMatch(/isOverflowing\(/);
    expect(codeOnly(CLAMP_TSX)).not.toMatch(/scrollHeight\s*>/);
  });
});

describe('CSS ของ clamp — ต้องตรงกับค่าในโค้ด', () => {
  const block = CSS.match(/\.clamp-text\s*\{[^}]*\}/)?.[0] ?? '';

  it('.clamp-text ย่อด้วย line-clamp จากตัวแปร และจำนวนบรรทัดตรงกับ CLAMP_LINES', () => {
    expect(block).toMatch(/-webkit-line-clamp:\s*var\(--clamp-lines\)/);
    expect(block).toMatch(new RegExp(`--clamp-lines:\\s*${CLAMP_LINES}\\b`));
    expect(block).toMatch(/display:\s*-webkit-box/);
    expect(block).toMatch(/overflow:\s*hidden/);
  });

  it('.is-open ปลด clamp จริง (ไม่งั้นกดแล้วไม่กาง)', () => {
    const open = CSS.match(/\.clamp-text\.is-open\s*\{[^}]*\}/)?.[0] ?? '';
    expect(open).toMatch(/-webkit-line-clamp:\s*unset/);
  });

  it('🔴 ปุ่มห้ามเขียนสีตายตัว — ต้องใช้โทเคน (GOTCHA #4b: เข้มบนเข้ม contrast 1.00)', () => {
    const more = CSS.match(/\.clamp-more\s*\{[^}]*\}/)?.[0] ?? '';
    expect(more).not.toBe('');
    expect(more).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    // 🔴 ต้องเป็นคู่ `-text` ที่พลิกตามธีม — `--blue` เป็นสีแบรนด์ที่ไม่พลิก
    //    (ด่าน themeSafeColor จับได้จริงตอนรอบนี้: หนี้สีสดโต 271 → 272)
    expect(more).toMatch(/color:\s*var\(--blue-text\)/);
  });
});
