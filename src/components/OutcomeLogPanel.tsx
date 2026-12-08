/* OutcomeLogPanel — บันทึก "สิ่งที่ตัดสินใจทำ → ผลจริง → บทเรียน → กฎที่เปลี่ยน"
 * (ADR-0021 · 8 ธ.ค. 2569 · วางในห้องบอร์ด เพราะนี่คือขา `decision → outcome` ของวงจรคุณค่า)
 *
 * 🔴 กฎที่ UI บังคับ ไม่ใช่แค่เตือน:
 *   ① **ค่าก่อนลงมือกรอกได้ตอนสร้างรายการเท่านั้น** — เติมย้อนหลัง = ไม่ใช่ค่าก่อนลงมือ
 *      (เป็นกลไก ไม่ใช่หมายเหตุ: ช่องถูกปิดหลังสร้าง)
 *   ② ปุ่ม "ปิดบทเรียน" ใช้ไม่ได้จนกว่าจะกรอก **รอบหน้าจะทำต่างจากเดิมอย่างไร**
 *   ③ ปุ่ม "บันทึกกฎที่เปลี่ยน" ใช้ไม่ได้จนกว่าจะมีบทเรียน
 *   ④ ป้ายความแน่นอนมาจาก `recordLevel()` เท่านั้น — ห้ามคำนวณซ้ำในหน้าจอ
 */
import { useMemo, useState } from 'react';
import type { AppData } from '../types';
import { track } from '../lib/analytics';
import {
  addRecord, closeLearning, noteRuleChange, outcomeLogSummary, outcomeIssues,
  recordLevel, sayOutcome, measuredChange, outcomeCsv, outcomeJson,
  type OutcomeRecord, type ClaimKind,
} from '../lib/outcomeLog';

interface Props { data: AppData; onUpdate: (d: AppData) => void }

const LEVEL_TH: Record<string, string> = {
  hypothesis: 'ยังเป็นข้ออ้างเปล่า',
  research: 'มีวิธีวัดแล้ว ยังไม่มีผล',
  observed: 'สังเกตได้',
  validated: 'พิสูจน์แล้ว',
};

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

