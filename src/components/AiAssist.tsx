import { useEffect, useRef, useState } from 'react';
import { trackAiCall } from '../lib/usage';
import type { AppData, PageId } from '../types';
import { isSupabaseEnabled, supabase } from '../lib/supabase';
import { invokeFn } from '../lib/invokeWithTimeout';
import { streamAssist } from '../lib/streamAssist';
import { innovationBlock, innovationBottleneck } from '../lib/innovationEngine';

interface Props {
  activePage: PageId;
  data: AppData;
}

// ป้ายชื่อ + บริบท + คำสั่งลัด ของแต่ละหน้า (AI agent รู้ว่ากำลังช่วยขั้นตอนไหน)
const PAGE_INFO: Record<PageId, { label: string; prompts: string[]; context: (d: AppData) => string }> = {
  dashboard: { label: 'ภาพรวม', prompts: ['สรุปสิ่งที่ควรทำต่อไป', 'ชี้จุดที่ยังขาด'], context: () => 'หน้าแดชบอร์ดภาพรวม' },
  journey: { label: 'Customer Journey', prompts: ['เสนอ touchpoint ที่ขาด', 'หา pain point เพิ่ม'], context: d => `stages: ${d.stages.map(s => s.label).join(', ')}` },
  funnel: { label: 'Conversion Funnel', prompts: ['ชี้ stage ที่รั่วมากสุด', 'เสนอวิธีเพิ่ม conversion'], context: d => `funnel ${d.funnel.length} stage` },
  roi: { label: 'ROI Calculator', prompts: ['วิเคราะห์ความคุ้มค่า', 'เสนอวิธีลดต้นทุน'], context: d => `avgDeal ${d.roi.avgDealValue}, target ${d.roi.monthlyRevenueTarget}` },
  personas: { label: 'Personas', prompts: ['เสนอ persona ใหม่', 'เพิ่ม insight ให้ persona เดิม'], context: d => `personas: ${d.personas.map(p => p.name).join(', ')}` },
  content: { label: 'Content Plan', prompts: ['เสนอหัวข้อคอนเทนต์เดือนหน้า', 'ไอเดียคอนเทนต์ตาม persona'], context: d => `${d.contentPlan.length} เดือน` },
  trustcontent: { label: 'คอนเทนต์สายเชื่อใจ (T.R.U.S.T.)', prompts: ['ร่างคอนเทนต์ตาม T.R.U.S.T.', 'ปรับ hook ให้โดนอารมณ์'], context: d => `หัวข้อ: ${d.aiCompany?.name ?? '-'}` },
  actions: { label: 'Priority Actions', prompts: ['จัดลำดับความสำคัญใหม่', 'เสนองานที่ควรทำเพิ่ม'], context: d => `${d.actions.length} actions, เสร็จ ${d.actions.filter(a => a.done).length}` },
  aisearch: { label: 'AI Research', prompts: ['สรุปประเด็นวิจัยที่ควรหา'], context: () => 'หน้าค้นคว้า' },
  bmc: { label: 'Business Model', prompts: ['ตรวจ Business Model Canvas', 'เสนอช่องทางรายได้เพิ่ม'], context: d => `BMC value: ${d.businessModel.bmc.value.slice(0, 3).join(', ')}` },
  aicompany: { label: 'บริษัท AI', prompts: ['เสนอเอเจนต์ที่ควรจ้างเพิ่ม', 'แตกงานจากเป้าหมาย'], context: d => `เป้าหมาย: ${d.aiCompany.goal}; เอเจนต์: ${d.aiCompany.agents.map(a => a.role).join(', ')}` },
  market: { label: 'Marketplace', prompts: ['เสนอประเภทคู่ค้าที่ควรเพิ่ม', 'กลยุทธ์ matching'], context: d => `${(d.marketplace?.partners ?? []).length} คู่ค้า` },
  billing: { label: 'แพ็กเกจ & ราคา', prompts: ['เสนอกลยุทธ์ราคา', 'วิธีลด churn'], context: d => `แพ็กปัจจุบัน ${d.subscription.plan}` },
  vrio: { label: 'VRIO', prompts: ['วิเคราะห์จุดแข็งที่ยั่งยืน', 'เสนอทรัพยากรที่ควรสร้าง'], context: d => `${d.vrio.length} ทรัพยากร` },
  roadmap: { label: 'Product Roadmap', prompts: ['วิเคราะห์ Roadmap ที่มีอยู่', 'เสนอ feature ที่ควรเพิ่มใน Q ถัดไป'], context: d => `${d.roadmap?.length ?? 0} features, ${d.roadmap?.filter(r => r.status === 'done').length ?? 0} เสร็จแล้ว` },
  team: { label: 'ทีม', prompts: ['เสนอโครงสร้างทีมที่เหมาะ'], context: () => 'หน้าจัดการทีม' },
  admin: { label: 'ผู้ดูแลระบบ', prompts: ['สรุปภาพรวมการใช้งานระบบ'], context: () => 'หน้าผู้ดูแลระบบ' },
  marketing: { label: 'กลยุทธ์การตลาด', prompts: ['วิเคราะห์ช่องทางที่ดีที่สุด', 'เสนอแคมเปญที่ควรทำถัดไป', 'วิธีลด CAC'], context: d => `งบ ${d.marketing?.monthlyBudget ?? 0} บาท, ${d.marketing?.channels?.length ?? 0} ช่องทาง` },
  iso9001: { label: 'ISO 9001:2015 QMS', prompts: ['สรุปสถานะการรับรอง ISO', 'เสนอวิธีแก้ NC ที่เปิดอยู่', 'แนะนำการเตรียมตรวจ Internal Audit'], context: d => `ISO QMS: ${d.iso9001?.clauses?.filter(c => c.status === 'green').length ?? 0}/${d.iso9001?.clauses?.length ?? 0} ข้อผ่าน` },
  cases: { label: 'Case Studies', prompts: ['สรุปบทเรียนจาก Tencent', 'แนะนำ Mission Prompt สำหรับ SaaS ไทย', 'เปรียบเทียบกลยุทธ์ M&A กับธุรกิจของเรา'], context: () => 'หน้า Case Studies — บทเรียนธุรกิจจาก Tencent & Mission-Driven AI' },
  analytics: { label: 'SaaS Analytics', prompts: ['วิเคราะห์ LTV:CAC ของเราเทียบ benchmark', 'แนะนำวิธีลด churn rate', 'เสนอกลยุทธ์เพิ่ม MRR ไตรมาสนี้'], context: d => `แผน: ${d.subscription.plan}, สถานะ: ${d.subscription.status}, invoices: ${d.subscription.invoices.length} รายการ` },
  factory: { label: 'โรงงานอัจฉริยะ', prompts: ['วิเคราะห์ OEE และเสนอวิธีเพิ่มประสิทธิภาพ', 'หาต้นเหตุของเสียและแนวทางแก้ไข', 'เสนอแผน Lean / Kaizen ที่ควรทำต่อไป'], context: d => `โรงงาน: ${d.factory?.name ?? '-'}, เครื่องจักร: ${d.factory?.machines.length ?? 0}, OEE เฉลี่ย: ${d.factory ? Math.round(d.factory.machines.reduce((s, m) => s + m.oee, 0) / Math.max(1, d.factory.machines.length)) : 0}%` },
  sipoc: { label: 'SIPOC Process', prompts: ['หา Gap และคอขวดในกระบวนการนี้', 'เสนอวิธีลดความซ้ำซ้อนของขั้นตอน', 'ประเมินว่ากระบวนการนี้พร้อมทำ Automation หรือยัง'], context: d => `กระบวนการ SIPOC: ${(d.sipoc ?? []).map(p => p.name).join(', ') || 'ยังไม่มี'}` },
  storefront: { label: 'หน้าร้านของฉัน', prompts: ['เขียนคำอธิบายธุรกิจให้ดึงดูดลูกค้า', 'เสนอสินค้า/บริการเด่นที่ควรโชว์', 'แนะนำวิธีโปรโมตลิงก์หน้าร้าน'], context: d => `ธุรกิจ: ${d.aiCompany.name} · หมวด: ${d.aiCompany.productDbd ?? d.aiCompany.industry}` },
  trade: { label: 'ซื้อขาย B2B (RFQ)', prompts: ['ร่างข้อความ RFQ ที่ได้ราคาดี', 'ช่วยตั้งราคาใบเสนอราคาให้แข่งขันได้', 'เช็คลิสต์ก่อนรับใบเสนอราคา'], context: d => `ธุรกิจ: ${d.aiCompany.name}` },
  city: { label: 'เมืองบริษัท', prompts: ['อาคารไหนควรพัฒนาต่อเพื่อโตเร็วสุด', 'สรุปว่าเมืองยังขาดอะไร', 'วางลำดับการเติบโตให้บริษัท'], context: d => `เมืองบริษัท: เอเจนต์ ${d.aiCompany.agents.length}, งานเสร็จ ${d.aiCompany.tasks.filter(t => t.status === 'done').length}, skill ${(d.aiCompany.purchasedSkills ?? []).length}` },
  citylevelup: { label: 'เมือง · Level Up', prompts: ['ต้องทำอะไรเพื่อขึ้นระดับเมืองถัดไป', 'สรุป XP ที่ยังขาดสู่ระดับถัดไป', 'อาคารไหนช่วยเพิ่ม XP ได้เร็วสุด'], context: d => `เมือง Level Up: XP ${(d.aiCompany.tasks.filter(t => t.status === 'done').length)} งานเสร็จ, เอเจนต์ ${d.aiCompany.agents.length}, skill ${(d.aiCompany.purchasedSkills ?? []).length}` },
  pulse: { label: 'Pulse & A/B', prompts: ['อ่านผล pulse ของฉันแล้วแนะนำว่าควรทำอะไรต่อ', 'อธิบายว่าการทดลอง A/B นี้วัดอะไร', 'ทำไมบางวันฉันรู้สึกไม่อยากใช้งานต่อ'], context: d => { const e = d.experiments; const ps = e?.pulses ?? []; const avg = ps.length ? (ps.reduce((s, p) => s + p.score, 0) / ps.length).toFixed(2) : '—'; return `Pulse: ยินยอมวัดผล=${e?.enabled ? 'ใช่' : 'ไม่'}, จำนวน pulse=${ps.length}, คะแนนเฉลี่ย=${avg}/3`; } },
  citytrade: { label: 'การค้าระหว่างเมือง', prompts: ['ดีลไหนควรปิดก่อนเพื่อกำไรสูงสุด', 'ประเมินความเสี่ยงของดีลนี้', 'เสนอกลยุทธ์เจรจาต่อรอง'], context: d => `การค้าระหว่างเมือง: พาร์ตเนอร์ ${(d.marketplace?.partners ?? []).length}, ปิดดีลแล้ว ${(d.marketplace?.deals ?? []).filter(x => x.status === 'closed').length}` },
  boardroom: { label: 'ห้องบอร์ด', prompts: ['วาระไหนที่ CEO ควรเสนอบอร์ดอนุมัติก่อน', 'อธิบาย Decision Gate นี้ให้เข้าใจง่าย', 'ช่วยประเมินว่าข้อมูลพร้อมให้บอร์ดอนุมัติหรือยัง'], context: d => `ห้องบอร์ด: อนุมัติแล้ว ${(d.boardRoom?.decisions ?? []).filter(x => x.status === 'approved').length} วาระ` },
  resources: { label: 'ทรัพยากร', prompts: ['ทรัพยากรไหนที่ธุรกิจยังขาดและควรเพิ่ม', 'ช่วยจัดสรรทรัพยากรให้มีประสิทธิภาพสูงสุด', 'คำขอเพิ่ม/ลดทรัพยากรนี้ควรอนุมัติไหม'], context: d => { const r = d.resources; const items = r?.items ?? []; const cost = items.reduce((s, x) => s + (x.unitCost ? x.unitCost * x.quantity : 0), 0); return `ทรัพยากร: ${items.length} รายการ, ต้นทุนรวม ~฿${cost.toLocaleString('en-US')}/เดือน, คำขอรออนุมัติ ${(r?.requests ?? []).filter(q => q.status === 'pending').length}`; } },
  privacy: { label: 'ตัวช่วย PDPA', prompts: ['ข้อมูลส่วนบุคคลอะไรที่ธุรกิจแบบนี้มักต้องเก็บ', 'วัตถุประสงค์การใช้ข้อมูลควรระบุอะไรบ้าง', 'ต้องเตรียมอะไรให้พร้อมตาม PDPA'], context: () => 'ผู้ใช้กำลังร่างประกาศความเป็นส่วนตัว/SOP ตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)' },
  compliance: { label: 'AI ตรวจเอกสาร ISO/มอก.', prompts: ['ISO 9001 ข้อ 9 การประเมินสมรรถนะ ต้องมีเอกสารอะไร', 'ปฏิบัติการแก้ไข (corrective action) ที่ดีต้องมีอะไรบ้าง', 'เตรียมตัวก่อน internal audit ต้องทำอะไร'], context: () => 'ผู้ใช้กำลังตรวจเอกสารเทียบข้อกำหนดมาตรฐาน ISO/มอก. เพื่อหา gap ก่อน audit' },
  knowledge: { label: 'คลังความรู้ ISO/PDPA', prompts: ['สรุปข้อกำหนด ISO 9001 ข้อ 4-10', 'สิทธิของเจ้าของข้อมูลตาม PDPA มีอะไรบ้าง', 'ฐานทางกฎหมายในการเก็บข้อมูลส่วนบุคคล'], context: () => 'ผู้ใช้กำลังค้นหา/ถาม-ตอบข้อกำหนด ISO 9001 / PDPA / มอก. จากคลังความรู้' },
  process: {
    label: 'ทะเบียนกระบวนการ + ตัววัด',
    prompts: ['ตัววัดนี้ควรมาจากความเสี่ยงข้อไหน', 'กระบวนการนี้ควรวัดอะไรถึงจะตอบข้อ 9.1 ได้', 'ยังขาดกระบวนการอะไรที่ข้อกำหนดยังไม่มีเจ้าของ'],
    context: (d) => {
      const r = d.processRegister;
      if (!r) return 'ผู้ใช้กำลังจะเริ่มทะเบียนกระบวนการ ยังไม่มีข้อมูล';
      const ms = r.processes.flatMap((p) => p.metrics);
      return `มาตรฐาน ${r.standard} · ${r.processes.length} กระบวนการ · ตัววัด ${ms.length} ตัว (ระบุที่มาแล้ว ${ms.filter((m) => m.whyFrom?.trim()).length})`;
    },
  },
  innovation: {
    label: 'นวัตกรรมของธุรกิจ',
    prompts: [
      'คอขวดนวัตกรรมของผมอยู่ขั้นไหน',
      'ไอเดียนี้ยังขาดองค์ประกอบข้อไหน',
      'ความรู้ที่หามาแล้วจะแปลงเข้างานประจำได้อย่างไร',
    ],
    /** 🔴 บริบทนี้พา **คอขวดที่วัดได้** เข้า prompt ด้วย — ไม่ใช่แค่ชื่อหน้า
     *  ⇒ AI ถูกห้ามเสนอไอเดียเพิ่มเมื่อคอขวดอยู่ขั้นอื่น ด้วยกฎชุดเดียวกับหน้าจอ */
    context: (d) => {
      const s0 = d.innovation;
      if (!s0 || s0.ideas.length === 0) {
        return 'ผู้ใช้ยังไม่มีไอเดียในระบบนวัตกรรม — ' + innovationBlock();
      }
      const v = innovationBottleneck(s0);
      return [
        `ไอเดีย ${s0.ideas.length} ข้อ · ปัญหาลูกค้าที่ยืนยันแล้ว ${s0.confirmedProblems} ข้อ · ` +
          `เกณฑ์การเลือก ${s0.selectionCriteria.length} ข้อ · แผนพาคนเปลี่ยน ${s0.changePlan ? 'มี' : 'ยังไม่มี'}`,
        v.stuckAt ? `คอขวด: ${v.stuckAt} — ${v.because}` : 'ยังไม่พบคอขวด',
        `ห้ามสรุป: ${v.mustNotConclude}`,
        v.moreIdeasHelps ? '' : '🔴 ห้ามเสนอไอเดียใหม่ — ให้พาไปทำสิ่งที่ควรทำต่อ',
        innovationBlock(),
      ].filter(Boolean).join('\n');
    },
  },
};

