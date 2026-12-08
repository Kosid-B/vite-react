import { useState, useCallback } from 'react';
import type { AppData, FunnelStage } from '../types';

const BAR_COLORS = [
  '#1a4f8a', '#1a5f9a', '#1a70a8', '#187898',
  '#168880', '#1a7d64', '#2d6a4f', '#356040',
];

function dropColor(pct: number) {
  if (pct > 65) return '#c44b2b';
  if (pct > 35) return '#a05c1a';
  return '#2d6a4f';
}

function DropoffChart({ funnel }: { funnel: FunnelStage[] }) {
  const n = funnel.length;
  const maxVol = Math.max(...funnel.map(s => s.volume), 1);
  const BAR_W = 44;
  const GAP = 20;
  const CHART_H = 150;
  const TOP_PAD = 24;
  const BTM_PAD = 52;
  const L_PAD = 4;
  const totalW = L_PAD * 2 + n * BAR_W + (n - 1) * GAP;
  const totalH = TOP_PAD + CHART_H + BTM_PAD;

  return (
    <svg
      viewBox={`0 0 ${totalW} ${totalH}`}
      width="100%"
      style={{ display: 'block', overflow: 'visible' }}
      aria-label="Drop-off chart"
    >
      {funnel.map((stage, i) => {
        const barH = Math.max(6, (stage.volume / maxVol) * CHART_H);
        const x = L_PAD + i * (BAR_W + GAP);
        const y = TOP_PAD + CHART_H - barH;
        const color = BAR_COLORS[i % BAR_COLORS.length];

        const dropPct = i > 0 && funnel[i - 1].volume > 0
          ? Math.round((1 - stage.volume / funnel[i - 1].volume) * 100)
          : null;

        const volLabel = stage.volume >= 1000
          ? `${(stage.volume / 1000).toFixed(stage.volume % 1000 === 0 ? 0 : 1)}k`
          : String(stage.volume);

        const shortLabel = stage.label.split(' ')[0];

        return (
          <g key={stage.id}>
            {/* Bar */}
            <rect x={x} y={y} width={BAR_W} height={barH} fill={color} rx={4} opacity={0.9} />

            {/* Volume label above bar */}
            <text
              x={x + BAR_W / 2} y={y - 6}
              textAnchor="middle" fontSize={10} fontWeight={700}
              fill="#1c1814" fontFamily="inherit"
            >
              {volLabel}
            </text>

            {/* Drop-off % label below x-axis */}
            {dropPct !== null && (
              <>
                <text
                  x={x + BAR_W / 2} y={TOP_PAD + CHART_H + 16}
                  textAnchor="middle" fontSize={11} fontWeight={700}
                  fill={dropColor(dropPct)} fontFamily="inherit"
                >
                  ↓{dropPct}%
                </text>
              </>
            )}

            {/* Stage label */}
            <text
              x={x + BAR_W / 2} y={TOP_PAD + CHART_H + 36}
              textAnchor="middle" fontSize={9.5}
              fill="#8a8278" fontFamily="inherit"
            >
              {shortLabel}
            </text>

            {/* Connector line between bars */}
            {i < n - 1 && (
              <line
                x1={x + BAR_W} y1={TOP_PAD + CHART_H}
                x2={x + BAR_W + GAP} y2={TOP_PAD + CHART_H}
                stroke="#e2d9c8" strokeWidth={1} strokeDasharray="3,2"
              />
            )}
          </g>
        );
      })}

      {/* Baseline */}
      <line
        x1={L_PAD} y1={TOP_PAD + CHART_H}
        x2={totalW - L_PAD} y2={TOP_PAD + CHART_H}
        stroke="#d6cfc2" strokeWidth={1}
      />
    </svg>
  );
}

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
  let maxDropPct = 0;
  for (let i = 0; i < funnel.length - 1; i++) {
    const pct = funnel[i].volume > 0
      ? (1 - funnel[i + 1].volume / funnel[i].volume) * 100
      : 0;
    if (pct > maxDropPct) { maxDropPct = pct; maxDropIdx = i; }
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

      {/* Summary strip */}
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
        <div className="funnel-sum-card">
          <div className="funnel-sum-val funnel-sum-red">
            {funnel[maxDropIdx]?.label?.split(' ')[0]}
          </div>
          <div className="funnel-sum-lbl">Biggest Drop-off ({Math.round(maxDropPct)}%)</div>
        </div>
      </div>

      {/* Drop-off bar chart */}
      <div className="funnel-dropchart-wrap">
        <div className="funnel-dropchart-title">
          Drop-off ในแต่ละขั้นตอน
          <span className="funnel-dropchart-legend">
            <span style={{ color: '#2d6a4f' }}>● &lt;35%</span>
            <span style={{ color: '#a05c1a' }}>● 35–65%</span>
            <span style={{ color: '#c44b2b' }}>● &gt;65%</span>
          </span>
        </div>
        <DropoffChart funnel={funnel} />
      </div>

      {/* Funnel visual */}
      <div className="funnel-chart">
        {funnel.map((stage, i) => {
          const barPct = Math.max(14, (stage.volume / maxVol) * 100);
          const convRate = i < funnel.length - 1 && funnel[i].volume > 0
            ? ((funnel[i + 1].volume / funnel[i].volume) * 100).toFixed(0)
            : null;
          const dropPct = i < funnel.length - 1 && funnel[i].volume > 0
            ? Math.round((1 - funnel[i + 1].volume / funnel[i].volume) * 100)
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
                  <span>{convRate}% ผ่าน</span>
                  {dropPct !== null && (
                    <span style={{ color: dropColor(dropPct) }}>({dropPct}% drop)</span>
                  )}
                  {isDropoff && <span className="funnel-drop-tag">สูงสุด</span>}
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
