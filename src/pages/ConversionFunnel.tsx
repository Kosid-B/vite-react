import { useState, useCallback } from 'react';
import type { AppData } from '../types';

const BAR_COLORS = [
  '#1a4f8a',
  '#1a5f9a',
  '#1a70a8',
  '#187898',
  '#168880',
  '#1a7d64',
  '#2d6a4f',
  '#356040',
];

interface Props {
  data: AppData;
  onUpdate: (data: AppData) => void;
}

export default function ConversionFunnel({ data, onUpdate }: Props) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  const funnel = data.funnel;
  const maxVol = Math.max(...funnel.map(s => s.volume), 1);
  const overall = funnel.length > 1 && funnel[0].volume > 0
    ? ((funnel[funnel.length - 1].volume / funnel[0].volume) * 100).toFixed(1)
    : '0';

  let maxDropIdx = 0;
  let maxDrop = 0;
  for (let i = 0; i < funnel.length - 1; i++) {
    const drop = funnel[i].volume > 0
      ? (1 - funnel[i + 1].volume / funnel[i].volume) * 100
      : 0;
    if (drop > maxDrop) { maxDrop = drop; maxDropIdx = i; }
  }

  const saveVolume = useCallback((idx: number, val: string) => {
    const v = Math.max(0, parseInt(val, 10) || 0);
    onUpdate({ ...data, funnel: data.funnel.map((s, i) => i === idx ? { ...s, volume: v } : s) });
  }, [data, onUpdate]);

  const saveNote = useCallback((idx: number, val: string) => {
    onUpdate({ ...data, funnel: data.funnel.map((s, i) => i === idx ? { ...s, note: val } : s) });
  }, [data, onUpdate]);

  return (
    <div>
      <div className="page-header">
        <div className="page-title">Conversion Funnel</div>
        <div className="page-meta">
          <span className="meta-chip">คลิกที่แต่ละขั้นเพื่อแก้ไขข้อมูล</span>
        </div>
      </div>

      <div className="funnel-summary">
        <div className="funnel-sum-card">
          <div className="funnel-sum-val">{funnel[0]?.volume.toLocaleString()}</div>
          <div className="funnel-sum-lbl">Top of Funnel</div>
        </div>
        <div className="funnel-sum-sep">→</div>
        <div className="funnel-sum-card">
          <div className="funnel-sum-val">{funnel[funnel.length - 1]?.volume.toLocaleString()}</div>
          <div className="funnel-sum-lbl">Bottom of Funnel</div>
        </div>
        <div className="funnel-sum-sep">=</div>
        <div className="funnel-sum-card">
          <div className="funnel-sum-val funnel-sum-green">{overall}%</div>
          <div className="funnel-sum-lbl">Overall Conversion</div>
        </div>
        <div className="funnel-sum-sep">⚠</div>
        <div className="funnel-sum-card funnel-sum-warn">
          <div className="funnel-sum-val funnel-sum-red">{funnel[maxDropIdx]?.label?.split(' ')[0]}</div>
          <div className="funnel-sum-lbl">Biggest Drop-off</div>
        </div>
      </div>

      <div className="funnel-chart">
        {funnel.map((stage, i) => {
          const barPct = Math.max(14, (stage.volume / maxVol) * 100);
          const convRate = i < funnel.length - 1 && funnel[i].volume > 0
            ? ((funnel[i + 1].volume / funnel[i].volume) * 100).toFixed(0)
            : null;
          const isDropoff = i === maxDropIdx && i < funnel.length - 1;
          const isOpen = expandedIdx === i;
          const color = BAR_COLORS[i % BAR_COLORS.length];

          return (
            <div key={stage.id} className="funnel-row">
              <button
                className={`funnel-bar ${isOpen ? 'funnel-bar-open' : ''}`}
                style={{ width: `${barPct}%`, background: color }}
                onClick={() => setExpandedIdx(isOpen ? null : i)}
              >
                <span className="funnel-bar-label">{stage.label}</span>
                <span className="funnel-bar-vol">{stage.volume.toLocaleString()}</span>
                <svg className="funnel-bar-chevron" width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
                  <path d={isOpen ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6'} />
                </svg>
              </button>

              {isOpen && (
                <div className="funnel-edit">
                  <div className="funnel-edit-row">
                    <label className="funnel-edit-lbl">จำนวน (Volume)</label>
                    <input
                      className="funnel-edit-input"
                      type="number"
                      min="0"
                      defaultValue={stage.volume}
                      key={`vol-${i}-${stage.volume}`}
                      onBlur={e => saveVolume(i, e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                    />
                  </div>
                  <div className="funnel-edit-row">
                    <label className="funnel-edit-lbl">หมายเหตุ / แนวทางปรับปรุง</label>
                    <textarea
                      className="funnel-edit-ta"
                      defaultValue={stage.note}
                      key={`note-${i}`}
                      placeholder="บันทึกสิ่งที่ต้องปรับปรุงในขั้นนี้..."
                      rows={2}
                      onBlur={e => saveNote(i, e.target.value)}
                    />
                  </div>
                </div>
              )}

              {convRate !== null && (
                <div className={`funnel-connector ${isDropoff ? 'funnel-connector-warn' : ''}`}>
                  <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor">
                    <polygon points="4,8 0,0 8,0" />
                  </svg>
                  <span>{convRate}% ผ่านไปขั้นถัดไป</span>
                  {isDropoff && <span className="funnel-drop-tag">Drop-off สูงสุด</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {funnel.some(s => s.note) && (
        <div className="funnel-notes">
          <div className="section-hd">บันทึกและแนวทางปรับปรุง</div>
          <div className="funnel-notes-grid">
            {funnel.filter(s => s.note).map(stage => (
              <div key={stage.id} className="funnel-note-card">
                <div className="funnel-note-stage">{stage.label}</div>
                <div className="funnel-note-text">{stage.note}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
