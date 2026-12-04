import { useEffect, useState } from 'react';
import type { AppData } from '../types';
import { autoH } from '../utils';
import { bangkokToday, editActionReview, isOverdue, newReviewAction, outcomeLabels, toggleActionCompletion, type ActionReviewField } from '../lib/actionReview';
import './PriorityActions.css';

interface Props {
  data: AppData;
  onUpdate: (data: AppData) => void;
}

export default function PriorityActions({ data, onUpdate }: Props) {
  const done = data.actions.filter(a => a.done).length;
  const total = data.actions.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const allDone = total > 0 && done === total;
  const [errors, setErrors] = useState<Record<number, string>>({});
  const today = bangkokToday(new Date());

  useEffect(() => {
    document.querySelectorAll<HTMLTextAreaElement>('.a-desc').forEach(autoH);
  }, [data.actions]);

  function toggle(ai: number) {
    const result = toggleActionCompletion(data.actions[ai], bangkokToday(new Date()));
    setErrors(prev => ({ ...prev, [ai]: result.error ?? '' }));
    if (!result.error) onUpdate({ ...data, actions: data.actions.map((a, i) => i === ai ? result.action : a) });
  }

  function saveField(ai: number, field: 'title' | 'desc', value: string) {
    const actions = data.actions.map((a, i) => i === ai ? { ...a, [field]: value } : a);
    onUpdate({ ...data, actions });
  }

  function reviewField(ai: number, field: ActionReviewField, value: string) {
    const current = data.actions[ai];
    const next = editActionReview(current, field, value);
    if (field === 'outcome' && next === current && value !== current.review?.outcome) {
      setErrors(prev => ({ ...prev, [ai]: 'กรุณากรอกหลักฐานผลลัพธ์ก่อนบันทึกผล' }));
    } else if (next !== current) {
      setErrors(prev => ({ ...prev, [ai]: '' }));
      onUpdate({ ...data, actions: data.actions.map((a, i) => i === ai ? next : a) });
    }
  }

  return (
    <div className="action-review-page">
      <div className="page-header">
        <div className="page-title">Priority Actions</div>
        <div className="page-meta">
          <span className="meta-chip">เรียงจาก Impact สูงสุด</span>
          <span className="law-badge" data-tip={"Zeigarnik Effect: งานที่ยังไม่เสร็จ\nดึงความสนใจมากกว่างานที่เสร็จแล้ว"}>Zeigarnik Effect</span>
          <span className="law-badge" data-tip={"Goal-Gradient Effect: Progress bar\nทำให้อยากทำให้เสร็จเร็วขึ้น"}>Goal-Gradient</span>
          <span className="law-badge" data-tip={"Peak-End Rule: เมื่อทำครบ 6 ข้อ\nจะมี celebration moment ที่น่าจดจำ"}>Peak-End Rule</span>
          <span className="law-badge" data-tip={"Fitts's Law: checkbox 32px\nคลิกได้ง่าย ไม่พลาด"}>Fitts's Law</span>
        </div>
      </div>

      <div className="progress-header">
        <div className="progress-text"><b>{done}</b> / {total} เสร็จแล้ว</div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className={`celebration ${allDone ? 'show' : ''}`}>
        <div className="celebration-emoji">🎉</div>
        <div className="celebration-title">ทำครบทุก Action แล้ว!</div>
        <div className="celebration-sub">
          ทีมของคุณพร้อมแล้วสำหรับขั้นตอนถัดไป<br />
          ลองเพิ่ม action ใหม่หรือ reset เพื่อเริ่มรอบถัดไป
        </div>
      </div>

      <button className="action-review-add" type="button" onClick={() => onUpdate({ ...data, actions: [...data.actions, newReviewAction()] })}>+ เพิ่มงานติดตามผล</button>
      <div className="action-list">
        {data.actions.map((a, ai) => (
          <div key={ai} className={`a-item priority-${a.priority} ${a.done ? 'done' : ''}`}>
            <button type="button" className={`a-check ${a.done ? 'checked' : ''}`} onClick={() => toggle(ai)}
              aria-label={a.done ? `เปิดงานที่ ${ai + 1} อีกครั้ง` : `ปิดงานที่ ${ai + 1}`} aria-pressed={a.done}
              title={a.done ? 'เปิดงานอีกครั้ง' : 'ปิดงาน'}>
              {a.done && (
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M2 6l3 3 5-5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </button>
            <div className="a-num" style={{ background: a.nb, color: a.nt }}>{ai + 1}</div>
            <div className="a-body">
              <input
                className="a-title"
                aria-label={`ชื่องานที่ ${ai + 1}`}
                value={a.title}
                key={`title-${ai}`}
                onChange={e => saveField(ai, 'title', e.target.value)}
                spellCheck={false}
              />
              <textarea
                className="a-desc"
                rows={2}
                aria-label={`รายละเอียดงานที่ ${ai + 1}`}
                value={a.desc}
                key={`desc-${ai}`}
                onChange={e => { autoH(e.target); saveField(ai, 'desc', e.target.value); }}
                ref={el => { if (el) autoH(el); }}
                spellCheck={false}
              />
              <fieldset className="action-review-fields">
                <legend>ติดตามงานที่ {ai + 1}</legend>
                <label>ผู้รับผิดชอบ
                  <input value={a.review?.owner ?? ''} maxLength={120} readOnly={a.done} onChange={e => reviewField(ai, 'owner', e.currentTarget.value)} />
                </label>
                <label>วันครบกำหนด
                  <input type="date" value={a.review?.dueOn ?? ''} readOnly={a.done} onChange={e => reviewField(ai, 'dueOn', e.currentTarget.value)} />
                </label>
                <label className="action-review-wide">หลักฐานการปิดงาน
                  <textarea value={a.review?.evidence ?? ''} rows={2} maxLength={1000} readOnly={a.done} onChange={e => reviewField(ai, 'evidence', e.currentTarget.value)} placeholder="ระบุเลขอ้างอิงหรือสรุปหลักฐาน" />
                </label>
                {isOverdue(a, today) && <span className="action-review-overdue">เลยกำหนด</span>}
                {a.done && !a.review?.closedOn && <p className="action-review-wide">งานเดิมปิดแล้ว แต่ไม่มีบันทึกหลักฐานตามขั้นตอนใหม่</p>}
                {a.done && a.review?.closedOn && <>
                  <p className="action-review-wide">ปิดงานแล้ว {a.review.closedOn} · ผลลัพธ์: {outcomeLabels[a.review.outcome]}</p>
                  <label className="action-review-wide">หลักฐานผลลัพธ์
                    <textarea value={a.review.outcomeEvidence ?? ''} rows={2} maxLength={1000} readOnly={a.review.outcome !== 'pending'} onChange={e => reviewField(ai, 'outcomeEvidence', e.currentTarget.value)} placeholder="ระบุผลที่วัดได้จริงและที่มาของข้อมูล" />
                  </label>
                  <label className="action-review-wide">ผลลัพธ์ที่วัดได้
                    <select value={a.review.outcome} onChange={e => reviewField(ai, 'outcome', e.currentTarget.value)}>
                      {Object.entries(outcomeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                </>}
                {errors[ai] && <p className="action-review-wide action-review-overdue" role="alert">{errors[ai]}</p>}
              </fieldset>
              <div className="a-tags">
                {a.tags.map((t, ti) => (
                  <span key={ti} className={`tag ${t.className}`}>{t.label}</span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
