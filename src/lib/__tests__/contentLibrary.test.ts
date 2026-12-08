import { describe, expect, it } from 'vitest';
import { approvalRate, checkGuardrails, newContentItem, transition } from '../contentLibrary';

const item = (title: string, body: string) => newContentItem({ title, body, channel: 'social' });

describe('contentLibrary guardrails + flow', () => {
  it('flags overclaims and empty content', () => {
    expect(checkGuardrails({ title: 'a', body: 'รับประกันรายได้ 10 เท่า' }).map(i => i.code)).toContain('overclaim');
    expect(checkGuardrails({ title: '', body: '' }).map(i => i.code)).toContain('empty');
  });
  it('does not apply CEO AI pricing to the user\'s own content', () => {
    expect(checkGuardrails({ title: 'เมนูใหม่', body: 'ข้าวกล่อง 390 บาท' })).toEqual([]);
  });
  it('blocks approval when guardrails fail, allows when clean', () => {
    const bad = { ...item('ok', 'การันตีผล'), status: 'review' as const };
    expect(transition(bad, 'approved').ok).toBe(false);
    const r = transition({ ...item('ok', 'ข้อความปกติ'), status: 'review' as const }, 'approved');
    expect(r.ok && r.item.status).toBe('approved');
  });
  it('rejects illegal jumps (draft → published)', () => {
    expect(transition(item('a', 'b'), 'published').ok).toBe(false);
  });
  it('approvalRate is null with no items', () => {
    expect(approvalRate([])).toBeNull();
  });
});