export default function AiAssist({ activePage, data }: Props) {
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [streamText, setStreamText] = useState('');
  const [result, setResult] = useState<{ summary: string; suggestions: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const info = PAGE_INFO[activePage];

  // (ก) ตัวจับเวลาระหว่าง AI ทำงาน — ให้ผู้ใช้เห็นว่ากำลังทำงานอยู่ ไม่ได้ค้าง
  useEffect(() => {
    if (!busy) return;
    setElapsed(0);
    const t0 = Date.now();
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 250);
    return () => window.clearInterval(id);
  }, [busy]);

  function cancel() {
    abortRef.current?.abort();
  }

  async function ask(text: string) {
    const q = text.trim();
    if (!q) return;
    if (!isSupabaseEnabled || !supabase) {
      setError('ตอนนี้อยู่ในโหมดทดลอง (Local) — ผู้ช่วย AI จะพร้อมช่วยเมื่อคุณเข้าสู่ระบบบนเว็บจริง 🙂');
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true); setError(null); setResult(null); setStreamText('');
    const params = { page: activePage, pageLabel: info.label, instruction: q, context: info.context(data) };
    try {
      trackAiCall();
      try {
        // (ข) ลอง streaming ก่อน — ข้อความทยอยขึ้นทีละส่วน
        const full = await streamAssist(params, (_chunk, f) => setStreamText(f), controller.signal);
        if (!full.trim()) throw new Error('empty_stream');
      } catch (streamErr) {
        if (controller.signal.aborted) throw streamErr;
        // fallback: ฟังก์ชันยังไม่รองรับ stream หรือมีปัญหา → เรียกแบบเดิม (มี timeout กันค้าง)
        const { data: res, error: fnErr } = await invokeFn('ai-assist', { body: params });
        if (fnErr) throw fnErr;
        setStreamText('');
        setResult({ summary: res?.summary ?? '', suggestions: res?.suggestions ?? [] });
      }
    } catch {
      if (!controller.signal.aborted) {
        setError('ผู้ช่วย AI ไม่ตอบในตอนนี้ 🙏 กรุณาลองใหม่อีกครั้งในอีกสักครู่');
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  return (
    <>
      <button className={`aia-fab${open ? ' open' : ''}`} onClick={() => setOpen(o => !o)} aria-label="AI Agent">
        <span className="aia-fab-spark">✦</span>
        <span className="aia-fab-label">AI Agent</span>
      </button>

      {open && (
        <div className="aia-panel">
          <div className="aia-head">
            <div>
              <div className="aia-title">✦ AI Agent</div>
              <div className="aia-sub">กำลังช่วย: {info.label}</div>
            </div>
            <button className="aia-close" onClick={() => setOpen(false)}>×</button>
          </div>

          <div className="aia-body">
            <div className="aia-chips">
              {info.prompts.map(p => (
                <button key={p} className="aia-chip" onClick={() => { setInstruction(p); ask(p); }} disabled={busy}>{p}</button>
              ))}
            </div>

            {busy && (
              <div className="aia-loading">
                <span>AI Agent กำลังคิด… {elapsed} วิ</span>
                <button type="button" className="aia-cancel" onClick={cancel}>ยกเลิก</button>
              </div>
            )}
            {streamText && (
              <div className="aia-result">
                <div className="aia-summary aia-stream">{streamText}{busy ? ' ▍' : ''}</div>
              </div>
            )}
            {error && <div className="aia-error">{error}</div>}
            {!streamText && result && (
              <div className="aia-result">
                {result.summary && <div className="aia-summary">{result.summary}</div>}
                <ul className="aia-suggestions">
                  {result.suggestions.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
            )}
            {!busy && !result && !error && !streamText && (
              <div className="aia-hint">พิมพ์สิ่งที่อยากให้ AI Agent ช่วยในขั้นตอนนี้ หรือเลือกคำสั่งลัดด้านบน</div>
            )}
          </div>

          <form className="aia-input" onSubmit={e => { e.preventDefault(); ask(instruction); }}>
            <input value={instruction} onChange={e => setInstruction(e.target.value)}
              placeholder={`ให้ AI ช่วยเรื่อง ${info.label}…`} disabled={busy} />
            <button type="submit" disabled={busy || !instruction.trim()}>ส่ง</button>
          </form>
        </div>
      )}
    </>
  );
}
