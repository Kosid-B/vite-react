import type { GChannelId } from './lib/growthEconomics';

/** ที่มาของผู้สมัคร (first-touch) — นิยามที่นี่เพราะใช้ทั้งฝั่งเบราว์เซอร์และฝั่ง Worker
 *  lib/attribution.ts re-export ต่อให้ โค้ดเดิมที่ import จากที่นั่นยังใช้ได้เหมือนเดิม */
export interface SignupSource { channel: GChannelId; source: string; medium: string; campaign: string }
export interface SignupRecord { at: string; channel: GChannelId }

export interface Stage {
  id: string;
  label: string;
  title: string;
  emotion: string;
  touch: string[];
  action: string[];
  pain: string[];
  opp: string[];
}

export interface Persona {
  name: string;
  role: string;
  initials: string;
  bg: string;
  tc: string;
  quote: string;
  pains?: string[];  // Pain Points — ปัญหา/ความเจ็บปวดที่ลูกค้าเจอ (Value Proposition Canvas)
  gains?: string[];  // Gain Points — สิ่งที่ลูกค้าอยากได้/ผลลัพธ์ที่ต้องการ
  goal: string[];
  fear: string[];
  search: string[];
  action: string[];
  // ── B2B (optional) — สำหรับ persona แบบองค์กร/buying committee ──
  committeeRole?: string;   // บทบาทในการตัดสินใจซื้อ เช่น Economic buyer / Technical / User / Champion
  firmographics?: string[]; // ข้อมูลองค์กร: ขนาดบริษัท · อุตสาหกรรม · งบ · โครงสร้างการอนุมัติ
}

/** ผลวิจัยตลาด + ขนาดตลาด ที่ "ยืนยันแล้ว" — เป็น gate ก่อนสร้าง Personas (research → sizing → personas)
 *  มีค่า savedAt = ผ่านขั้น research/sizing แล้ว · เก็บใน AppData.marketInsight */
export interface MarketInsight {
  savedAt: string;                 // ISO timestamp ที่ยืนยันผล
  mode: 'b2b' | 'b2c';             // ตลาดแบบไหน → กำหนดชนิด persona (buying committee vs ผู้บริโภค)
  segments: string[];              // กลุ่มเป้าหมายจาก BMC/research
  tam?: number; sam?: number; som?: number;
  oppScore?: number; oppLabel?: string;
  industry?: string;
}

export interface ContentCol {
  hd: string;
  color: string;
  items: string[];
}

export interface ContentMonth {
  label: string;
  goal: string;
  cols: ContentCol[];
}

export interface ActionTag {
  label: string;
  className: string;
}

export type ActionReviewOutcome = 'pending' | 'improved' | 'unchanged' | 'worsened';

export interface ActionReview {
  owner?: string;
  dueOn?: string;
  evidence?: string;
  closedOn?: string;
  outcome: ActionReviewOutcome;
  outcomeEvidence?: string;
}

export interface Action {
  review?: ActionReview;
  done: boolean;
  title: string;
  desc: string;
  priority: number;
  nb: string;
  nt: string;
  tags: ActionTag[];
}

export interface FunnelStage {
  stageId: string;
  leads: number;
  note: string;
}

export interface ROIStageCost {
  stageId: string;
  hours: number;
}

export interface ROIInput {
  avgDealValue: number;
  teamHourlyRate: number;
  monthlyRevenueTarget: number;
  stageCosts: ROIStageCost[];
}

export interface BMCData {
  partners: string[];
  activities: string[];
  value: string[];
  relationships: string[];
  segments: string[];
  resources: string[];
  channels: string[];
  costs: string[];
  revenue: string[];
}

/** ช่องใน Business Model Canvas (9 บล็อก) */
export type BmcBlockKey =
  | 'partners' | 'activities' | 'value' | 'relationships'
  | 'segments' | 'resources' | 'channels' | 'costs' | 'revenue';

/** ผลลัพธ์จริงที่ป้อนตามกระบวนการ BMC — ปิดลูป วางแผน → ลงมือ → วัดผล
 *  รองรับทั้ง KPI (เป้า→ผลจริง→สถานะ) และข้อความ + ลิงก์หลักฐาน */
export interface BmcOutcome {
  id: string;
  block: BmcBlockKey;      // ผูกกับช่อง BMC ไหน
  metric: string;          // ตัวชี้วัด เช่น "ลูกค้าใหม่", "รายได้/เดือน"
  target: number;          // เป้าหมาย
  actual: number;          // ผลจริง (ป้อนเอง)
  unit?: string;           // หน่วย เช่น ราย/บาท/ชิ้น
  note?: string;           // บันทึกข้อความ
  evidenceUrl?: string;    // ลิงก์หลักฐาน (แนบ)
  updatedAt: string;       // ISO
}

