// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DEFAULT_DATA } from '../../data';
import type { Action } from '../../types';
import { bangkokToday, editActionReview, isOverdue, newReviewAction, toggleActionCompletion } from '../../lib/actionReview';
import PriorityActions from '../PriorityActions';

afterEach(cleanup);

describe('Priority Actions review', () => {
  it('closes a newly created action with evidence without marking the outcome achieved', () => {
    function EditingFixture() {
      const [data, setData] = useState({ ...DEFAULT_DATA, actions: [] as Action[] });
      return <PriorityActions data={data} onUpdate={setData} />;
    }
    render(<EditingFixture />);
    fireEvent.click(screen.getByRole('button', {name: '+ เพิ่มงานติดตามผล'}));
    fireEvent.change(screen.getByRole('textbox', {name: 'ชื่องานที่ 1'}), {target: {value: 'ตรวจลูกหนี้ครบกำหนด'}});
    const section = within(screen.getByRole('group', {name: 'ติดตามงานที่ 1'}));
    fireEvent.click(screen.getByRole('button', {name: 'ปิดงานที่ 1'}));
    expect(section.getByRole('alert').textContent).toContain('หลักฐาน');
    fireEvent.change(section.getByLabelText('ผู้รับผิดชอบ'), {target: {value: 'ผู้จัดการฝ่ายบัญชี'}});
    fireEvent.change(section.getByLabelText('วันครบกำหนด'), {target: {value: '2020-12-01'}});
    expect(section.getByText('เลยกำหนด')).toBeTruthy();
    fireEvent.change(section.getByLabelText('หลักฐานการปิดงาน'), {target: {value: 'ใบสรุปการตรวจทบทวน DEMO-51'}});
    fireEvent.click(screen.getByRole('button', {name: 'ปิดงานที่ 1'}));
    expect(section.getByText(/ผลลัพธ์: ยังไม่วัดผล/)).toBeTruthy();
    expect(screen.getByRole('button', {name: 'เปิดงานที่ 1 อีกครั้ง'}).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(section.getByLabelText('ผลลัพธ์ที่วัดได้'), {target: {value: 'improved'}});
    expect(section.getByRole('alert').textContent).toContain('หลักฐานผลลัพธ์');
    fireEvent.change(section.getByLabelText('หลักฐานผลลัพธ์'), {target: {value: 'ตรวจรอบถัดไป: เคสค้าง 3 → 1'}});
    fireEvent.change(section.getByLabelText('ผลลัพธ์ที่วัดได้'), {target: {value: 'improved'}});
    expect(section.getByText(/ผลลัพธ์: ดีขึ้น/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', {name: 'เปิดงานที่ 1 อีกครั้ง'}));
    expect(section.queryByLabelText('ผลลัพธ์ที่วัดได้')).toBeNull();
    expect(section.getByLabelText('หลักฐานการปิดงาน')).toHaveProperty('value', 'ใบสรุปการตรวจทบทวน DEMO-51');
  });

  it('does not invent evidence or outcome for a legacy closed action', () => {
    const legacy: Action = { done: false, title: '', desc: '', priority: 2, nb: '', nt: '', tags: [] };
    const action = { ...legacy, title: 'Legacy', done: true };
    expect(toggleActionCompletion({ ...legacy, title: 'Legacy' }, '2026-12-04').action).toEqual(action);
    render(<PriorityActions data={{ ...DEFAULT_DATA, actions: [action] }} onUpdate={() => {}} />);
    expect(screen.getByText('งานเดิมปิดแล้ว แต่ไม่มีบันทึกหลักฐานตามขั้นตอนใหม่')).toBeTruthy();
    expect(screen.queryByLabelText('ผลลัพธ์ที่วัดได้')).toBeNull();
    expect(toggleActionCompletion(action, '2026-12-04').action).toEqual({ ...action, done: false });
  });

  it('uses Bangkok dates, accepts due day and flags the first day overdue', () => {
    const today = bangkokToday(new Date('2026-12-03T17:00:00Z'));
    expect(today).toBe('2026-12-04');
    let action = newReviewAction();
    expect(editActionReview(action, 'dueOn', '2026-02-30')).toBe(action);
    action = editActionReview(action, 'dueOn', '2026-12-04');
    expect(isOverdue(action, today)).toBe(false);
    expect(isOverdue(action, '2026-12-05')).toBe(true);
  });

  it('keeps review metadata through the workspaces JSON storage format', () => {
    let action = { ...newReviewAction(), title: 'ติดตามผล' };
    for (const [field, value] of [['owner', 'ทีม A'], ['dueOn', '2026-12-04'], ['evidence', 'REV-DEMO-1']] as const) {
      action = editActionReview(action, field, value);
    }
    const closed = toggleActionCompletion(action, '2026-12-04').action;
    expect(JSON.parse(JSON.stringify({ ...DEFAULT_DATA, actions: [closed] })).actions).toEqual([closed]);
    expect(closed.review?.outcome).toBe('pending');
    expect(editActionReview(closed, 'dueOn', '2026-12-31')).toBe(closed);
  });
});
