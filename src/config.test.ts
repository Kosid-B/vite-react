import { describe, it, expect } from 'vitest';
import { isAdminEmail } from './config';

describe('isAdminEmail', () => {
  it('ตรงกับอีเมลแอดมิน (ไม่สนตัวพิมพ์เล็ก-ใหญ่)', () => {
    expect(isAdminEmail('support@b-tctraining.com')).toBe(true);
    expect(isAdminEmail('SUPPORT@B-TCTRAINING.COM')).toBe(true);
  });

  it('อีเมลอื่น / ว่าง / null → false', () => {
    expect(isAdminEmail('user@example.com')).toBe(false);
    expect(isAdminEmail('')).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
    expect(isAdminEmail(undefined)).toBe(false);
  });
});
