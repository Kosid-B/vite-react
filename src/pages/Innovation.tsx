/* หน้า 'innovation' — นวัตกรรมของธุรกิจ (กรอบ ENT501 · Search → Select → Implement → Learn)
 *
 * 🔴 หน้านี้ไม่ใช่ "เครื่องคิดไอเดีย" — มันบอกว่า **ตอนนี้ยังไม่ควรคิดไอเดียเพิ่ม เพราะอะไร**
 *    เหตุผลไม่ใช่รสนิยม: นิยามนวัตกรรมของวิชามี 3 องค์ประกอบ และ "ความใหม่" เป็นแค่ข้อแรก
 *    ⇒ ของใหม่ที่ไม่มีใครได้ประโยชน์ คือต้นทุน ไม่ใช่นวัตกรรม
 *
 * ตรรกะทั้งหมดอยู่ใน lib/innovationEngine.ts (pure/tested) — ไฟล์นี้เป็นแค่หน้าจอ */
import { useMemo, useState } from 'react';
import type { AppData, PageId } from '../types';
import { track } from '../lib/analytics';
import {
  INNOVATION_COMPONENTS, INNOVATION_PS, INNOVATION_STAGES, INNOVATION_SOURCES,
  ABSORPTIVE_DIMENSIONS, INNOVATION_IS_NOT, WHY_NOT_INNOVATION, CHEAPEST_FIRST,
  MIN_IDEAS_BEFORE_SELECT, innovationBottleneck, ideaIssues, missingComponents,
  absorptionGap, changeApproach, adkarStuck, emptyInnovation, demoInnovation,
  innovationCsv, innovationJson, stageIndex,
  type InnovationState, type IdeaRecord, type InnovationStageKey,
  type InnovationP, type InnovationDegree, type InnovationSourceKey, type AbsorptiveKey,
  type AdkarKey,
} from '../lib/innovationEngine';

interface Props {
  data: AppData;
  onUpdate: (data: AppData) => void;
  onNavigate: (page: PageId) => void;
}

