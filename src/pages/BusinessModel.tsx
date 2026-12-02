import { useState } from 'react';
import type { AppData, BMCData } from '../types';

interface Props {
  data: AppData;
  onUpdate: (data: AppData) => void;
}

const BMC_BLOCKS: Array<{ key: keyof BMCData; label: string; sub: string; cls: string }> = [
  { key: 'partners',      label: 'Key Partners',       sub: 'KP', cls: 'bmc-kp' },
  { key: 'activities',    label: 'Key Activities',      sub: 'KA', cls: 'bmc-ka' },
  { key: 'value',         label: 'Value Propositions',  sub: 'VP', cls: 'bmc-vp' },
  { key: 'relationships', label: 'Customer Relations',  sub: 'CR', cls: 'bmc-cr' },
  { key: 'segments',      label: 'Customer Segments',   sub: 'CS', cls: 'bmc-cs' },
  { key: 'resources',     label: 'Key Resources',       sub: 'KR', cls: 'bmc-kr' },
  { key: 'channels',      label: 'Channels',            sub: 'CH', cls: 'bmc-ch' },
  { key: 'costs',         label: 'Cost Structure',      sub: 'C$', cls: 'bmc-co' },
  { key: 'revenue',       label: 'Revenue Streams',     sub: 'R$', cls: 'bmc-re' },
];

const DE24_STEPS = [
  { phase: 'ลูกค้าของคุณคือใคร', steps: [
    'ระบุ Market Segmentation',
    'เลือก Beachhead Market',
    'สร้าง End User Profile',
    'คำนวณ TAM ของ Beachhead Market',
    'กำหนด Persona ของลูกค้า',
    'Full Life Cycle Use Case',
  ]},
  { phase: 'คุณค่าที่นำเสนอ', steps: [
    'High-Level Product Specification',
    'Quantify the Value Proposition',
    'Identify Your Next 10 Customers',
    'Define Core',
    'Chart Competitive Position',
    'Determine Customer\'s DMU',
  ]},
  { phase: 'กระบวนการขายและรายได้', steps: [
    'Map Sales Process to Acquire Customer',
    'Model the LTV of Customer',
    'Map Sales Process to Acquire Paying Customer',
    'Identify Key Assumptions',
    'Test Key Assumptions',
    'Define MVBP',
  ]},
  { phase: 'ทดสอบและขยายธุรกิจ', steps: [
    'Show Product / Market Fit',
    'Build Business Model',
    'Develop Product Plan',
    'Define Follow-on Markets',
    'Set up Metrics that Matter',
    'Calculate Cost of Customer Acquisition',
  ]},
];

export default function BusinessModel({ data, onUpdate }: Props) {
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const bm = data.businessModel;

  function saveBMC(key: keyof BMCData, items: string[]) {
    onUpdate({
      ...data,
      businessModel: {
        ...bm,
        bmc: { ...bm.bmc, [key]: items },
      },
    });
  }

  function toggleDE(si: number) {
    const de24 = bm.de24.map((s, i) => i === si ? { ...s, done: !s.done } : s);
    onUpdate({ ...data, businessModel: { ...bm, de24 } });
  }

  function saveNotes(si: number, notes: string) {
    const de24 = bm.de24.map((s, i) => i === si ? { ...s, notes } : s);
    onUpdate({ ...data, businessModel: { ...bm, de24 } });
  }

  function addItem(key: keyof BMCData) {
    saveBMC(key, [...bm.bmc[key], '']);
  }

  function deleteItem(key: keyof BMCData, idx: number) {
    saveBMC(key, bm.bmc[key].filter((_, i) => i !== idx));
  }

  function saveItem(key: keyof BMCData, idx: number, val: string) {
    const arr = [...bm.bmc[key]];
    arr[idx] = val;
    saveBMC(key, arr);
  }

  const doneCount = bm.de24.filter(s => s.done).length;

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Business Model</div>
        <div className="page-meta">
          <span className="meta-chip">Business Model Canvas</span>
          <span className="meta-chip">DE 24 Steps</span>
        </div>
      </div>

      <div className="bmc-section-label">Business Model Canvas</div>
      <div className="bmc-canvas">
        {BMC_BLOCKS.map(({ key, label, sub, cls }) => (
          <div key={key} className={`bmc-block ${cls}`}>
            <div className="bmc-block-head">
              <span className="bmc-block-sub">{sub}</span>
              <span className="bmc-block-title">{label}</span>
              <button className="bmc-add-btn" onClick={() => addItem(key)}>+</button>
            </div>
            <div className="bmc-block-body">
              {bm.bmc[key].map((item, idx) => (
                <div key={`${key}-${idx}-${item.slice(0,10)}`} className="bmc-item-row">
                  <span className="bmc-bullet">›</span>
                  <input
                    className="bmc-item-inp"
                    defaultValue={item}
                    onBlur={e => saveItem(key, idx, e.target.value)}
                    spellCheck={false}
                  />
                  <button className="bmc-del-btn" onClick={() => deleteItem(key, idx)}>×</button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="bmc-section-label" style={{ marginTop: 32 }}>
        Disciplined Entrepreneurship — 24 Steps
        <span className="bmc-de-progress">{doneCount} / 24 เสร็จแล้ว</span>
      </div>
      <div className="bmc-de24-grid">
        {DE24_STEPS.map((phase, pi) => {
          const base = pi * 6;
          return (
            <div key={pi} className="bmc-phase">
              <div className="bmc-phase-label">{`Phase ${pi + 1}: ${phase.phase}`}</div>
              {phase.steps.map((title, si) => {
                const gi = base + si;
                const step = bm.de24[gi];
                const open = expandedStep === gi;
                return (
                  <div key={gi} className={`bmc-step ${step.done ? 'bmc-step-done' : ''}`}>
                    <div className="bmc-step-row">
                      <div
                        className={`bmc-step-check ${step.done ? 'checked' : ''}`}
                        onClick={() => toggleDE(gi)}
                      >
                        {step.done && (
                          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                            <path d="M2 5l2.5 2.5L8 3" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </div>
                      <span className="bmc-step-num">{gi + 1}</span>
                      <span className="bmc-step-title">{title}</span>
                      {step.notes && <span className="bmc-notes-dot" />}
                      <button
                        className="bmc-step-toggle"
                        onClick={() => setExpandedStep(open ? null : gi)}
                      >
                        {open ? '▲' : '▼'}
                      </button>
                    </div>
                    {open && (
                      <textarea
                        className="bmc-notes-inp"
                        rows={3}
                        defaultValue={step.notes}
                        placeholder="บันทึกความคืบหน้า..."
                        onBlur={e => saveNotes(gi, e.target.value)}
                        spellCheck={false}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
