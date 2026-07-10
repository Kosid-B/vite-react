import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppData, ISMSData, ISMSRisk, ISOStatus, Nonconformity, SoAControl, SoAStatus } from '../types';
import {
  ANNEX_A_CONTROLS,
  CATEGORY_LABEL,
  CLAUSE_GROUPS,
  CONTROL_BY_ID,
  ISMS_CLAUSES,
  PROFILE_QUESTIONS,
  deriveExclusions,
} from '../lib/iso27001-catalog';

interface Props {
  data: AppData;
  onUpdate: (data: AppData) => void;
}

const SOA_COLOR: Record<SoAStatus, string> = {
  implemented: '#10b981',
  partial: '#f59e0b',
  gap: '#ef4444',
  excluded: '#64748b',
};
const SOA_BG: Record<SoAStatus, string> = {
  implemented: 'rgba(16,185,129,.12)',
  partial: 'rgba(245,158,11,.12)',
  gap: 'rgba(239,68,68,.10)',
  excluded: 'rgba(100,116,139,.10)',
};
const SOA_LABEL: Record<SoAStatus, string> = {
  implemented: 'นำไปใช้แล้ว',
  partial: 'บางส่วน',
  gap: 'ยังไม่ทำ',
  excluded: 'ไม่นำไปใช้',
};
const SOA_ORDER: SoAStatus[] = ['implemented', 'partial', 'gap', 'excluded'];

const CLAUSE_STATUS_COLOR: Record<ISOStatus, string> = {
  green: '#10b981', amber: '#f59e0b', red: '#ef4444', na: '#64748b',
};
const CLAUSE_STATUS_LABEL: Record<ISOStatus, string> = {
  green: 'สอดคล้อง ✓', amber: 'กำลังดำเนินการ', red: 'ยังไม่สอดคล้อง', na: 'ไม่เกี่ยวข้อง',
};

const RISK_LEVEL = (l: number, i: number) => l * i;
const riskColor = (score: number) => (score >= 6 ? '#ef4444' : score >= 3 ? '#f59e0b' : '#10b981');

function uid(prefix: string) {
  return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}

