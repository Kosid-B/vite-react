import { describe, it, expect } from 'vitest';
import { promptPayPayload, promptPayQrUrl, baht } from './utils';

describe('promptPayPayload', () => {
  it('คืนค่าว่างถ้า target ไม่ถูกต้อง', () => {
    expect(promptPayPayload('123')).toBe('');
    expect(promptPayPayload('')).toBe('');
  });

  it('เบอร์มือถือ → proxy 0066 + 9 หลัก (ตัด 0 นำหน้า), แบบ static', () => {
    const p = promptPayPayload('0817817773');
    expect(p.startsWith('000201')).toBe(true); // payload format indicator
    expect(p).toContain('010211');             // POI method 11 = static (ไม่มีจำนวนเงิน)
    expect(p).toContain('0066817817773');      // proxy value (ตัด 0 นำหน้า + 0066)
    expect(p).toContain('5303764');            // สกุลเงิน THB (764)
    expect(p).toContain('5802TH');             // ประเทศ
    expect(p).not.toContain('5406');           // ไม่มี tag 54 (จำนวนเงิน)
    expect(p.slice(-8, -4)).toBe('6304');      // CRC tag + length
    expect(p.slice(-4)).toMatch(/^[0-9A-F]{4}$/);
  });

  it('มีจำนวนเงิน → dynamic (POI 12) + tag 54', () => {
    const p = promptPayPayload('0817817773', 100);
    expect(p).toContain('010212');     // POI method 12 = dynamic
    expect(p).toContain('5406100.00'); // tag 54, len 06, '100.00'
  });

  it('เลข 13 หลัก (บัตร ปชช./ผู้เสียภาษี) → proxy tag 02', () => {
    const p = promptPayPayload('1234567890123');
    expect(p).toContain('02131234567890123'); // '02' + len '13' + digits
  });

  it('CRC16 ถูกต้อง (checksum ครอบทั้ง payload)', () => {
    const p = promptPayPayload('0817817773', 250.5);
    const body = p.slice(0, -4);
    const crc = p.slice(-4);
    // คำนวณ CRC-16/CCITT-FALSE ใหม่แบบอิสระ แล้วเทียบ
    let c = 0xffff;
    for (const ch of body) {
      c ^= ch.charCodeAt(0) << 8;
      for (let j = 0; j < 8; j++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
    }
    expect(crc).toBe(c.toString(16).toUpperCase().padStart(4, '0'));
  });
});

describe('promptPayQrUrl', () => {
  it('สร้าง URL promptpay.io (ตัดอักขระที่ไม่ใช่ตัวเลข)', () => {
    expect(promptPayQrUrl('081-781-7773')).toBe('https://promptpay.io/0817817773.png');
    expect(promptPayQrUrl('0817817773', 100)).toBe('https://promptpay.io/0817817773/100.00.png');
  });
});

describe('baht', () => {
  it('ใส่สัญลักษณ์ ฿ + คั่นหลักพัน', () => {
    expect(baht(1500)).toContain('฿');
    expect(baht(1500)).toContain('1,500');
    expect(baht(0)).toBe('฿0');
  });
});