const newId = () => `idea-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

export default function Innovation({ data, onUpdate, onNavigate }: Props) {
  /** โหมดตัวอย่าง — ไม่บันทึกลง AppData เด็ดขาด (ข้อมูลสาธิตที่ปนของจริง = หลักฐานปลอม) */
  const [demo, setDemo] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adkar, setAdkar] = useState<Partial<Record<AdkarKey, boolean>>>({});

  const saved: InnovationState = useMemo(() => data.innovation ?? emptyInnovation(), [data.innovation]);
  const demoData = useMemo(() => demoInnovation(), []);
  const st: InnovationState = demo ? demoData : saved;

  const verdict = useMemo(() => innovationBottleneck(st), [st]);
  const issues = useMemo(() => st.ideas.flatMap((i) => ideaIssues(i)), [st.ideas]);
  const blockers = issues.filter((i) => i.level === 'blocker').length;

  const save = (next: InnovationState) => {
    if (demo) { setMsg('นี่คือตัวอย่าง แก้ไม่ได้ — กด “เริ่มของผมเอง” ก่อน'); return; }
    onUpdate({ ...data, innovation: next });
  };
  const patch = (id: string, p: Partial<IdeaRecord>) =>
    save({ ...st, ideas: st.ideas.map((i) => (i.id === id ? { ...i, ...p } : i)) });

  function addIdea() {
    if (demo) { setMsg('นี่คือตัวอย่าง แก้ไม่ได้ — กด “เริ่มของผมเอง” ก่อน'); return; }
    const id = newId();
    save({ ...st, ideas: [...st.ideas, { id, title: '', stage: 'search' }] });
    setOpenId(id);
    track('innovation_idea_added', { count: st.ideas.length + 1 });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const selected = st.ideas.filter((i) => stageIndex(i.stage) >= stageIndex('select'));
  const lead = selected[0] ?? null;
  const approach = lead?.pType && lead.degree ? changeApproach(lead.pType, lead.degree) : null;
  const adkarGap = adkarStuck(adkar);

  return (
    <div className="page">
      <div className="page-head">
        <h1>💡 นวัตกรรมของธุรกิจ</h1>
        <p className="page-sub">
          ไม่ใช่เครื่องคิดไอเดีย — หน้านี้ตอบว่า <b>ตอนนี้คอขวดอยู่ขั้นไหน</b> ของกระบวนการนวัตกรรม
          แล้วบอกสิ่งที่ลงมือได้จริงภายใน 7 วัน
        </p>
      </div>

      {demo && (
        <div style={{
          border: '1px solid #0891b2', borderRadius: 10, padding: '10px 14px', marginBottom: 14,
          background: 'rgba(8,145,178,0.10)', fontSize: 13, lineHeight: 1.7,
          display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center',
        }}>
          <span style={{ flex: 1, minWidth: 260 }}>
            👀 <b>กำลังดูตัวอย่าง</b> (ร้านอาหารสมมติ) — ยังไม่ได้บันทึกอะไร แก้ไม่ได้<br />
            <span style={{ color: 'var(--ink3)', fontSize: 12 }}>
              ดู “ซื้อระบบ POS ใหม่” — ระบบจับได้ว่าตัวเลข ฿9,000 ไม่มีที่มา และความรู้ยังไม่ถูกแปลงเข้างานจริง
            </span>
          </span>
          <button className="pn-btn pn-btn-primary" onClick={() => { setDemo(false); setMsg(null); }}>
            ✍️ เริ่มของผมเอง
          </button>
        </div>
      )}

      {/* ── ① คอขวดข้อเดียว (อ่านก่อนตัวเลขอื่นทั้งหมด) ── */}
      <div style={{
        border: `1px solid ${verdict.stuckAt ? '#b45309' : 'var(--sand)'}`, borderRadius: 12,
        padding: '14px 16px', marginBottom: 16, background: 'var(--cream2)',
      }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink3)', marginBottom: 6 }}>
          คอขวดตอนนี้ {verdict.stuckAt ? `(${verdict.stuckAt})` : ''}
        </div>
        <div style={{ fontSize: 15.5, fontWeight: 800, lineHeight: 1.6, color: 'var(--ink)' }}>
          {verdict.because}
        </div>
        <div style={{ marginTop: 10, fontSize: 13.5, lineHeight: 1.7, color: 'var(--ink)' }}>
          ✅ <b>ทำอะไรต่อ:</b> {verdict.nextBestAction}
        </div>
        <div style={{ marginTop: 6, fontSize: 12.5, lineHeight: 1.7, color: 'var(--ink3)' }}>
          🚫 <b>ห้ามสรุป:</b> {verdict.mustNotConclude}
        </div>
        {!verdict.moreIdeasHelps && (
          <div style={{
            marginTop: 10, fontSize: 12.5, lineHeight: 1.7, borderLeft: '3px solid #b45309',
            paddingLeft: 10, color: 'var(--ink)',
          }}>
            🔴 ขั้นนี้ <b>การคิดไอเดียเพิ่มไม่ช่วย</b> — มีไอเดียในมือ {st.ideas.length} ข้อ
            {st.ideas.length >= MIN_IDEAS_BEFORE_SELECT ? ' (พอให้เลือกแล้ว)' : ''}
          </div>
        )}
      </div>

      {/* ── ② แถบเครื่องมือ ── */}
      <div className="pn-row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 14, alignItems: 'center' }}>
        <button className="pn-btn pn-btn-primary" onClick={addIdea}>➕ เพิ่มไอเดีย</button>
        <button className="pn-btn" disabled={st.ideas.length === 0}
          onClick={() => download(`นวัตกรรม-${stamp}.csv`, '﻿' + innovationCsv(st), 'text/csv;charset=utf-8')}>⬇️ CSV</button>
        <button className="pn-btn" disabled={st.ideas.length === 0}
          onClick={() => download(`นวัตกรรม-${stamp}.json`, innovationJson(st, new Date().toISOString()), 'application/json')}>⬇️ JSON</button>
        {!demo && (
          <button className="pn-btn" onClick={() => { setDemo(true); setMsg(null); track('innovation_demo_viewed', {}); }}
            title="ดูตัวอย่างที่กรอกเสร็จแล้ว — ไม่กระทบข้อมูลของคุณ">🎯 ดูตัวอย่าง</button>
        )}
        <button className="pn-btn" onClick={() => onNavigate('bmc')} title="โมเดลธุรกิจ 9 ช่อง — นวัตกรรมต้องลงในช่องใดช่องหนึ่งถึงจะมีผล">🧩 โมเดลธุรกิจ</button>
      </div>
      {msg && <div className="pn-warn" style={{ marginBottom: 12 }}>{msg}</div>}

      {/* ── ③ สภาพที่กฎใช้ตัดสิน (กรอกเอง เพราะยังไม่มีที่ไหนเก็บ) ── */}
      <div style={{ border: '1px solid var(--sand)', borderRadius: 12, padding: '14px 16px', marginBottom: 16, background: 'var(--cream2)' }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 10 }}>สิ่งที่กฎใช้ตัดสิน</div>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          <label style={{ fontSize: 12.5, display: 'grid', gap: 4 }}>
            ปัญหาลูกค้าที่ <b>ยืนยันแล้ว</b> (คุยกับคนจริงมาแล้ว) กี่ข้อ
            <input className="pn-input" type="number" min={0} value={st.confirmedProblems}
              onChange={(e) => save({ ...st, confirmedProblems: Math.max(0, Number(e.target.value) || 0) })} />
          </label>
          <label style={{ fontSize: 12.5, display: 'grid', gap: 4 }}>
            เกณฑ์การเลือกไอเดีย (บรรทัดละข้อ — ต้องเขียน <b>ก่อน</b> เลือก)
            <textarea className="pn-input" rows={3} value={st.selectionCriteria.join('\n')}
              onChange={(e) => save({ ...st, selectionCriteria: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })} />
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <input type="checkbox" checked={st.changePlan}
              onChange={(e) => save({ ...st, changePlan: e.target.checked })} />
            <span>มีแผนพาคนในธุรกิจเปลี่ยนตามแล้ว (ไม่ใช่แค่สั่ง)</span>
          </label>
        </div>
      </div>

      {/* ── ④ ไอเดียทั้งหมด ── */}
      {st.ideas.length === 0 ? (
        <div style={{ border: '1px dashed var(--sand)', borderRadius: 12, padding: '18px 16px', background: 'var(--cream2)', fontSize: 13.5, lineHeight: 1.8 }}>
          ยังไม่มีไอเดียในระบบ · เริ่มจากทางที่ถูกที่สุดก่อน: <b>{INNOVATION_PS.find((p) => p.key === CHEAPEST_FIRST.p)?.th}</b>
          {' '}แบบค่อยเป็นค่อยไป — {CHEAPEST_FIRST.why}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {st.ideas.map((idea) => {
            const miss = missingComponents(idea);
            const mine = ideaIssues(idea);
            const gap = absorptionGap(idea.absorptive ?? {});
            const open = openId === idea.id;
            const bad = mine.some((i) => i.level === 'blocker');
            return (
              <div key={idea.id} style={{
                border: `1px solid ${bad ? '#b45309' : 'var(--sand)'}`, borderRadius: 12,
                padding: '12px 14px', background: 'var(--cream2)',
              }}>
                <div className="pn-row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input className="pn-input" style={{ flex: 1, minWidth: 220 }} placeholder="ไอเดีย/สิ่งที่จะทำใหม่"
                    value={idea.title} onChange={(e) => patch(idea.id, { title: e.target.value })} />
                  <select className="pn-input" style={{ maxWidth: 190 }} value={idea.stage}
                    onChange={(e) => patch(idea.id, { stage: e.target.value as InnovationStageKey })}>
                    {INNOVATION_STAGES.map((s) => <option key={s.key} value={s.key}>{s.th}</option>)}
                  </select>
                  <button className="pn-btn" onClick={() => setOpenId(open ? null : idea.id)}>{open ? 'ย่อ' : 'รายละเอียด'}</button>
                  <button className="pn-btn" onClick={() => save({ ...st, ideas: st.ideas.filter((x) => x.id !== idea.id) })}>🗑</button>
                </div>

                <div style={{ marginTop: 8, fontSize: 12, color: 'var(--ink3)', lineHeight: 1.7 }}>
                  องค์ประกอบ:{' '}
                  {INNOVATION_COMPONENTS.map((c) => (
                    <span key={c.key} style={{ marginRight: 10 }}>
                      {miss.indexOf(c.key) >= 0 ? '⬜' : '✅'} {c.th}
                    </span>
                  ))}
                  {gap.verdict === 'knowing-not-doing' && <div>🧠 {gap.say}</div>}
                </div>

                {open && (
                  <div style={{ marginTop: 10, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))' }}>
                    <label style={{ fontSize: 12.5, display: 'grid', gap: 4 }}>
                      ① ใหม่กับใคร
                      <select className="pn-input" value={idea.newness ?? ''}
                        onChange={(e) => patch(idea.id, { newness: (e.target.value || null) as IdeaRecord['newness'] })}>
                        <option value="">— ยังไม่ตอบ —</option>
                        <option value="firm">ใหม่กับธุรกิจเรา</option>
                        <option value="market">ใหม่กับตลาดที่เราอยู่</option>
                        <option value="world">ใหม่ระดับโลก (ต้องมีหลักฐาน)</option>
                      </select>
                    </label>
                    <label style={{ fontSize: 12.5, display: 'grid', gap: 4 }}>
                      ② ประโยชน์ที่คาด (บาท/เดือน)
                      <input className="pn-input" type="number" min={0} value={idea.benefitThb ?? ''}
                        onChange={(e) => patch(idea.id, { benefitThb: e.target.value === '' ? null : Number(e.target.value) })} />
                    </label>
                    <label style={{ fontSize: 12.5, display: 'grid', gap: 4 }}>
                      ② ตัวเลขนั้นคิดจากอะไร
                      <input className="pn-input" placeholder="เช่น ลดเวลา 2 ชม./วัน × 60 บาท × 26 วัน"
                        value={idea.benefitBasis ?? ''} onChange={(e) => patch(idea.id, { benefitBasis: e.target.value })} />
                    </label>
                    <label style={{ fontSize: 12.5, display: 'grid', gap: 4 }}>
                      ③ ความรู้มาจากแหล่งไหน
                      <select className="pn-input" value={idea.source ?? ''}
                        onChange={(e) => patch(idea.id, { source: (e.target.value || null) as InnovationSourceKey | null })}>
                        <option value="">— ยังไม่ตอบ —</option>
                        {INNOVATION_SOURCES.map((s) => <option key={s.key} value={s.key}>{s.th}</option>)}
                      </select>
                    </label>
                    <label style={{ fontSize: 12.5, display: 'grid', gap: 4 }}>
                      ประเภท (4P)
                      <select className="pn-input" value={idea.pType ?? ''}
                        onChange={(e) => patch(idea.id, { pType: (e.target.value || null) as InnovationP | null })}>
                        <option value="">— ยังไม่ตอบ —</option>
                        {INNOVATION_PS.map((p) => <option key={p.key} value={p.key}>{p.th} — {p.q}</option>)}
                      </select>
                    </label>
                    <label style={{ fontSize: 12.5, display: 'grid', gap: 4 }}>
                      ระดับ
                      <select className="pn-input" value={idea.degree ?? ''}
                        onChange={(e) => patch(idea.id, { degree: (e.target.value || null) as InnovationDegree | null })}>
                        <option value="">— ยังไม่ตอบ —</option>
                        <option value="incremental">ค่อยเป็นค่อยไป (ทำของเดิมให้ดีขึ้น)</option>
                        <option value="radical">พลิก (ทำสิ่งที่ต่างไปเลย)</option>
                      </select>
                    </label>
                    <label style={{ fontSize: 12.5, display: 'grid', gap: 4, gridColumn: '1 / -1' }}>
                      ทำไปแล้วธุรกิจเข้าใกล้อะไร (ลูกค้า / หลักฐาน / กำไร / Scale)
                      <input className="pn-input" value={idea.reason ?? ''}
                        onChange={(e) => patch(idea.id, { reason: e.target.value })} />
                    </label>
                    <label style={{ fontSize: 12.5, display: 'grid', gap: 4 }}>
                      คนที่รับไปใช้จริงแล้ว (คน) — ว่าง = ยังไม่ได้วัด
                      <input className="pn-input" type="number" min={0} value={idea.adopters ?? ''}
                        onChange={(e) => patch(idea.id, { adopters: e.target.value === '' ? null : Number(e.target.value) })} />
                    </label>
                    <div style={{ fontSize: 12.5, gridColumn: '1 / -1' }}>
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>ความรู้เรื่องนี้เดินมาถึงไหน</div>
                      {ABSORPTIVE_DIMENSIONS.map((d) => (
                        <label key={d.key} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 3 }}>
                          <input type="checkbox" checked={Boolean(idea.absorptive?.[d.key as AbsorptiveKey])}
                            onChange={(e) => patch(idea.id, { absorptive: { ...(idea.absorptive ?? {}), [d.key]: e.target.checked } })} />
                          <span>{d.th} <span style={{ color: 'var(--ink3)' }}>— {d.ask}</span></span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {mine.length > 0 && (
                  <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
                    {mine.map((i, n) => (
                      <div key={n} style={{
                        borderLeft: `3px solid ${i.level === 'blocker' ? '#dc2626' : '#f59e0b'}`,
                        paddingLeft: 10, fontSize: 12.5, lineHeight: 1.6,
                      }}>
                        <b>{i.level === 'blocker' ? '⛔ ' : '⚠️ '}{i.what}</b>
                        <div style={{ color: 'var(--ink3)', fontSize: 11.5 }}>{i.why}</div>
                        <div style={{ fontSize: 11.5 }}>→ {i.next}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── ⑤ พาคนเปลี่ยนตาม ── */}
      {approach && lead && (
        <div style={{ border: '1px solid var(--sand)', borderRadius: 12, padding: '14px 16px', marginTop: 16, background: 'var(--cream2)' }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 6 }}>
            🧑‍🤝‍🧑 พาคนเปลี่ยนตาม — “{lead.title || 'ไอเดียที่เลือกไว้'}” ใช้ {approach.use === 'kotter' ? 'Kotter 8 ขั้น' : 'ADKAR'}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--ink3)', marginBottom: 8, lineHeight: 1.7 }}>{approach.why}</div>
          <ol style={{ fontSize: 12.5, lineHeight: 1.8, paddingLeft: 20, margin: 0 }}>
            {approach.steps.map((s, n) => <li key={n}>{s}</li>)}
          </ol>
          {approach.use === 'adkar' && (
            <div style={{ marginTop: 10, fontSize: 12.5 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>ติ๊กขั้นที่ผ่านแล้วจริง</div>
              {(['awareness', 'desire', 'knowledge', 'ability', 'reinforcement'] as AdkarKey[]).map((k) => (
                <label key={k} style={{ display: 'inline-flex', gap: 6, marginRight: 12, alignItems: 'center' }}>
                  <input type="checkbox" checked={Boolean(adkar[k])} onChange={(e) => setAdkar({ ...adkar, [k]: e.target.checked })} />
                  <span>{k}</span>
                </label>
              ))}
              {adkarGap && (
                <div style={{ marginTop: 8, borderLeft: '3px solid #f59e0b', paddingLeft: 10, lineHeight: 1.6 }}>
                  จุดที่จะพังจริงคือ <b>{adkarGap.th}</b> — ถ้าขาด: {adkarGap.fail}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── ⑥ สิ่งที่ไม่ใช่นวัตกรรม ── */}
      <div style={{ border: '1px solid var(--sand)', borderRadius: 12, padding: '14px 16px', marginTop: 16, background: 'var(--cream2)' }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 6 }}>🔴 สิ่งที่ยังไม่นับเป็นนวัตกรรม</div>
        <ul style={{ fontSize: 12.5, lineHeight: 1.8, paddingLeft: 20, margin: 0 }}>
          {INNOVATION_IS_NOT.map((x) => <li key={x}>{x}</li>)}
        </ul>
        <div style={{ fontSize: 12, color: 'var(--ink3)', marginTop: 8, lineHeight: 1.7 }}>{WHY_NOT_INNOVATION}</div>
        <div style={{ fontSize: 11.5, color: 'var(--ink3)', marginTop: 8, lineHeight: 1.7 }}>
          เกณฑ์ทุกตัวในหน้านี้เป็น <b>policy/hypothesis</b> — ตั้งจากกรอบวิชาการ ยังไม่ได้พิสูจน์จากผลจริงของธุรกิจคุณ
          · ประเด็นที่ต้องแก้ตอนนี้ {blockers} เรื่องระดับกั้น
        </div>
      </div>
    </div>
  );
}