export default function ISMS({ data, onUpdate }: Props) {
  const isms = data.isms!;
  const [tab, setTab] = useState<'overview' | 'profile' | 'soa' | 'risks' | 'nc'>('overview');
  const [catFilter, setCatFilter] = useState<0 | 5 | 6 | 7 | 8>(0);
  const [editControl, setEditControl] = useState<string | null>(null);
  const [ctrlDraft, setCtrlDraft] = useState<Partial<SoAControl>>({});
  const [riskDraft, setRiskDraft] = useState<Partial<ISMSRisk>>({});
  const [addingRisk, setAddingRisk] = useState(false);
  const [ncDraft, setNcDraft] = useState<Partial<Nonconformity>>({});
  const [addingNC, setAddingNC] = useState(false);

  function patch(next: Partial<ISMSData>) {
    onUpdate({ ...data, isms: { ...isms, ...next } });
  }

  /**
   * hydrate ครั้งแรก — DEFAULT_DATA เก็บ clauses/soa เป็น [] เพื่อไม่ให้ catalog 93 ข้อ
   * ติดไปกับ main bundle และไม่ให้ AppData ของผู้ใช้ที่ไม่ได้ใช้โมดูลนี้บวมโดยเปล่าประโยชน์
   */
  const hydrated = useRef(false);
  useEffect(() => {
    if (hydrated.current) return;
    if (isms.soa.length > 0 && isms.clauses.length > 0) return;
    hydrated.current = true;
    patch({
      clauses: isms.clauses.length ? isms.clauses : ISMS_CLAUSES.map(c => ({
        id: c.id, title: c.title, status: 'amber' as ISOStatus, evidence: '', notes: '',
      })),
      soa: isms.soa.length ? isms.soa : ANNEX_A_CONTROLS.map(c => ({
        id: c.id,
        applicable: true,
        status: 'gap' as SoAStatus,
        justification: '',
        evidence: '',
        riskIds: [],
        owner: '',
        aiGenerated: false,
        approvedBy: '',
        approvedAt: '',
        evidenceRefs: [],
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- สถิติ SoA ---------- */
  const stats = useMemo(() => {
    const counts: Record<SoAStatus, number> = { implemented: 0, partial: 0, gap: 0, excluded: 0 };
    for (const c of isms.soa) counts[c.status]++;
    const applicable = isms.soa.filter(c => c.applicable).length;
    const decided = isms.soa.filter(c => c.status !== 'gap').length;
    // ต้องมีคนยืนยันทุกตัวที่ AI/ระบบร่างให้ ก่อนถือว่าพร้อมยื่น
    const unapprovedAi = isms.soa.filter(c => c.aiGenerated && !c.approvedBy).length;
    const readiness = applicable > 0
      ? Math.round((isms.soa.filter(c => c.applicable && c.status === 'implemented').length / applicable) * 100)
      : 0;
    return { counts, applicable, decided, unapprovedAi, readiness };
  }, [isms.soa]);

  const openNC = isms.nonconformities.filter(n => n.status === 'open').length;
  const openRisks = isms.risks.filter(r => r.status !== 'closed').length;
  const readyToSubmit = stats.counts.gap === 0 && stats.unapprovedAi === 0 && openNC === 0;

  /* ---------- Wizard: derive 93 controls จาก 10 คำตอบ ---------- */
  function applyProfile() {
    const excluded = deriveExclusions(isms.profile);
    const soa = isms.soa.map(c => {
      const reason = excluded.get(c.id);
      if (reason) {
        // ถูกตัดออกโดยระบบ — ต้องให้คนยืนยันก่อนนับว่าสมบูรณ์
        return { ...c, applicable: false, status: 'excluded' as SoAStatus, justification: reason, aiGenerated: true, approvedBy: '', approvedAt: '' };
      }
      // เคยถูกตัดโดยระบบ แต่ตอนนี้ profile เปลี่ยน → คืนสถานะ
      if (!c.applicable && c.aiGenerated) {
        return { ...c, applicable: true, status: 'gap' as SoAStatus, justification: '', aiGenerated: false };
      }
      return c;
    });
    patch({ soa, profileCompleted: true });
    setTab('soa');
  }

  function saveControl() {
    if (!editControl) return;
    patch({
      soa: isms.soa.map(c => (c.id === editControl ? { ...c, ...ctrlDraft } : c)),
    });
    setEditControl(null);
    setCtrlDraft({});
  }

  function approveControl(id: string) {
    patch({
      soa: isms.soa.map(c =>
        c.id === id ? { ...c, approvedBy: 'เจ้าของระบบ', approvedAt: new Date().toISOString().slice(0, 10) } : c
      ),
    });
  }

  function saveRisk() {
    const r: ISMSRisk = {
      id: riskDraft.id?.trim() || uid('R'),
      description: riskDraft.description ?? '',
      cia: riskDraft.cia ?? 'C',
      likelihood: riskDraft.likelihood ?? 2,
      impact: riskDraft.impact ?? 2,
      treatment: riskDraft.treatment ?? 'modify',
      controlIds: riskDraft.controlIds ?? [],
      owner: riskDraft.owner ?? '',
      status: 'open',
      note: riskDraft.note ?? '',
    };
    patch({ risks: [...isms.risks, r] });
    setRiskDraft({});
    setAddingRisk(false);
  }

  function saveNC() {
    const nc: Nonconformity = {
      id: uid('nc'),
      date: new Date().toISOString().slice(0, 10),
      clause: ncDraft.clause ?? '',
      description: ncDraft.description ?? '',
      severity: ncDraft.severity ?? 'minor',
      rootCause: ncDraft.rootCause ?? '',
      status: 'open',
    };
    patch({ nonconformities: [...isms.nonconformities, nc] });
    setNcDraft({});
    setAddingNC(false);
  }

  const visibleSoa = isms.soa
    .filter(c => (catFilter === 0 ? true : CONTROL_BY_ID.get(c.id)?.category === catFilter))
    .sort((a, b) => SOA_ORDER.indexOf(a.status) - SOA_ORDER.indexOf(b.status) || a.id.localeCompare(b.id, undefined, { numeric: true }));

  const tabs: { key: typeof tab; label: string }[] = [
    { key: 'overview', label: 'ภาพรวม' },
    { key: 'profile', label: isms.profileCompleted ? 'โปรไฟล์ธุรกิจ' : 'เริ่มที่นี่ →' },
    { key: 'soa', label: `SoA (${stats.decided}/93)` },
    { key: 'risks', label: `ความเสี่ยง (${openRisks})` },
    { key: 'nc', label: `NC & CAPA (${openNC})` },
  ];

  return (
    <div>
      <div className="page-header">
        <div className="page-title">AI ISMS · ISO/IEC 27001:2022</div>
        <div className="page-meta">
          {isms.certBody && <span className="meta-chip">{isms.certBody}</span>}
          <span
            className="meta-chip iso-readiness-chip"
            style={{
              background: readyToSubmit ? 'rgba(16,185,129,.15)' : 'rgba(245,158,11,.15)',
              color: readyToSubmit ? '#10b981' : '#fbbf24',
            }}
          >
            {readyToSubmit ? '✓ พร้อมยื่นตรวจรับรอง' : `Readiness ${stats.readiness}%`}
          </span>
        </div>
      </div>

      <div className="iso-tabs">
        {tabs.map(t => (
          <button key={t.key} className={`iso-tab${tab === t.key ? ' active' : ''}`} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ===== ภาพรวม ===== */}
      {tab === 'overview' && (
        <div>
          <div className="iso-cards">
            <div className="iso-kpi-card">
              <div className="iso-kpi-label">Readiness</div>
              <div className="iso-kpi-val" style={{ color: SOA_COLOR[stats.readiness >= 70 ? 'implemented' : stats.readiness >= 40 ? 'partial' : 'gap'] }}>
                {stats.readiness}%
              </div>
              <div className="iso-progress-wrap">
                <div className="iso-progress-bar" style={{ width: `${stats.readiness}%`, background: '#06b6d4' }} />
              </div>
            </div>
            {SOA_ORDER.map(s => (
              <div key={s} className="iso-kpi-card">
                <div className="iso-kpi-label">{SOA_LABEL[s]}</div>
                <div className="iso-kpi-val" style={{ color: SOA_COLOR[s] }}>{stats.counts[s]}</div>
                <div className="iso-kpi-sub">controls</div>
              </div>
            ))}
          </div>

          {!isms.profileCompleted && (
            <div className="iso-panel" style={{ marginTop: 14, borderLeft: '3px solid #06b6d4' }}>
              <div className="iso-panel-hd">เริ่มต้น: ตอบ 10 คำถาม → ได้ SoA ทั้ง 93 ข้อ</div>
              <div className="iso-empty" style={{ textAlign: 'left' }}>
                ระบบจะตัดสินว่ามาตรการใด <strong>ไม่เกี่ยวข้อง</strong> กับธุรกิจของคุณ พร้อมร่างเหตุผลให้ตามที่ข้อ 6.1.3 d
                กำหนด — คุณแก้เฉพาะข้อที่ไม่เห็นด้วย
              </div>
              <button className="iso-add-btn" onClick={() => setTab('profile')}>เริ่มตอบคำถาม</button>
            </div>
          )}

          {stats.unapprovedAi > 0 && (
            <div className="iso-panel" style={{ marginTop: 14, borderLeft: '3px solid #f59e0b' }}>
              <div className="iso-panel-hd">⚠ รอการยืนยันโดยมนุษย์ — {stats.unapprovedAi} รายการ</div>
              <div className="iso-empty" style={{ textAlign: 'left' }}>
                มาตรการที่ระบบตัดสินให้ยัง <strong>ไม่ถือเป็นหลักฐานสมบูรณ์</strong> จนกว่าผู้รับผิดชอบจะยืนยัน
                ผู้ตรวจจาก Certification Body จะถามเหตุผลรายข้อ — ถ้าตอบไม่ได้จะกลายเป็น NC
              </div>
              <button className="iso-add-btn" onClick={() => { setCatFilter(0); setTab('soa'); }}>ไปยืนยัน</button>
            </div>
          )}

          <div className="iso-panel" style={{ marginTop: 14 }}>
            <div className="iso-panel-hd">ข้อมูลพื้นฐาน ISMS</div>
            <div className="iso-form-grid">
              <div className="iso-field">
                <label>หน่วยงานรับรอง (CB)</label>
                <input value={isms.certBody} onChange={e => patch({ certBody: e.target.value })} placeholder="เช่น BSI, SGS, TÜV" />
              </div>
              <div className="iso-field">
                <label>วันหมดอายุใบรับรอง</label>
                <input type="date" value={isms.certExpiry} onChange={e => patch({ certExpiry: e.target.value })} />
              </div>
              <div className="iso-field">
                <label>Internal Audit ครั้งถัดไป (ข้อ 9.2)</label>
                <input type="date" value={isms.nextAuditDate} onChange={e => patch({ nextAuditDate: e.target.value })} />
              </div>
              <div className="iso-field iso-field-full">
                <label>ขอบเขต ISMS (ข้อ 4.3)</label>
                <textarea value={isms.scope} onChange={e => patch({ scope: e.target.value })} rows={2} placeholder="ระบุขอบเขตของระบบ ISMS — ระบบ บุคลากร สถานที่ และสิ่งที่อยู่นอกขอบเขต" />
              </div>
              <div className="iso-field iso-field-full">
                <label>นโยบายความมั่นคงปลอดภัยสารสนเทศ (ข้อ 5.2)</label>
                <textarea value={isms.ismsPolicy} onChange={e => patch({ ismsPolicy: e.target.value })} rows={3} placeholder="ระบุนโยบายความมั่นคง..." />
              </div>
            </div>
          </div>

          <div className="iso-panel" style={{ marginTop: 14 }}>
            <div className="iso-panel-hd">ข้อกำหนดข้อ 4–10 (ส่วนที่ตรวจรับรอง)</div>
            <div className="iso-heatmap">
              {CLAUSE_GROUPS.map(grp => {
                const cs = isms.clauses.filter(c => grp.ids.includes(c.id));
                const g = cs.filter(c => c.status === 'green').length;
                const app = cs.filter(c => c.status !== 'na').length;
                const pct = app > 0 ? Math.round((g / app) * 100) : 100;
                return (
                  <div key={grp.section} className="iso-hm-row">
                    <div className="iso-hm-section">ข้อ {grp.section}</div>
                    <div className="iso-hm-title">{grp.title}</div>
                    <div className="iso-hm-dots">
                      {cs.map(c => (
                        <span key={c.id} className="iso-hm-dot" style={{ background: CLAUSE_STATUS_COLOR[c.status] }} title={`${c.id} — ${CLAUSE_STATUS_LABEL[c.status]}`} />
                      ))}
                    </div>
                    <div className="iso-hm-pct" style={{ color: pct >= 70 ? '#10b981' : pct >= 40 ? '#f59e0b' : '#ef4444' }}>{pct}%</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===== โปรไฟล์ธุรกิจ (Wizard) ===== */}
      {tab === 'profile' && (
        <div className="iso-panel">
          <div className="iso-panel-hd">โปรไฟล์ธุรกิจ — 10 คำถามที่กำหนดขอบเขต SoA</div>
          <div className="iso-empty" style={{ textAlign: 'left', marginBottom: 8 }}>
            คำตอบเหล่านี้เป็น <strong>หลักฐานประกอบ SoA</strong> — ผู้ตรวจสามารถถามได้ว่า "ทำไมจึงตัดมาตรการ 8.23 ออก"
          </div>

          {PROFILE_QUESTIONS.map(q => {
            const val = isms.profile[q.key];
            return (
              <div key={q.key} className="iso-clause-row">
                <div className="iso-clause-body">
                  <div className="iso-clause-title">{q.question}</div>
                  {q.excludesWhenFalse.length > 0 && (
                    <div className="iso-clause-notes">
                      ถ้าตอบ "ไม่" → ตัดมาตรการ {q.excludesWhenFalse.join(', ')} ออกจาก SoA
                    </div>
                  )}
                </div>
                <div className="iso-clause-status" style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="iso-edit-btn"
                    style={val ? { background: 'rgba(6,182,212,.15)', color: '#06b6d4' } : undefined}
                    onClick={() => patch({ profile: { ...isms.profile, [q.key]: true } })}
                  >ใช่</button>
                  <button
                    className="iso-edit-btn"
                    style={!val ? { background: 'rgba(6,182,212,.15)', color: '#06b6d4' } : undefined}
                    onClick={() => patch({ profile: { ...isms.profile, [q.key]: false } })}
                  >ไม่</button>
                </div>
              </div>
            );
          })}

          <div className="iso-modal-actions" style={{ marginTop: 12 }}>
            <button className="iso-btn-save" onClick={applyProfile}>สร้าง SoA จากคำตอบ (93 controls)</button>
          </div>
        </div>
      )}

      {/* ===== SoA ===== */}
      {tab === 'soa' && (
        <div>
          <div className="iso-panel" style={{ marginBottom: 12 }}>
            <div className="iso-panel-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              Statement of Applicability (ข้อ 6.1.3 d)
              <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 400 }}>
                ตัดสินแล้ว {stats.decided}/93 · รอยืนยัน {stats.unapprovedAi}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '8px 0' }}>
              {([0, 5, 6, 7, 8] as const).map(c => (
                <button
                  key={c}
                  className="iso-edit-btn"
                  style={catFilter === c ? { background: 'rgba(6,182,212,.15)', color: '#06b6d4' } : undefined}
                  onClick={() => setCatFilter(c)}
                >
                  {c === 0 ? `ทั้งหมด (93)` : `${CATEGORY_LABEL[c].split(' ')[0]} (${ANNEX_A_CONTROLS.filter(x => x.category === c).length})`}
                </button>
              ))}
            </div>
          </div>

          {visibleSoa.map(c => {
            const meta = CONTROL_BY_ID.get(c.id)!;
            const needsApproval = c.aiGenerated && !c.approvedBy;
            const isGap = c.status === 'gap';
            return (
              <div
                key={c.id}
                className="iso-clause-row"
                style={isGap ? { borderLeft: '3px solid #ef4444', background: SOA_BG.gap } : undefined}
              >
                <div className="iso-clause-id" style={{ fontVariantNumeric: 'tabular-nums' }}>{c.id}</div>
                <div className="iso-clause-body">
                  <div className="iso-clause-title" style={c.status === 'excluded' ? { opacity: 0.6 } : undefined}>
                    {meta.titleTh}
                    {meta.isNew && <span style={{ marginLeft: 6, fontSize: 10, color: '#06b6d4' }}>ใหม่ 2022</span>}
                  </div>
                  <div className="iso-clause-evidence" style={{ opacity: 0.65 }}>{meta.title}</div>
                  {c.justification && <div className="iso-clause-notes">{c.justification}</div>}
                  {c.evidence && <div className="iso-clause-evidence">หลักฐาน: {c.evidence}</div>}
                  {needsApproval && (
                    <div className="iso-clause-notes" style={{ color: '#f59e0b' }}>
                      ⚠ ระบบตัดสินให้ — ต้องยืนยันก่อนใช้เป็นหลักฐาน
                    </div>
                  )}
                  {c.approvedBy && (
                    <div className="iso-clause-notes" style={{ color: '#10b981' }}>
                      ✓ ยืนยันโดย {c.approvedBy} เมื่อ {c.approvedAt}
                    </div>
                  )}
                </div>
                <div className="iso-clause-status">
                  <span className="iso-status-badge" style={{ background: SOA_BG[c.status], color: SOA_COLOR[c.status] }}>
                    {SOA_LABEL[c.status]}
                  </span>
                </div>
                {needsApproval && (
                  <button className="iso-edit-btn" style={{ color: '#10b981' }} onClick={() => approveControl(c.id)}>ยืนยัน</button>
                )}
                <button
                  className="iso-edit-btn"
                  onClick={() => {
                    setEditControl(c.id);
                    setCtrlDraft({ status: c.status, applicable: c.applicable, justification: c.justification, evidence: c.evidence, owner: c.owner });
                  }}
                >แก้ไข</button>
              </div>
            );
          })}

          {editControl && (
            <div className="iso-modal-bg" onClick={() => setEditControl(null)}>
              <div className="iso-modal" onClick={e => e.stopPropagation()}>
                <div className="iso-modal-hd">
                  {editControl} — {CONTROL_BY_ID.get(editControl)?.titleTh}
                </div>
                <div className="iso-field">
                  <label>สถานะ</label>
                  <select
                    value={ctrlDraft.status ?? 'gap'}
                    onChange={e => {
                      const status = e.target.value as SoAStatus;
                      setCtrlDraft(p => ({ ...p, status, applicable: status !== 'excluded' }));
                    }}
                  >
                    <option value="implemented">นำไปใช้แล้ว</option>
                    <option value="partial">นำไปใช้บางส่วน</option>
                    <option value="gap">ยังไม่ดำเนินการ</option>
                    <option value="excluded">ไม่นำไปใช้</option>
                  </select>
                </div>
                <div className="iso-field">
                  <label>
                    เหตุผล ({ctrlDraft.status === 'excluded' ? 'ทำไมจึงไม่นำไปใช้' : 'ทำไมจึงนำไปใช้'}) — บังคับโดยข้อ 6.1.3 d
                  </label>
                  <textarea
                    value={ctrlDraft.justification ?? ''}
                    onChange={e => setCtrlDraft(p => ({ ...p, justification: e.target.value }))}
                    rows={3}
                    placeholder="ระบุเหตุผลที่ผู้ตรวจสามารถตรวจสอบได้"
                  />
                </div>
                <div className="iso-field">
                  <label>หลักฐาน / เอกสารอ้างอิง</label>
                  <input value={ctrlDraft.evidence ?? ''} onChange={e => setCtrlDraft(p => ({ ...p, evidence: e.target.value }))} placeholder="เช่น นโยบาย IS-01, ผล query สิทธิ์" />
                </div>
                <div className="iso-field">
                  <label>ผู้รับผิดชอบ</label>
                  <input value={ctrlDraft.owner ?? ''} onChange={e => setCtrlDraft(p => ({ ...p, owner: e.target.value }))} placeholder="เช่น IT Security" />
                </div>
                <div className="iso-modal-actions">
                  <button className="iso-btn-save" onClick={saveControl}>บันทึก</button>
                  <button className="iso-btn-cancel" onClick={() => setEditControl(null)}>ยกเลิก</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== ความเสี่ยง ===== */}
      {tab === 'risks' && (
        <div className="iso-panel">
          <div className="iso-panel-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            ทะเบียนความเสี่ยง (ข้อ 6.1.2 · ISO 27005)
            <button className="iso-add-btn" onClick={() => setAddingRisk(true)}>+ เพิ่มความเสี่ยง</button>
          </div>

          {addingRisk && (
            <div className="iso-add-form">
              <div className="iso-form-grid">
                <div className="iso-field">
                  <label>รหัส (เว้นว่างได้)</label>
                  <input value={riskDraft.id ?? ''} onChange={e => setRiskDraft(p => ({ ...p, id: e.target.value }))} placeholder="R1" />
                </div>
                <div className="iso-field">
                  <label>กระทบต่อ (C/I/A)</label>
                  <input value={riskDraft.cia ?? ''} onChange={e => setRiskDraft(p => ({ ...p, cia: e.target.value }))} placeholder="C, I/A" />
                </div>
                <div className="iso-field">
                  <label>โอกาสเกิด (1–3)</label>
                  <select value={riskDraft.likelihood ?? 2} onChange={e => setRiskDraft(p => ({ ...p, likelihood: Number(e.target.value) as 1 | 2 | 3 }))}>
                    <option value={1}>1 — ต่ำ</option><option value={2}>2 — กลาง</option><option value={3}>3 — สูง</option>
                  </select>
                </div>
                <div className="iso-field">
                  <label>ผลกระทบ (1–3)</label>
                  <select value={riskDraft.impact ?? 2} onChange={e => setRiskDraft(p => ({ ...p, impact: Number(e.target.value) as 1 | 2 | 3 }))}>
                    <option value={1}>1 — ต่ำ</option><option value={2}>2 — กลาง</option><option value={3}>3 — สูง</option>
                  </select>
                </div>
                <div className="iso-field">
                  <label>การจัดการ</label>
                  <select value={riskDraft.treatment ?? 'modify'} onChange={e => setRiskDraft(p => ({ ...p, treatment: e.target.value as ISMSRisk['treatment'] }))}>
                    <option value="modify">Modify — ใช้มาตรการ</option>
                    <option value="retain">Retain — ยอมรับ</option>
                    <option value="avoid">Avoid — หลีกเลี่ยง</option>
                    <option value="share">Share — ถ่ายโอน</option>
                  </select>
                </div>
                <div className="iso-field">
                  <label>ผู้รับผิดชอบ</label>
                  <input value={riskDraft.owner ?? ''} onChange={e => setRiskDraft(p => ({ ...p, owner: e.target.value }))} placeholder="IT Security" />
                </div>
                <div className="iso-field iso-field-full">
                  <label>คำอธิบายความเสี่ยง (asset / threat / vulnerability)</label>
                  <textarea value={riskDraft.description ?? ''} onChange={e => setRiskDraft(p => ({ ...p, description: e.target.value }))} rows={2} placeholder="เช่น คีย์ API เก็บใน repo → รั่วไหล → ผู้โจมตีเรียก API ด้วยค่าใช้จ่ายของธุรกิจ" />
                </div>
                <div className="iso-field iso-field-full">
                  <label>มาตรการที่ใช้ (คั่นด้วย ,)</label>
                  <input
                    value={(riskDraft.controlIds ?? []).join(', ')}
                    onChange={e => setRiskDraft(p => ({ ...p, controlIds: e.target.value.split(',').map(s => s.trim()).filter(Boolean) }))}
                    placeholder="8.24, 8.28"
                  />
                </div>
              </div>
              <div className="iso-modal-actions">
                <button className="iso-btn-save" onClick={saveRisk}>บันทึก</button>
                <button className="iso-btn-cancel" onClick={() => { setAddingRisk(false); setRiskDraft({}); }}>ยกเลิก</button>
              </div>
            </div>
          )}

          {isms.risks.length === 0 && !addingRisk && (
            <div className="iso-empty">ยังไม่มีความเสี่ยง — มาตรการใน SoA ต้องมาจากผลประเมินความเสี่ยง ไม่ใช่หยิบมาใช้ลอย ๆ (ข้อ 6.1.3)</div>
          )}

          {isms.risks.map(r => {
            const score = RISK_LEVEL(r.likelihood, r.impact);
            return (
              <div key={r.id} className="iso-nc-row">
                <div className="iso-nc-head">
                  <span className="iso-nc-sev" style={{ color: riskColor(score) }}>{r.id} · ระดับ {score}</span>
                  <span className="iso-nc-clause">{r.cia}</span>
                  <span className="iso-nc-date">{r.treatment}</span>
                  {r.controlIds.length > 0 && <span className="iso-nc-clause">มาตรการ: {r.controlIds.join(', ')}</span>}
                  <select
                    className="iso-nc-move"
                    value={r.status}
                    onChange={e => patch({ risks: isms.risks.map(x => (x.id === r.id ? { ...x, status: e.target.value as ISMSRisk['status'] } : x)) })}
                  >
                    <option value="open">เปิด</option>
                    <option value="in_progress">กำลังจัดการ</option>
                    <option value="closed">ปิด</option>
                  </select>
                  <button className="iso-nc-del" onClick={() => patch({ risks: isms.risks.filter(x => x.id !== r.id) })}>×</button>
                </div>
                <div className="iso-nc-desc">{r.description}</div>
                {r.owner && <div className="iso-nc-cause">ผู้รับผิดชอบ: {r.owner}</div>}
              </div>
            );
          })}
        </div>
      )}

      {/* ===== NC & CAPA ===== */}
      {tab === 'nc' && (
        <div className="iso-panel">
          <div className="iso-panel-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            ข้อบกพร่องและปฏิบัติการแก้ไข (ข้อ 10.2)
            <button className="iso-add-btn" onClick={() => setAddingNC(true)}>+ เพิ่ม NC</button>
          </div>

          {addingNC && (
            <div className="iso-add-form">
              <div className="iso-form-grid">
                <div className="iso-field">
                  <label>ข้อ / มาตรการที่เกี่ยวข้อง</label>
                  <input value={ncDraft.clause ?? ''} onChange={e => setNcDraft(p => ({ ...p, clause: e.target.value }))} placeholder="เช่น 9.2, 8.31" />
                </div>
                <div className="iso-field">
                  <label>ระดับ</label>
                  <select value={ncDraft.severity ?? 'minor'} onChange={e => setNcDraft(p => ({ ...p, severity: e.target.value as Nonconformity['severity'] }))}>
                    <option value="major">NC-Major</option>
                    <option value="minor">NC-Minor</option>
                    <option value="observation">ข้อสังเกต (OFI)</option>
                  </select>
                </div>
                <div className="iso-field iso-field-full">
                  <label>สิ่งที่พบ</label>
                  <textarea value={ncDraft.description ?? ''} onChange={e => setNcDraft(p => ({ ...p, description: e.target.value }))} rows={2} placeholder="อธิบายพบอะไร ที่ไหน หลักฐานใด" />
                </div>
                <div className="iso-field iso-field-full">
                  <label>สาเหตุราก (Root Cause)</label>
                  <textarea value={ncDraft.rootCause ?? ''} onChange={e => setNcDraft(p => ({ ...p, rootCause: e.target.value }))} rows={2} placeholder="วิเคราะห์สาเหตุที่แท้จริง" />
                </div>
              </div>
              <div className="iso-modal-actions">
                <button className="iso-btn-save" onClick={saveNC}>บันทึก NC</button>
                <button className="iso-btn-cancel" onClick={() => { setAddingNC(false); setNcDraft({}); }}>ยกเลิก</button>
              </div>
            </div>
          )}

          {isms.nonconformities.length === 0 && !addingNC && (
            <div className="iso-empty">ยังไม่มีบันทึก NC — ผู้ตรวจมองว่าการมีบันทึก NC ที่ปิดแล้วคือ <strong>สัญญาณที่ดี</strong> ว่า ISMS ทำงานจริง</div>
          )}

          {isms.nonconformities.map(nc => (
            <div key={nc.id} className={`iso-nc-row nc-${nc.severity}`}>
              <div className="iso-nc-head">
                <span className="iso-nc-sev" style={{ color: nc.severity === 'major' ? '#ef4444' : nc.severity === 'minor' ? '#f59e0b' : '#06b6d4' }}>
                  {nc.severity === 'major' ? 'NC-Major' : nc.severity === 'minor' ? 'NC-Minor' : 'OFI'}
                </span>
                <span className="iso-nc-clause">ข้อ {nc.clause}</span>
                <span className="iso-nc-date">{nc.date}</span>
                <select
                  className="iso-nc-move"
                  value={nc.status}
                  onChange={e => patch({ nonconformities: isms.nonconformities.map(n => (n.id === nc.id ? { ...n, status: e.target.value as Nonconformity['status'] } : n)) })}
                >
                  <option value="open">เปิด</option>
                  <option value="in_progress">กำลังแก้ไข</option>
                  <option value="closed">ปิด</option>
                </select>
                <button className="iso-nc-del" onClick={() => patch({ nonconformities: isms.nonconformities.filter(n => n.id !== nc.id) })}>×</button>
              </div>
              <div className="iso-nc-desc">{nc.description}</div>
              {nc.rootCause && <div className="iso-nc-cause">สาเหตุ: {nc.rootCause}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