export default function OutcomeLogPanel({ data, onUpdate }: Props) {
  const log = data.outcomeLog;
  const records = useMemo(() => log?.records ?? [], [log]);
  const summary = useMemo(() => outcomeLogSummary(log), [log]);

  const [openForm, setOpenForm] = useState(false);
  const [f, setF] = useState({
    decision: '', claim: '', hypothesis: '', method: '',
    claimKind: 'count' as ClaimKind, baseline: '',
  });
  const [draft, setDraft] = useState<Record<string, { after: string; sample: string; summary: string; nextTime: string; rule: string }>>({});

  const save = (next: AppData) => onUpdate(next);
  const d = (id: string) => draft[id] ?? { after: '', sample: '', summary: '', nextTime: '', rule: '' };
  const setD = (id: string, patch: Partial<ReturnType<typeof d>>) =>
    setDraft((p) => ({ ...p, [id]: { ...d(id), ...patch } }));

  const canCreate = f.decision.trim() && f.claim.trim() && f.method.trim();

  function create() {
    if (!canCreate) return;
    const now = new Date().toISOString();
    const rec: OutcomeRecord = {
      id: `o${Date.now()}`,
      decision: f.decision.trim(),
      decidedBy: 'owner',
      decidedAt: now.slice(0, 10),
      claim: f.claim.trim(),
      hypothesis: f.hypothesis.trim() || f.claim.trim(),
      method: f.method.trim(),
      claimKind: f.claimKind,
      baseline: f.baseline.trim() === '' ? null : Number(f.baseline),
      updatedAt: now,
    };
    save({ ...data, outcomeLog: addRecord(log, rec) });
    track('outcome_record_added', { kind: rec.claimKind, hasBaseline: rec.baseline != null ? 1 : 0 });
    setF({ decision: '', claim: '', hypothesis: '', method: '', claimKind: 'count', baseline: '' });
    setOpenForm(false);
  }

  function measure(r: OutcomeRecord) {
    const v = d(r.id);
    if (v.after.trim() === '') return;
    const now = new Date().toISOString();
    const next = records.map((x) => (x.id === r.id
      ? { ...x, after: Number(v.after), sampleSize: v.sample.trim() === '' ? null : Number(v.sample), updatedAt: now }
      : x));
    save({ ...data, outcomeLog: { records: next } });
    track('outcome_measured', { comparable: r.baseline != null ? 1 : 0 });
  }

  function learn(r: OutcomeRecord) {
    const v = d(r.id);
    const next = closeLearning(log, r.id, { summary: v.summary.trim(), nextTime: v.nextTime.trim(), at: new Date().toISOString() });
    save({ ...data, outcomeLog: next });
    track('outcome_learning_closed', {});
  }

  function rule(r: OutcomeRecord) {
    const v = d(r.id);
    const next = noteRuleChange(log, r.id, v.rule.trim(), new Date().toISOString());
    save({ ...data, outcomeLog: next });
    track('outcome_rule_changed', {});
  }

  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <div className="pn-card" style={{ marginTop: 18 }}>
      <div className="pn-result-head">📒 ผลลัพธ์ของสิ่งที่ตัดสินใจไป</div>
      <p className="pn-disclaimer">
        บอร์ดอนุมัติแล้ว <strong>ได้ผลอะไร</strong> — ที่นี่เก็บ <em>ค่าก่อนลงมือ · ค่าหลังลงมือ · บทเรียน · กฎที่เปลี่ยนเพราะผลนี้</em>
        <br />🔴 ไม่มีค่าก่อนลงมือ = บอกได้แค่ “ค่าตอนนี้เท่าไร” ไม่ใช่ “ดีขึ้นไหม” · บทเรียนที่ไม่บอกว่ารอบหน้าจะทำต่างจากเดิมอย่างไร ไม่นับเป็นบทเรียน
      </p>

      <div className="pn-row" style={{ gap: 14, flexWrap: 'wrap', margin: '10px 0' }}>
        <span>วัดผลได้จริง <strong>{summary.measured}</strong></span>
        <span>ปิดบทเรียน <strong>{summary.learnings}</strong></span>
        <span>กฎที่เปลี่ยนเพราะผล <strong>{summary.rulesChanged}</strong></span>
        <span>พิสูจน์แล้ว <strong>{summary.validated}</strong></span>
      </div>

      <div className="pn-row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <button className="pn-btn-primary" onClick={() => setOpenForm((o) => !o)}>
          {openForm ? 'ปิดฟอร์ม' : '+ บันทึกสิ่งที่ตัดสินใจทำ'}
        </button>
        <button className="pn-btn" disabled={records.length === 0}
          onClick={() => download(`ผลลัพธ์-${stamp}.csv`, '﻿' + outcomeCsv(log), 'text/csv;charset=utf-8')}>⬇️ CSV</button>
        <button className="pn-btn" disabled={records.length === 0}
          onClick={() => download(`ผลลัพธ์-${stamp}.json`, outcomeJson(log, new Date().toISOString()), 'application/json')}>⬇️ JSON</button>
      </div>

      {openForm && (
        <div className="pn-form" style={{ marginBottom: 12 }}>
          <label className="pn-lbl">ตัดสินใจทำอะไร</label>
          <input className="pn-input" value={f.decision} placeholder="เช่น ลงคลิปเรื่องต้นทุน 5 ชิ้น"
            onChange={(e) => setF({ ...f, decision: e.target.value })} />
          <label className="pn-lbl">ข้ออ้างที่กำลังพิสูจน์</label>
          <input className="pn-input" value={f.claim} placeholder="เช่น คลิปเรื่องต้นทุนพาคนมาถึงเครื่องคำนวณได้"
            onChange={(e) => setF({ ...f, claim: e.target.value })} />
          <label className="pn-lbl">สมมติฐาน (เว้นว่างได้ — จะใช้ข้ออ้างแทน)</label>
          <input className="pn-input" value={f.hypothesis} placeholder="เช่น คนกรอกเครื่องคำนวณจะเพิ่มขึ้น"
            onChange={(e) => setF({ ...f, hypothesis: e.target.value })} />
          <label className="pn-lbl">วัดด้วยอะไร (ต้องใช้วิธีเดิมทั้งก่อนและหลัง)</label>
          <input className="pn-input" value={f.method} placeholder="เช่น จำนวนคนกรอกเครื่องคำนวณต่อสัปดาห์"
            onChange={(e) => setF({ ...f, method: e.target.value })} />
          <label className="pn-lbl">ข้ออ้างเป็นแบบไหน</label>
          <select className="pn-input" value={f.claimKind}
            onChange={(e) => setF({ ...f, claimKind: e.target.value as ClaimKind })}>
            <option value="count">จำนวนนับ (ยืนยันได้ทันที)</option>
            <option value="rate">อัตรา/เปอร์เซ็นต์ (ต้องมีตัวอย่างพอ)</option>
          </select>
          <label className="pn-lbl">🔴 ค่าก่อนลงมือ — กรอกตอนนี้เท่านั้น (เติมย้อนหลังไม่ใช่ค่าก่อนลงมือ)</label>
          <input className="pn-input" type="number" value={f.baseline} placeholder="เช่น 1"
            onChange={(e) => setF({ ...f, baseline: e.target.value })} />
          {f.baseline.trim() === '' && (
            <div className="pn-warn" style={{ marginTop: 8 }}>
              ยังไม่ใส่ค่าก่อนลงมือ — บันทึกได้ แต่รายการนี้จะขึ้นได้สูงสุดแค่ “สังเกตได้” ตลอดไป
            </div>
          )}
          <div className="pn-row" style={{ marginTop: 10 }}>
            <button className="pn-btn-primary" disabled={!canCreate} onClick={create}>บันทึก</button>
          </div>
        </div>
      )}

      {records.length === 0 && (
        <div className="pn-empty">ยังไม่มีรายการ — เริ่มจากสิ่งที่บอร์ดอนุมัติไปแล้วและลงมือจริง</div>
      )}

      {records.map((r) => {
        const lv = recordLevel(r);
        const issues = outcomeIssues(r);
        const v = d(r.id);
        const change = measuredChange(r);
        return (
          <div className="pn-card" key={r.id} style={{ marginTop: 10 }}>
            <div className="pn-row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <strong>{r.decision}</strong>
              <span className="pn-chip" title={lv.why}>{LEVEL_TH[lv.level]}</span>
            </div>
            <div className="pn-disclaimer" style={{ marginTop: 4 }}>
              {r.claim} · วัดด้วย: {r.method} · {r.claimKind === 'rate' ? 'อัตรา' : 'จำนวนนับ'}
              <br />{sayOutcome(r)}
              <br /><em>{lv.why} — {lv.mustNot}</em>
            </div>

            {issues.length > 0 && (
              <ul className="pn-warn" style={{ marginTop: 8 }}>
                {issues.map((i) => <li key={i.code}>{i.say}</li>)}
              </ul>
            )}

            {r.after == null && (
              <div className="pn-row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <input className="pn-input" style={{ maxWidth: 150 }} type="number" placeholder="ค่าหลังลงมือ"
                  value={v.after} onChange={(e) => setD(r.id, { after: e.target.value })} />
                <input className="pn-input" style={{ maxWidth: 150 }} type="number" placeholder="จำนวนตัวอย่าง"
                  value={v.sample} onChange={(e) => setD(r.id, { sample: e.target.value })} />
                <button className="pn-btn" disabled={v.after.trim() === ''} onClick={() => measure(r)}>วัดผล</button>
              </div>
            )}

            {r.after != null && !r.learning && (
              <div style={{ marginTop: 8 }}>
                <input className="pn-input" placeholder="สรุปว่าเกิดอะไรขึ้น"
                  value={v.summary} onChange={(e) => setD(r.id, { summary: e.target.value })} />
                <input className="pn-input" style={{ marginTop: 6 }} placeholder="🔴 รอบหน้าจะทำต่างจากเดิมอย่างไร"
                  value={v.nextTime} onChange={(e) => setD(r.id, { nextTime: e.target.value })} />
                <button className="pn-btn" style={{ marginTop: 6 }}
                  disabled={!v.summary.trim() || !v.nextTime.trim()} onClick={() => learn(r)}>ปิดบทเรียน</button>
                {change == null && (
                  <div className="pn-disclaimer">ปิดบทเรียนได้ แต่ยังเทียบก่อน–หลังไม่ได้ ⇒ ยังขึ้นเป็น “พิสูจน์แล้ว” ไม่ได้</div>
                )}
              </div>
            )}

            {r.learning && (
              <div className="pn-disclaimer" style={{ marginTop: 8 }}>
                💡 {r.learning.summary} → <strong>รอบหน้า: {r.learning.nextTime}</strong>
              </div>
            )}

            {r.learning && !r.ruleChanged && (
              <div className="pn-row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <input className="pn-input" style={{ flex: 1, minWidth: 200 }} placeholder="กฎ/เกณฑ์ไหนในระบบเปลี่ยนเพราะผลนี้"
                  value={v.rule} onChange={(e) => setD(r.id, { rule: e.target.value })} />
                <button className="pn-btn" disabled={!v.rule.trim()} onClick={() => rule(r)}>บันทึกกฎที่เปลี่ยน</button>
              </div>
            )}

            {r.ruleChanged && (
              <div className="pn-disclaimer" style={{ marginTop: 6 }}>🧱 กฎที่เปลี่ยนเพราะผลนี้: {r.ruleChanged.what}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}