export interface BusinessModelData {
  bmc: BMCData;
  de24: Array<{ done: boolean; notes: string }>;
  de24Owners?: (string | null)[]; // agentId ของ C-level เจ้าของแต่ละ Phase (CEO มอบหมาย)
  outcomes?: BmcOutcome[];        // ผลลัพธ์จริงตามกระบวนการ BMC (Outcome Tracker)
}

/* ===== SIPOC — Process Management =====
 * เก็บใน AppData (workspace_state.data) เช่นเดียวกับข้อมูลธุรกิจอื่น
 * → sync Supabase อัตโนมัติ ไม่ต้องมีตารางแยก */
export interface SipocProcess {
  id: string;
  name: string;        // ชื่อกระบวนการ (ระบุจุดเริ่มต้น–จุดสิ้นสุด)
  goal: string;        // ขอบเขต/ผลลัพธ์ที่คาดหวังของกระบวนการ
  suppliers: string[]; // S — ผู้ส่งมอบปัจจัยนำเข้า
  inputs: string[];    // I — ปัจจัยนำเข้า (ทรัพยากร/ข้อมูล/วัตถุดิบ)
  process: string[];   // P — ขั้นตอนหลักเรียงลำดับ
  outputs: string[];   // O — ผลลัพธ์ (ผลิตภัณฑ์/บริการ)
  customers: string[]; // C — ผู้รับผลลัพธ์ (ภายใน/ภายนอก)
  ownerId?: string;    // agentId ผู้รับผิดชอบกระบวนการ (M-level)
  dataStore?: string[]; // การจัดเก็บข้อมูลของกระบวนการ — ออกแบบโดย M-level agent
  updatedAt: string;
}

/* ===== Autonomous AI Company (Paperclip-style) ===== */

export type AgentStatus = 'working' | 'idle' | 'waiting';

export interface Agent {
  id: string;
  role: string;        // เช่น CEO, CTO, CMO
  name: string;        // ชื่อเล่นของเอเจนต์
  avatar: string;      // emoji
  color: string;       // accent color
  mandate: string;     // หน้าที่/ขอบเขตงาน
  model: string;       // โมเดลสมอง (LLM) ที่ใช้
  status: AgentStatus;
  reportsTo: string | null; // id ของหัวหน้า (null = ขึ้นตรงต่อบอร์ด)
  jd?: string;             // Job Description ที่ AI สร้าง
  knowledgeBase?: string;  // คลังความรู้ของแผนก
}

/* ===== Product Roadmap ===== */
export type RoadmapQuarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';
export type RoadmapStatus = 'planned' | 'in_progress' | 'done' | 'cancelled';
export type RoadmapPriority = 'must' | 'should' | 'nice';

export interface RoadmapItem {
  id: string;
  title: string;
  description: string;
  quarter: RoadmapQuarter;
  year: number;
  status: RoadmapStatus;
  priority: RoadmapPriority;
  owner: string;
  aiOutput?: string;
}

// Kanban: ต้องทำ → กำลังทำ → ตรวจสอบ → เสร็จ (หรือ ถูกบล็อก)
export type TaskStatus = 'queued' | 'in_progress' | 'review' | 'done' | 'blocked';

