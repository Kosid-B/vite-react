import type { Action, ActionReviewOutcome } from '../types';

export type ActionReviewField = 'owner' | 'dueOn' | 'evidence' | 'outcome' | 'outcomeEvidence';
export const outcomeLabels: Record<ActionReviewOutcome, string> = {
  pending: 'ยังไม่วัดผล',
  improved: 'ดีขึ้น',
  unchanged: 'ไม่เปลี่ยน',
  worsened: 'แย่ลง',
};

export function newReviewAction(): Action {
  return { review: { outcome: 'pending' }, title: '', desc: '', priority: 2, done: false, nb: '#e3f1fb', nt: '#23425b', tags: [] };
}

export function bangkokToday(now: Date): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const val = (key: string) => parts.find(part => part.type === key)?.value;
  return [val('year'), val('month'), val('day')].join('-');
}

function isDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

export function isOverdue(action: Action, today: string): boolean {
  const due = action.review?.dueOn;
  return !action.done && !!due && isDay(due) && due < today;
}

export function editActionReview(action: Action, field: ActionReviewField, raw: string): Action {
  const value = raw;
  if (field === 'dueOn' && value && !isDay(value)) return action;
  if ((field === 'owner' || field === 'dueOn' || field === 'evidence') && action.done) return action;
  if (field === 'outcomeEvidence') {
    if (!action.done || !action.review?.closedOn) return action;
    if (!value.trim() && action.review.outcome !== 'pending') return action;
  }
  if (field === 'outcome') {
    if (value !== 'pending' && value !== 'improved' && value !== 'unchanged' && value !== 'worsened') return action;
    if (!action.done || !action.review?.closedOn || (value !== 'pending' && !action.review.outcomeEvidence?.trim())) return action;
    return { ...action, review: { ...action.review, outcome: value } };
  }
  return { ...action, review: { outcome: 'pending', ...action.review, [field]: value } };
}

export function toggleActionCompletion(action: Action, today: string): {action: Action; error?: string} {
  if (action.done) {
    if (!action.review) return { action: { ...action, done: false } };
    const { owner, dueOn, evidence } = action.review;
    return { action: { ...action, done: false, review: { owner, dueOn, evidence, outcome: 'pending' } } };
  }
  const review = action.review;
  // Existing unchecked tasks can still be closed normally unless opted into tracking.
  if (!review) return { action: { ...action, done: true } };
  if (!action.title.trim()) return { action, error: 'กรุณากรอกชื่องานก่อนปิดงาน' };
  if (!review?.owner?.trim() || !review.dueOn || !isDay(review.dueOn) || !review.evidence?.trim())
    return { action, error: 'กรุณากรอกผู้รับผิดชอบ วันครบกำหนด และหลักฐานการปิดงาน' };
  if (!isDay(today)) return { action, error: 'บันทึกวันปิดงานไม่สำเร็จ' };
  return { action: { ...action, done: true, review: { ...review, closedOn: today, outcome: 'pending' } } };
}
