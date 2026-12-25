import { useEffect } from 'react';
import type { AppData } from '../types';
import { autoH } from '../utils';
import LawsHint from '../components/LawsHint';

interface Props {
  data: AppData;
  onUpdate: (data: AppData) => void;
}

const LAWS = [
  { name: 'Zeigarnik Effect', desc: 'งานที่ยังไม่เสร็จดึงความสนใจมากกว่า' },
  { name: 'Goal-Gradient', desc: 'Progress bar ทำให้อยากทำให้จบ' },
  { name: 'Peak-End Rule', desc: 'ทำครบแล้วมี celebration moment ที่น่าจดจำ' },
  { name: "Fitts's Law", desc: 'Checkbox 32px คลิกง่าย ไม่พลาด' },
];
export default function PriorityActions({ data, onUpdate }: Props) {
  const done = data.actions.filter(a => a.done).length;
  const total = data.actions.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const allDone = done === total;

  useEffect(() => { document.querySelectorAll<HTMLTextAreaElement>('.a-desc').forEach(autoH); }, [data.actions]);

  function toggle(ai: number) {
    const actions = data.actions.map((a, i) => i === ai ? { ...a, done: !a.done } : a);
    onUpdate({ ...data, actions });
  }
  function saveField(ai: number, field: 'title' | 'desc', value: string) {
    const actions = data.actions.map((a, i) => i === ai ? { ...a, [field]: value } : a);
    onUpdate({ ...data, actions });
  }

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Priority Actions</div>
        <div className="page-meta">
          <span className="meta-chip">เรียงจาก Impact สูงสุด</span>
          <LawsHint laws={LAWS} />
        </div>
      </div>
      <div className="progress-header">
        <div className="progress-text"><b>{done}</b> / {total} เสร็จแล้ว</div>
        <div className="progress-track"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
      </div>
      <div className={`celebration ${allDone ? 'show' : ''}`}>
        <div className="celebration-emoji">🎉</div>
        <div className="celebration-title">ทำครบทุก Action แล้ว!</div>
        <div className="celebration-sub">ทีมของคุณพร้อมแล้วสำหรับขั้นตอนถัดไป<br />ลองเพิ่ม action ใหม่หรือ reset เพื่อเริ่มรอบถัดไป</div>
      </div>
      <div className="action-list">
        {data.actions.map((a, ai) => (
          <div key={ai} className={`a-item priority-${a.priority} ${a.done ? 'done' : ''}`}>
            <div className={`a-check ${a.done ? 'checked' : ''}`} onClick={() => toggle(ai)}>
              {a.done && <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            </div>
            <div className="a-num" style={{ background: a.nb, color: a.nt }}>{ai + 1}</div>
            <div className="a-body">
              <input className="a-title" defaultValue={a.title} key={`title-${ai}`} onBlur={e => saveField(ai, 'title', e.target.value)} spellCheck={false} />
              <textarea className="a-desc" rows={2} defaultValue={a.desc} key={`desc-${ai}`} onBlur={e => saveField(ai, 'desc', e.target.value)} onChange={e => autoH(e.target)} ref={el => { if (el) autoH(el); }} spellCheck={false} />
              <div className="a-tags">{a.tags.map((t, ti) => <span key={ti} className={`tag ${t.c}`}>{t.l}</span>)}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