export interface AgentTask {
  id: string;
  agentId: string;
  title: string;
  detail: string;
  status: TaskStatus;
  output?: string;           // ผลลัพธ์จาก AI Agent (หลังดำเนินงานจริง)
  executedAt?: string;       // เวลาที่ AI Agent ดำเนินงานสำเร็จ (ยังไม่ได้แปลว่าส่งมอบแล้ว)
  /** เวลาที่บอร์ดอนุมัติจนงาน "เสร็จจริง" — 🔴 คนละเวลากับ executedAt เสมอเมื่อคิวอนุมัติยาว
   *  ก่อนมีช่องนี้ รายงานรายสัปดาห์นับ "งานเสร็จสัปดาห์นี้" จาก executedAt
   *  ⇒ งานที่รออนุมัติเกิน 7 วัน จะไม่ถูกนับในสัปดาห์ไหนเลยตลอดกาล (ledger #66) */
  doneAt?: string;
  requiresApproval?: boolean; // ต้องได้รับการอนุมัติจากมนุษย์ก่อน heartbeat จะรัน
  useWebSearch?: boolean;    // เปิดใช้ Serper.dev (Google Search) เพื่อดึงข้อมูล real-time
  searchQuery?: string;      // custom search query (ถ้าไม่ระบุ ใช้ title + industry)
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface Approval {
  id: string;
  agentId: string;
  title: string;
  detail: string;
  impact: string;      // ผลกระทบ เช่น "งบ ฿15,000"
  status: ApprovalStatus;
}

export interface Integration {
  id: string;
  name: string;
  desc: string;
  icon: string;
  connected: boolean;
  apiKey: string;
}

export interface SkillPlanItem {
  agentId: string;
  role: string;
  skills: string[];    // skill IDs จาก SKILL_CATALOG หรือ customSkills
  process: string;     // กระบวนการหลักที่รับผิดชอบ
  kpi: string;         // KPI ที่วัดได้
}

export type CompetencyLevel = 0 | 1 | 2 | 3 | 4;
// 0=ไม่มี 1=Novice 2=Developing 3=Proficient 4=Expert

export interface CompetencySkill {
  skillId: string;
  level: CompetencyLevel;    // ระดับที่ต้องการ
  criteria: string;          // HRD กำหนดวิธีประเมิน
  assessMethod: string;      // Practical test / Portfolio / Interview / Observation
}

export interface RoleCompetency {
  agentId: string;
  role: string;
  competencies: CompetencySkill[];
}

export interface CustomSkill {
  id: string;
  name: string;
  desc: string;
  category: string;
  tier: 1 | 2 | 3;
  price: number;
  status: 'pending_hrd' | 'active' | 'rejected';
  hrdProcess?: string;   // HRD ออกแบบกระบวนการมาตรฐาน
  addedAt: string;
}

export interface AICompany {
  name: string;
  logoSvg?: string;      // โลโก้ SVG ที่บอร์ดเลือก (จาก CEO เสนอชื่อ+โลโก้ · companyIdentity.ts)
  goal: string;          // เป้าหมายหลัก (Mission) ที่บอร์ดตั้งไว้
  industry: string;
  running: boolean;      // ระบบอัตโนมัติกำลังทำงานอยู่หรือไม่
  heartbeatSec: number;  // รอบการตื่นของเอเจนต์ (วินาที) — เช่น 600 = ทุก 10 นาที
  autoHire: boolean;     // true = CEO จ้างเอเจนต์เองได้, false = ต้องให้บอร์ดอนุมัติ
  agents: Agent[];
  tasks: AgentTask[];
  approvals: Approval[];
  integrations: Integration[];
  purchasedSkills: string[];  // skill IDs ที่บริษัทซื้อแล้ว
  skillXP: number;            // XP สะสมจากการซื้อ Skill
  mission: string;            // Mission Statement ที่ CEO เสนอและบอร์ดอนุมัติ
  missionApproved: boolean;
  skillPlan: SkillPlanItem[]; // HRD กำหนด Skills + Process ต่อตำแหน่ง
  customSkills: CustomSkill[]; // Skills ที่ User เพิ่มเองผ่านกระบวนการ HRD
  competencyMap: RoleCompetency[]; // HRD กำหนด Competency Level ต่อตำแหน่ง
  toolOwners?: Record<string, string>; // toolId → agentId — C-level ที่ CEO มอบหมายให้ดูแลเครื่องมือแต่ละตัว
  productDesc?: string; // บอร์ดอธิบายผลิตภัณฑ์/บริการของบริษัท (ใช้ให้ CEO ร่าง BMC)
  productVp?: string;   // Value Proposition — คุณค่าหลัก (ทำก่อน BMC ตามหลัก MIT: ลูกค้าได้อะไร ลด pain เพิ่ม gain)
  productDbd?: string;  // หมวดผลิตภัณฑ์/บริการตาม DBD (TSIC) — ใช้จัดกลุ่มใน Marketplace และงานการตลาด
  bmcDraft?: { bmc: BMCData; note: string; proposedAt: string }; // ร่าง BMC จาก CEO รอบอร์ดอนุมัติ
}

/* ===== Billing / PromptPay ===== */

export type PlanId = 'free' | 'starter' | 'growth' | 'scale';
export type SubStatus = 'none' | 'trial' | 'pending_payment' | 'active' | 'past_due' | 'cancelled' | 'refunded';

// เป้าหมายเริ่มต้นที่ผู้ใช้เลือกใน GoalChooser (onboarding "เข้าง่าย + ลึกได้")
// โฟกัสวัตถุประสงค์จริงของ CEO AI Thailand = สร้าง & ทำธุรกิจ (PDPA/ISO = ฟีเจอร์เสริม ไม่ใช่พระเอก)
export type OnboardGoal = 'aicompany' | 'sell' | 'validate' | 'explore';
export type AudienceType = 'b2b' | 'b2c';   // ขายให้ธุรกิจ (B2B) หรือ ผู้บริโภคทั่วไป (B2C)

export type InvoiceStatus = 'paid' | 'pending' | 'failed' | 'partially_refunded' | 'refunded';

export interface Invoice {
  id: string;
  date: string;        // ISO วันที่ออกใบแจ้งหนี้
  plan: PlanId;
  amount: number;      // บาท (รวม VAT)
  status: InvoiceStatus;
  refundAmount?: number; // บาทที่ Stripe ยืนยันคืนสำเร็จ
}

export interface Subscription {
  plan: PlanId;
  status: SubStatus;
  promptpayId: string;        // เบอร์พร้อมเพย์ / เลขผู้เสียภาษีของร้านค้า
  autoRenew: boolean;         // ต่ออายุอัตโนมัติทุกรอบบิล
  currentPeriodEnd: string | null; // ISO วันครบรอบบิลถัดไป
  trialEndDate: string | null;     // ISO วันสิ้นสุดการทดลองใช้ 15 วัน
  invoices: Invoice[];        // ประวัติใบแจ้งหนี้
  billingCycle?: 'monthly' | 'yearly'; // รอบบิล — รายปีจ่าย ~10 เดือน (ลด churn)
  reminderSentFor?: string | null;     // currentPeriodEnd ที่ส่ง 'เตือนล่วงหน้าก่อนครบกำหนด' ไปแล้ว (กันเตือนซ้ำรายวัน)
  providerSubscriptionId?: string;     // id ฝั่งผู้ให้บริการ (Stripe) — ไม่มี = สั่งยกเลิกจริงไม่ได้
  // ปิดการต่ออายุแล้ว แต่ยังใช้แพ็กได้ถึง currentPeriodEnd (จ่ายรอบนี้ไปแล้ว)
  // 🔴 คนละอย่างกับ status 'cancelled' ซึ่งเป็น "จบแล้ว ดาวน์เกรดเป็น free แล้ว"
  cancelAtPeriodEnd?: boolean;
}

/* ===== VRIO Analysis ===== */

export interface VrioItem {
  id: string;
  resource: string;   // ทรัพยากร/ความสามารถ
  note: string;       // บริบท/เหตุผล
  v: boolean;         // Valuable — สร้างคุณค่า/ลดต้นทุนได้
  r: boolean;         // Rare — หายาก คู่แข่งน้อยรายมี
  i: boolean;         // Inimitable — ลอกเลียน/ทดแทนได้ยาก
  o: boolean;         // Organized — องค์กรพร้อมเก็บเกี่ยวคุณค่า
}

/* ===== Marketplace (จับคู่คู่ค้า + ค่าดำเนินการ 3%) ===== */

export interface MarketPartner {
  id: string;
  name: string;
  category: string;    // หมวดบริการ
  desc: string;
  rating: number;      // 0–5
  priceFrom: number;   // ราคาเริ่มต้น (บาท)
  location: string;    // จังหวัด
  verified: boolean;
}

export type DealStatus = 'matched' | 'negotiating' | 'closed' | 'cancelled';

export interface Deal {
  id: string;
  partnerId: string;
  title: string;
  amount: number;      // มูลค่าดีล (บาท)
  status: DealStatus;
}

export interface Marketplace {
  feePct: number;      // ค่าดำเนินการแพลตฟอร์ม (%)
  partners: MarketPartner[];
  deals: Deal[];
}

/* ===== Win Story Library ===== */
export type WinCategory = 'revenue' | 'retention' | 'growth' | 'transformation' | 'efficiency';

export interface WinMetric {
  label: string;
  before: string;
  after: string;
  change: string;
}

export interface WinStory {
  id: string;
  date: string;
  customerName: string;
  category: WinCategory;
  headlineMetric: string;
  situation: string;
  challenge: string;
  actions: string[];
  turningPoint: string;
  metrics: WinMetric[];
  timeline: string;
  quote: string;
  lessons: string[];
  whyItMatters: string;
  documentedBy: string;
}

/* ===== Case Study (Admin นำเข้าเอง — เก็บใน AppData ต่อ workspace) ===== */
export interface CaseStudyExample { label: string; prompt: string; api: string; }
export interface CaseStudyLesson { icon?: string; title?: string; body: string; }
export interface CaseStudy {
  id: string;
  title: string;
  lessons: CaseStudyLesson[];
  tag?: string;
  company?: string;
  industry?: string;
  origin?: string;
  result?: string;
  color?: string;
  keyLesson?: string;
  applyTo?: string[];
  examples?: CaseStudyExample[];
  imageUrl?: string; // รูปประกอบเคส (URL) — โชว์บนการ์ด + og/schema
  source?: 'form' | 'json' | 'notebooklm' | string; // ช่องทางที่นำเข้า
  createdAt?: string;
}

/* ===== Feedback Analysis ===== */
export type FeedbackSentiment = 'positive' | 'neutral' | 'negative';
export type FeedbackSource = 'survey' | 'review' | 'support' | 'social' | 'email';

export interface FeedbackEntry {
  id: string;
  date: string;
  source: FeedbackSource;
  sentiment: FeedbackSentiment;
  theme: string;
  content: string;
  rating?: number;
}

export interface FeedbackTheme {
  id: string;
  name: string;
  impact: number;
  effort: number;
}

export interface FeedbackAnalysis {
  period: string;
  themes: FeedbackTheme[];
  entries: FeedbackEntry[];
}

/* ===== Marketing Strategy ===== */
export type MarketingChannelType = 'seo' | 'sem' | 'social' | 'email' | 'referral' | 'content' | 'event' | 'partner';

export interface MarketingChannel {
  id: string;
  name: string;
  type: MarketingChannelType;
  budget: number;
  leadsPerMonth: number;
  cpl: number;
  convRate: number;
  active: boolean;
  notes: string;
}

export type MarketingCampaignStatus = 'planned' | 'active' | 'done' | 'paused';

export interface MarketingCampaign {
  id: string;
  name: string;
  channelId: string;
  budget: number;
  startDate: string;
  endDate: string;
  goal: string;
  kpiTarget: string;
  status: MarketingCampaignStatus;
  result: string;
}

export interface MarketingGoal {
  id: string;
  metric: string;
  current: number;
  target: number;
  unit: string;
}

export interface MarketingStrategy {
  monthlyBudget: number;
  targetLeads: number;
  targetCAC: number;
  channels: MarketingChannel[];
  campaigns: MarketingCampaign[];
  goals: MarketingGoal[];
}

/* ===== ISO 9001:2015 QMS ===== */
export type ISOStatus = 'green' | 'amber' | 'red' | 'na';

export interface ISOClauseCheck {
  id: string;        // e.g. "4.1"
  title: string;
  status: ISOStatus;
  evidence: string;  // หลักฐาน/เอกสารที่อ้างอิง
  notes: string;
}

export interface Nonconformity {
  id: string;
  date: string;
  clause: string;    // เช่น "8.7"
  description: string;
  severity: 'major' | 'minor' | 'observation';
  rootCause: string;
  status: 'open' | 'in_progress' | 'closed';
  closedDate?: string;
}

export interface ISODocument {
  id: string;
  docNo: string;
  title: string;
  clause: string;
  revision: string;
  effectiveDate: string;
  owner: string;
}

export interface InternalAudit {
  id: string;
  plannedDate: string;
  scope: string;       // ขอบเขตของการตรวจ
  auditor: string;
  status: 'planned' | 'completed' | 'overdue';
  findings: string;    // สรุปผลการตรวจ
}

export interface ISO9001Data {
  enabled: boolean;
  tier: 'basic' | 'certified'; // basic=กำลังเตรียม, certified=ได้รับรองแล้ว
  certBody: string;     // หน่วยงานรับรอง เช่น "SGS", "Bureau Veritas"
  certExpiry: string;   // วันหมดอายุใบรับรอง ISO
  scope: string;        // ขอบเขตระบบ QMS
  clauses: ISOClauseCheck[];
  nonconformities: Nonconformity[];
  documents: ISODocument[];
  audits: InternalAudit[];
  nextAuditDate: string;
  qualityPolicy: string;
  qualityObjectives: string[];
  // Multi-standard: มาตรฐานที่กำลังดู + สถานะ clause แยกต่อมาตรฐาน (iso9001 ใช้ clauses ด้านบน)
  activeStandard?: 'iso9001' | 'iso14001' | 'iso45001' | 'iso22301';
  byStandard?: Partial<Record<'iso14001' | 'iso45001' | 'iso22301', ISOClauseCheck[]>>;
}

/** สิทธิ์ Founding Member — โปรฯ "1,000 คนแรก" สมัคร Starter → ได้สิทธิ์ระดับ Growth
 *  100 คนแรก = ตลอดชีพ · ที่เหลือ = 12 เดือน (lib/founding.ts) */
export interface FoundingMember {
  seq: number;            // ลำดับที่ได้ (1..1000) จาก server (atomic)
  claimedAt: string;      // ISO วันที่รับสิทธิ์
  lifetime: boolean;      // true = 100 คนแรก (สิทธิ์ตลอดชีพ)
  premiumUntil?: string;  // ISO วันหมดสิทธิ์ (เฉพาะ non-lifetime)
}

export interface AppData {
  /** revision monotonic (นับทุกครั้งที่แก้ข้อมูล) — ใช้กัน cloud เก่าทับ local ใหม่ตอน sync
   *  undefined = ข้อมูลเก่าก่อนมีระบบ rev (ถือว่า rev 0) */
  rev?: number;
  stages: Stage[];
  personas: Persona[];
  /** ผลวิจัยตลาด+ขนาดตลาดที่ยืนยันแล้ว (gate ก่อนทำ Personas) — undefined = ยังไม่ทำ */
  marketInsight?: MarketInsight;
  contentPlan: ContentMonth[];
  actions: Action[];
  funnel: FunnelStage[];
  funnelSource?: 'seed' | 'real';   // seed = ตัวอย่าง · real = ผู้ใช้กรอก/เชื่อม GA4 จริง
  funnelSyncedAt?: string;           // วันที่อัปเดตข้อมูล funnel จริงล่าสุด
  ahaDismissed?: boolean;            // ผู้ใช้ปิดการ์ด "Aha ใน 5 นาที" แล้ว
  roi: ROIInput;
  businessModel: BusinessModelData;
  aiCompany: AICompany;
  subscription: Subscription;
  vrio: VrioItem[];
  marketplace: Marketplace;
  roadmap: RoadmapItem[];
  winStories: WinStory[];
  caseStudies?: CaseStudy[]; // Case Study ที่แอดมินนำเข้าเอง (แสดงต่อท้ายชุด built-in ในหน้า Case Studies)
  marketing: MarketingStrategy;
  /** คลังเนื้อหาพร้อมสถานะอนุมัติ */
  contentLibrary?: import('./lib/contentLibrary').ContentItem[];
  /** ตัวเลขช่องทางที่ผู้ใช้นำเข้าเอง */
  channelMetrics?: import('./lib/channelMetrics').MetricRecord[];
  feedback: FeedbackAnalysis;
  gtmAuditChecks?: boolean[];
  iso9001?: ISO9001Data;
  factory?: FactoryData;
  sipoc?: SipocProcess[];
  visitedMarket?: boolean; // เข้าหน้าตลาด/หน้าร้านแล้ว — ใช้ติ๊ก Quest "เข้าตลาดธุรกิจ"
  visitedPages?: PageId[]; // หน้าที่เคยเปิดแล้ว — ใช้ติ๊กความคืบหน้าใน Journey Guide (ตัวนำทาง gamification)
  journeyHidden?: boolean;  // ผู้ใช้ซ่อนตัวนำทาง Journey Guide
  finance?: FinanceEntry[]; // รายรับ-รายจ่ายที่กรอกเอง — ขับเศรษฐกิจเมืองบริษัท (SIM)
  // บันทึกผลการดำเนินงานรายวัน/สัปดาห์ (ตัวชี้วัดออกแบบจาก BMC + ประเภทธุรกิจ · lib/opsMetrics.ts)
  opsData?: { entries: { date: string; values: Record<string, number> }[] };
  // ===== รางวัลจากเกมเมืองบริษัท (SIM) =====
  claimedRewards?: string[];              // id รางวัลที่รับแล้ว
  coupon?: { pct: number; reason: string }; // ส่วนลดค่าแพ็กเกจล่าสุด (เก็บ % สูงสุด)
  foundingMember?: FoundingMember;        // สิทธิ์ Founding Member (โปรฯ 1,000 คนแรก) — undefined = ยังไม่ได้รับ
  featuredVoucherDays?: number;           // สิทธิ์ดันร้านขึ้น "แนะนำ" สะสม (วัน)
  cityUnlocks?: string[];                 // ของปลดล็อกในเกม (cosmetic)
  streak?: { count: number; lastDay: string }; // ส่วนต่อเนื่องรายวัน (ทำงานจริงในแอป)
  proMode?: boolean;                      // โหมดโปร — ซ่อนองค์ประกอบเกมบน Dashboard
  appliedPaymentIds?: string[];           // id ของ payment_submissions ที่เปิดใช้งานแพ็กแล้ว (กันเปิดซ้ำ) — PLG: เปิดทันทีที่อัปสลิป
  revokedPaymentIds?: string[];           // id ของสลิปที่แอดมินตรวจย้อนหลังแล้วตีกลับ (สลิปปลอม/ไม่ตรง) → client ถอนแพ็กเอง
  // ===== Onboarding: เลือกเป้าหมาย (เข้าง่าย + ลึกได้) =====
  audienceType?: AudienceType;            // ขายให้ใคร: B2B/B2C — เลือกตั้งแต่ขั้นแรก กัน Persona สับสน (null = ยังไม่เลือก)
  onboardGoal?: OnboardGoal;              // เป้าหมายที่ผู้ใช้เลือกตอนเริ่ม (null/undefined = ยังไม่เลือก → โชว์ GoalChooser)
  focusDismissed?: boolean;               // ปลดล็อกเมนูทั้งหมดแล้ว (เลิกโหมดโฟกัส) — true = โชว์ nav ครบ
  // CMO วิเคราะห์ตลาด+กลุ่มลูกค้า (Segmentation) รายสัปดาห์ทุกวันศุกร์ (ดึงข้อมูลตลาดจริง)
  cmoMarket?: { analysis: string; webUsed: boolean; updatedAt: string; weekTag: string };
  // C-Level ทุกตำแหน่งวิเคราะห์ + รายงานผลต่อ CEO ทุกวันศุกร์
  cLevelReports?: { weekTag: string; items: { agentId: string; role: string; name: string; color?: string; analysis: string; at: string }[] };
  // CMO หาข้อมูลตลาดไทย (ประชากร/Gen/พื้นที่) → กลยุทธ์เสนอ CEO พิจารณาเสนอบอร์ด
  cmoInsight?: { analysis: string; webUsed: boolean; updatedAt: string; weekTag: string };
  // CMO ตั้งทีมขาย (Sales) → แผนดำเนินงานทีมขายจาก pipeline จริง
  cmoSales?: { plan: string; webUsed: boolean; updatedAt: string };
  // CMO สร้าง Personal Brand ของบริษัท (persona/voice/pillars/ช่องทาง) — ปรับด้วย agent
  cmoBrand?: { kit: string; webUsed: boolean; updatedAt: string };
  // CMO พิสูจน์ไอเดียก่อนลงทุนสร้าง (VRIO/JTBD/TAM-SAM-SOM/Kill-Pivot) → GO/PIVOT/KILL
  cmoValidation?: { idea: string; report: string; verdict: 'go' | 'pivot' | 'kill' | ''; webUsed: boolean; updatedAt: string };
  // Pulse & A/B — วัด "อะไรทำให้อยากใช้งานต่อ" แบบโปร่งใส (opt-in, ไม่ระบุตัวตน) — ดู lib/experiments.ts
  experiments?: import('./lib/experiments').ExperimentsState;
  // ห้องบอร์ด — CEO เสนอวาระ → บอร์ด/User อนุมัติ + สะสมทักษะบริหาร/การตลาด — ดู lib/boardRoom.ts
  boardRoom?: import('./lib/boardRoom').BoardRoomState;
  // บริหารทรัพยากรธุรกิจ — รายการ+จำนวน · C-Level ดูแล/ขอเพิ่ม-ลด · CEO อนุมัติ — ดู lib/resources.ts
  resources?: import('./lib/resources').ResourcesState;

