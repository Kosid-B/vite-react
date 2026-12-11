import { useEffect, useRef } from 'react';
import type { AppData } from '../types';
import { autoH } from '../utils';
import LawsHint from '../components/LawsHint';

interface Props {
  data: AppData;
  activeStage: number;
  onStageChange: (i: number) => void;
  onUpdate: (data: AppData) => void;
}

const SECTIONS = [
  { key: 'touch' as const, title: 'Inbound Touchpoints', color: '#1a4f8a' },
  { key: 'action' as const, title: 'สิ่งที่ลูกค้าทำ', color: '#1c1814' },
  { key: 'pain' as const, title: 'Pain Points', color: '#c44b2b' },
  { key: 'opp' as const, title: 'โอกาส (Opportunities)', color: '#2d6a4f' },
];

const LAWS = [
  { name: "Fitts's Law", desc: 'Target ใหญ่ → คลิกเร็วกว่า' },
  { name: "Hick's Law", desc: 'ตัวเลือกน้อย → ตัดสินใจเร็ว' },
  { name: 'Von Restorff', desc: 'สิ่งที่ต่างออกไป → จำได้มากกว่า' },
  { name: 'Common Region', desc: 'Frame เดียวกัน → เกี่ยวข้องกัน' },
  { name: 'Law of Proximity', desc: 'ข้อมูลใกล้กัน → สมองจับเป็นกลุ่ม' },
  { name: "Miller's Law", desc: 'จำได้ดีสุด 7±2 chunks' },
  { name: 'Doherty Threshold', desc: 'Feedback <400ms → ไม่รู้สึกว่ารอ' },
  { name: "Jakob's Law", desc: 'Pattern คุ้นเคย → ใช้งานง่าย' },
  { name: 'Aesthetic-Usability', desc: 'สวย → รู้สึกใช้ง่ายกว่า' },
];

export default function JourneyMap({ data, activeStage, onStageChange, onUpdate }: Props) {
  const emotionRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (emotionRef.current) autoH(emotionRef.current);
  }, [activeStage]);

  const stage = data.stages[activeStage];

  function saveEmotion(value: string) {
    const next = { ...data, stages: data.stages.map((s, i) => i === activeStage ? { ...s, emotion: value } : s) };
    onUpdate(next);
  }

  function saveItem(key: typeof SECTIONS[number]['key'], idx: number, value: string) {
    const next = {
      ...data,
      stages: data.stages.map((s, i) => {
        if (i !== activeStage) return s;
        const arr = [...s[key]];
        arr[idx] = value;
        return { ...s, [key]: arr };
      }),
    };
    onUpdate(next);
  }

  function addItem(key: typeof SECTIONS[number]['key']) {
    const next = {
      ...data,
      stages: data.stages.map((s, i) => {
        if (i !== activeStage) return s;
        return { ...s, [key]: [...s[key], 'รายการใหม่'] };
      }),
    };
    onUpdate(next);
  }

  function delItem(key: typeof SECTIONS[number]['key'], idx: number) {
    const next = {
      ...data,
      stages: data.stages.map((s, i) => {
        if (i !== activeStage) return s;
        const arr = s[key].filter((_, j) => j !== idx);
        return { ...s, [key]: arr };
      }),
    };
    onUpdate(next);
  }

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Customer Journey Map</div>
        <div className="page-meta">
          <span className="meta-chip">Strategy Consulting</span>
          <span className="meta-chip">SME · ทีม 10–100 คน</span>
          <span className="meta-chip">Inbound</span>
          <LawsHint laws={LAWS} />
        </div>
      </div>

      {/* Stage strip */}
      <div className="stage-strip">
        {data.stages.map((s, i) => (
          <button key={s.id} className={`stage-chip ${i === activeStage ? 'active' : ''}`} onClick={() => onStageChange(i)}>
            <span className="stage-num">{i + 1}</span>
            {s.label}
          </button>
        ))}
      </div>

      {/* Emotion row */}
      <div className="emotion-row">
        <div className="emotion-stage-title">{stage.title}</div>
        <div className="emotion-divider" />
        <div className="emotion-content">
          <div className="emotion-lbl">ความรู้สึกลูกค้า</div>
          <textarea
            ref={emotionRef}
            className="emotion-text"
            rows={1}
            defaultValue={stage.emotion}
            key={`emotion-${activeStage}`}
            onBlur={e => saveEmotion(e.target.value)}
            onChange={e => autoH(e.target)}
            spellCheck={false}
          />
        </div>
      </div>

      {/* 2x2 quadrant grid */}
      <div className="journey-grid">
        {SECTIONS.map(sec => (
          <div key={sec.key} className="jq">
            <div className="jq-head">
              <span className="jq-title" style={{ color: sec.color }}>{sec.title}</span>
            </div>
            <div className="jq-body">
              {stage[sec.key].map((item, idx) => (
                <div key={idx} className="ji">
                  <span className="ji-bullet">›</span>
                  <textarea
                    className="ji-text"
                    rows={1}
                    defaultValue={item}
                    key={`${sec.key}-${activeStage}-${idx}`}
                    onBlur={e => saveItem(sec.key, idx, e.target.value)}
                    onChange={e => autoH(e.target)}
                    ref={el => { if (el) autoH(el); }}
                    spellCheck={false}
                  />
                  <button className="ji-del" onClick={() => delItem(sec.key, idx)}>×</button>
                </div>
              ))}
              <button className="add-row" onClick={() => addItem(sec.key)}>＋ เพิ่มรายการ</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