  // ทะเบียนกระบวนการ + ตัววัด (ขั้นที่ 1 ของ "SaaS แทนเอกสาร ISO") — ดู lib/processRegister.ts
  processRegister?: import('./lib/processRegister').ProcessRegisterData;
  // นวัตกรรมของธุรกิจ (กรอบ ENT501: Search → Select → Implement → Learn) — ดู lib/innovationEngine.ts
  innovation?: import('./lib/innovationEngine').InnovationState;

  /* ผลลัพธ์จริง + บทเรียนของวงจรคุณค่า (ขา decision → outcome → learning → playbook)
   * ⚠️ คนละชุดกับ `businessModel.outcomes` (BmcOutcome) ที่ผูกกับช่อง BMC และไม่มีค่าก่อนลงมือ
   *    ⇒ BmcOutcome นับเป็น "ผลลัพธ์" ได้ แต่ขึ้นเป็น validated ไม่ได้ (ไม่มี baseline/nextTime)
   * ดู lib/outcomeLog.ts + ADR-0021 */
  outcomeLog?: import('./lib/outcomeLog').OutcomeLogState;
  // 3 แรงขับที่ทำให้ลูกค้ายอมจ่าย (ขจัดความทุกข์/สะดวก/อารมณ์) — ดู lib/buyingTriggers.ts
  buyingTriggers?: import('./lib/buyingTriggers').BuyingTriggersState;
  // Growth unit economics (admin): LTV/CAC/COCA/ROI รายสัปดาห์ต่อช่องทาง (กรอกมือ) — ดู lib/growthEconomics.ts
  growthEco?: import('./lib/growthEconomics').GrowthEcoState;
  // Attribution: ช่องทางที่มา + วันสมัคร (first-touch) — ใช้รวมยอดสมัครจริงต่อช่องทางใน Growth Dashboard
  // ⚠️ นิยามอยู่ที่ไฟล์นี้ (ไม่ใช่ lib/attribution) โดยตั้งใจ — attribution.ts ใช้ localStorage
  //    ถ้าอ้างจากที่นั่น โค้ดฝั่ง Worker (ที่ไม่มี localStorage) จะลาก type จากไฟล์เบราว์เซอร์เข้ามาด้วย
  signupSource?: SignupSource;
  signupAt?: string;  // yyyy-mm-dd (stamp ครั้งเดียวตอน migrate ถ้ายังไม่มี)
  retentionNudgeSeen?: string; // yyyy-mm-dd วันที่โชว์การ์ด "กลับมาทำต่อ" ล่าสุด (กันโชว์ซ้ำ/วัน)
}

/* ===== การเงินธุรกิจ (ขับเมืองบริษัท) ===== */
export interface FinanceEntry {
  id: string;
  label: string;
  amount: number;                 // บาท (จำนวนบวก)
  kind: 'revenue' | 'expense';
  date: string;                   // yyyy-mm-dd
  recurring?: boolean;            // รายการรายเดือนซ้ำ
}

export type PageId = 'dashboard' | 'journey' | 'funnel' | 'roi' | 'personas' | 'content' | 'actions' | 'aisearch' | 'bmc' | 'aicompany' | 'billing' | 'vrio' | 'market' | 'team' | 'admin' | 'roadmap' | 'marketing' | 'iso9001' | 'cases' | 'analytics' | 'factory' | 'sipoc' | 'storefront' | 'trade' | 'city' | 'citytrade' | 'citylevelup' | 'pulse' | 'boardroom' | 'resources' | 'privacy' | 'compliance' | 'knowledge' | 'trustcontent' | 'process' | 'innovation';

/* ===== Factory / โรงงานอัจฉริยะ ===== */
export type MachineStatus = 'running' | 'idle' | 'maintenance' | 'breakdown';
export type WorkOrderStatus = 'planned' | 'in_progress' | 'done' | 'on_hold';

export interface FactoryMachine {
  id: string;
  name: string;
  line: string;
  status: MachineStatus;
  oee: number;
  plannedTime: number;    // minutes/shift
  downtime: number;       // minutes actual downtime
  idealCycleTime: number; // minutes per unit (ideal)
  lastMaintenance: string | null;
  nextMaintenance: string | null;
}

export interface WorkOrder {
  id: string;
  product: string;
  targetQty: number;
  actualQty: number;
  defectQty: number;
  status: WorkOrderStatus;
  dueDate: string;
  machineId: string;
  shift: 1 | 2 | 3;
  note: string;
}

export interface MudaEntry {
  type: string;
  typeEn: string;
  description: string;
  fix: string;
  level: 'low' | 'medium' | 'high';
  note: string;
}

export interface FiveSCheck {
  id: string;
  s: 1 | 2 | 3 | 4 | 5;
  text: string;
  checked: boolean;
}

export interface KaizenItem {
  id: string;
  title: string;
  proposer: string;
  type: 'quality' | 'cost' | 'safety' | 'delivery' | 'morale';
  status: 'idea' | 'doing' | 'done';
  result: string;
}

export type TPMPillarStatus = 'not_started' | 'planning' | 'implementing' | 'sustaining';

export interface TPMPillar {
  id: string;
  pillar: number;
  name: string;
  nameEn: string;
  description: string;
  score: number;
  status: TPMPillarStatus;
  notes: string;
}

export interface InventoryLot {
  id: string;
  lotNo: string;          // เลขล็อต / Batch No.
  receivedDate: string;   // วันรับเข้าคลัง (ISO date)
  mfgDate: string;        // วันผลิต (ISO date)
  expDate: string | null; // วันหมดอายุ (ISO date) — null = ไม่มีวันหมดอายุ
  qty: number;            // จำนวนในล็อตนี้
}

export interface InventoryItem {
  id: string;
  name: string;
  sku: string;            // รหัสสินค้า / วัตถุดิบ
  category: 'raw' | 'wip' | 'finished' | 'spare';
  unit: string;
  minQty: number;         // Safety Stock ขั้นต่ำ
  maxQty: number;         // Max Stock
  location: string;
  supplier: string;       // ซัพพลายเออร์
  costPerUnit: number;    // ราคาต่อหน่วย (บาท)
  lots: InventoryLot[];   // ล็อตสินค้า — เรียงตาม FEFO
}

export interface FactoryData {
  name: string;
  type: string;
  location: string;
  capacityPerDay: number;
  shifts: number;
  machines: FactoryMachine[];
  workOrders: WorkOrder[];
  kpi: { targetOEE: number; targetDefectRate: number; targetOnTimeDelivery: number; };
  mudaLog: MudaEntry[];
  fiveS: FiveSCheck[];
  kaizen: KaizenItem[];
  taktDemand: number;
  tpm: TPMPillar[];
  inventory: InventoryItem[];
}
