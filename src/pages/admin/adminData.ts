// ===== Admin.tsx — static data & type definitions (แยกออกมาเพื่อลดขนาดไฟล์ component) =====
// ย้ายมาจาก Admin.tsx โดยไม่แก้เนื้อหา (pure data, ไม่มี logic) — พฤติกรรมเหมือนเดิมทุกประการ
import type { WinStory, WinCategory, FeedbackSource, FeedbackSentiment } from '../../types';

// ---- Pricing & Cost Reference (mirrors Billing.tsx) ----
export const PLAN_LIST = [
  { id: 'growth', name: 'Growth', price: 1490, cost: 1190, apiCalls: 1000 },
  { id: 'scale',  name: 'Scale',  price: 5900, cost: 4650, apiCalls: 5000 },
];

export interface Competitor {
  name: string; priceTHB: number; model: string;
  focus: string; position: 'budget' | 'mid' | 'premium'; local: boolean;
}
export const COMPETITORS: Competitor[] = [
  { name: 'Make (Core)',        priceTHB:  576, model: '฿576/เดือน',       focus: 'Automation workflows (no-code)',  position: 'budget',  local: false },
  { name: 'Zapier (Teams)',     priceTHB: 1764, model: '฿1,764/เดือน',     focus: 'Automation integrations',        position: 'mid',     local: false },
  { name: 'Monday.com AI',     priceTHB: 1296, model: '฿432/user × 3',    focus: 'Project management + AI',        position: 'mid',     local: false },
  { name: 'Notion AI (Teams)', priceTHB: 1728, model: '฿576/user × 3',    focus: 'Knowledge base + AI writing',    position: 'mid',     local: false },
  { name: 'Custom GPT Teams',  priceTHB: 2700, model: '฿900/user × 3',    focus: 'AI assistant (OpenAI)',          position: 'premium', local: false },
  { name: 'CEO AI Thailand',   priceTHB: 1490, model: '฿1,490/เดือน flat', focus: 'AI Company builder (Thai SME)', position: 'mid',     local: true  },
];

// Price sensitivity for Growth plan
export const GROWTH_COST = 1190;
export const SENSITIVITY = [999, 1290, 1490, 1790, 1990].map(p => ({
  price: p,
  profit: p - GROWTH_COST,
  marginPct: ((p - GROWTH_COST) / p) * 100,
  subsFor100k: Math.ceil(100000 / p),
  isCurrent: p === 1490,
}));

export const RECS = [
  { icon: '✅', title: 'ราคา Growth ฿1,490 อยู่ในจุดหวาน', body: 'Mid-market positioning — ต่ำกว่า Notion AI Teams (฿1,728) และ Custom GPT Teams (฿2,700) แต่สูงกว่า Make (฿576) ที่ไม่มี AI Agent ฝังอยู่ Margin 20.1% ยั่งยืนในระยะเติบโต' },
  { icon: '📅', title: 'เพิ่ม Annual Plan ลด Churn', body: 'Growth Annual ฿14,900/ปี (= ฿1,242/เดือน, ส่วนลด 17%) และ Scale Annual ฿56,400/ปี — เพิ่ม cash flow ล่วงหน้าและลด monthly churn ได้ ~30%' },
  { icon: '➕', title: 'Top-up AI calls Add-on', body: 'Growth plan เพิ่ม Top-up ฿590 ต่อ 500 calls เพิ่มเติม (Margin ~37%) — usage-based revenue ที่ไม่บังคับ upgrade สร้าง NRR สูงขึ้นโดยอัตโนมัติ' },
  { icon: '💰', title: 'Scale ยังราคาต่ำเกินไป', body: 'ลูกค้า Scale (multi-company + 5,000 calls + API) มีมูลค่าสูงมาก Enterprise alternatives เริ่มที่ $200+/month ปรับ Scale เป็น ฿6,500-7,500 พร้อมเพิ่ม SLA 99.9% + dedicated support' },
  { icon: '⚠️', title: 'Van Westendorp Warning Zones', body: 'ราคาใต้ ฿800: ลูกค้า SME ตั้งคำถามเรื่องคุณภาพ / สูงกว่า ฿3,000 สำหรับ Growth: เจอ resistance ในตลาดไทย / จุดหวานที่ได้รับการทดสอบ: ฿1,290–฿1,790' },
];

// ---- Salesforce CRM Integration config ----
export type SfSyncStatus = 'not_connected' | 'connected' | 'syncing' | 'error';
export type SfSyncDirection = 'sf_to_app' | 'app_to_sf' | 'bidirectional';

export interface SfObjectMap {
  sfObject: string;
  sfLabel: string;
  appEntity: string;
  appLabel: string;
  direction: SfSyncDirection;
  enabled: boolean;
  fields: { sfField: string; sfLabel: string; appField: string; appLabel: string }[];
}

export const SF_OBJECT_MAPS: SfObjectMap[] = [
  {
    sfObject: 'Lead',     sfLabel: 'Lead',
    appEntity: 'personas', appLabel: 'Persona',
    direction: 'sf_to_app', enabled: true,
    fields: [
      { sfField: 'FirstName + LastName', sfLabel: 'ชื่อ-นามสกุล', appField: 'name',  appLabel: 'ชื่อ Persona' },
      { sfField: 'Title',               sfLabel: 'ตำแหน่ง',      appField: 'role',  appLabel: 'บทบาท' },
      { sfField: 'Description',         sfLabel: 'คำอธิบาย',     appField: 'quote', appLabel: 'Quote' },
    ],
  },
  {
    sfObject: 'Opportunity', sfLabel: 'Opportunity',
    appEntity: 'funnel',     appLabel: 'Funnel Stage',
    direction: 'sf_to_app', enabled: true,
    fields: [
      { sfField: 'StageName',    sfLabel: 'Stage',         appField: 'stageId', appLabel: 'Stage ID' },
      { sfField: 'Amount',       sfLabel: 'มูลค่าดีล',     appField: 'leads',   appLabel: 'จำนวน Leads' },
      { sfField: 'Description',  sfLabel: 'คำอธิบาย',     appField: 'note',    appLabel: 'Note' },
    ],
  },
  {
    sfObject: 'Account', sfLabel: 'Account',
    appEntity: 'marketplace', appLabel: 'Partner',
    direction: 'bidirectional', enabled: false,
    fields: [
      { sfField: 'Name',        sfLabel: 'บริษัท',   appField: 'name',     appLabel: 'ชื่อคู่ค้า' },
      { sfField: 'Industry',    sfLabel: 'อุตสาหกรรม', appField: 'category', appLabel: 'หมวดหมู่' },
      { sfField: 'Description', sfLabel: 'รายละเอียด', appField: 'desc',     appLabel: 'คำอธิบาย' },
    ],
  },
  {
    sfObject: 'Task', sfLabel: 'Task (Activity)',
    appEntity: 'actions', appLabel: 'Priority Action',
    direction: 'bidirectional', enabled: false,
    fields: [
      { sfField: 'Subject',     sfLabel: 'หัวข้อ',    appField: 'title', appLabel: 'Title' },
      { sfField: 'Description', sfLabel: 'รายละเอียด', appField: 'desc',  appLabel: 'Description' },
      { sfField: 'Status',      sfLabel: 'สถานะ',     appField: 'done',  appLabel: 'Done?' },
    ],
  },
];

export const SF_SYNC_LOGS = [
  { at: '2026-06-27 09:12', object: 'Lead',        dir: 'SF → App', count: 12, status: 'ok'    as const, msg: 'Synced 12 Leads → Personas' },
  { at: '2026-06-26 18:00', object: 'Opportunity', dir: 'SF → App', count: 8,  status: 'ok'    as const, msg: 'Updated 8 Funnel stages from Opportunity pipeline' },
  { at: '2026-06-26 09:00', object: 'Lead',        dir: 'SF → App', count: 0,  status: 'warn'  as const, msg: 'No new Leads since last sync' },
  { at: '2026-06-25 14:30', object: 'Account',     dir: '—',        count: 0,  status: 'error' as const, msg: 'Object disabled — skipped' },
];

export const SF_SOQL_EXAMPLES = [
  { label: 'Leads ใหม่ใน 30 วัน',   soql: "SELECT Id, FirstName, LastName, Title, Description FROM Lead WHERE CreatedDate = LAST_N_DAYS:30 ORDER BY CreatedDate DESC LIMIT 200" },
  { label: 'Open Opportunities',     soql: "SELECT Id, Name, StageName, Amount, Description FROM Opportunity WHERE IsClosed = false AND OwnerId IN :teamIds ORDER BY CloseDate ASC LIMIT 200" },
  { label: 'Active Accounts',        soql: "SELECT Id, Name, Industry, Description, Rating FROM Account WHERE Type = 'Partner' AND Rating IN ('Hot','Warm') ORDER BY Name LIMIT 200" },
  { label: 'Open Tasks (Activities)', soql: "SELECT Id, Subject, Status, Description, OwnerId FROM Task WHERE IsClosed = false AND ActivityDate >= TODAY ORDER BY ActivityDate ASC LIMIT 200" },
];

// ---- Customer Persona (Admin-level rich data) ----
export interface RichPersona {
  id: string;
  emoji: string;
  color: string;
  name: string;
  age: string;
  role: string;
  income: string;
  location: string;
  education: string;
  tech: 'ต่ำ' | 'กลาง' | 'สูง';
  plan: 'growth' | 'scale';
  portrait: string;
  values: string[];
  aspirations: string[];
  frustrations: string[];
  identity: string;
  budget: string;
  researchStyle: string;
  decisionSpeed: string;
  objections: string[];
  trigger: string;
  onlineHangouts: string[];
  offlineHangouts: string[];
  influencers: string[];
  messagingTone: string;
  attractWords: string[];
  repelWords: string[];
  keyMessage: string;
  dayInLife: string;
  voc: string[];
  validationChecks: { label: string; ok: boolean }[];
}

export const CX_PERSONAS: RichPersona[] = [
  {
    id: 'somchai',
    emoji: '👔',
    color: 'var(--accent)',
    name: 'สมชาย ปัญญาดี',
    age: '38–52 ปี',
    role: 'เจ้าของ SME / กรรมการผู้จัดการ',
    income: '฿150,000–฿500,000/เดือน (บริษัทรายได้ ฿5–50M/ปี)',
    location: 'กรุงเทพ, เชียงใหม่, ขอนแก่น, ระยอง',
    education: 'ปริญญาตรี–โท (บริหาร / วิศวกรรม)',
    tech: 'กลาง',
    plan: 'growth',
    portrait: 'สมชายบริหารธุรกิจครอบครัวต่อจากรุ่นพ่อ หรือสร้างธุรกิจเองมา 10+ ปี มีพนักงาน 15–80 คน ทำงาน 10 ชั่วโมง/วัน รู้สึกว่าทุกอย่างขึ้นอยู่กับตัวเองคนเดียว และกำลังมองหาวิธี "ทำให้ระบบทำงานแทน" โดยไม่ต้องจ้างที่ปรึกษาแพงๆ',
    values: ['ความยั่งยืนของธุรกิจ', 'ความภูมิใจในผลงาน', 'อิสรภาพทางการเงิน', 'ความเป็นนายตัวเอง', 'ครอบครัวและมรดกทางธุรกิจ'],
    aspirations: ['ธุรกิจโตได้โดยไม่ต้องคุมเองทุกอย่าง', 'มีระบบ AI ทำงานแทนทีมส่วนหนึ่ง', 'ขยายไปต่างประเทศหรือ franchise ใน 3 ปี'],
    frustrations: ['ไม่มีเวลาวางแผนกลยุทธ์ — ติดอยู่กับงานประจำวัน', 'ที่ปรึกษาแพง ฿50,000+/ครั้ง แต่ได้แค่ Powerpoint', 'ไม่รู้จะใช้ AI ยังไงในบริบทธุรกิจไทย', 'ทีมขาดทักษะ ต้องสอนใหม่ตลอด', 'ข้อมูลลูกค้ากระจัดกระจาย ไม่มีภาพรวม'],
    identity: '"ฉันเป็นคนที่สร้างธุรกิจมากับมือ ไม่ใช่แค่นั่งอ่าน MBA textbook"',
    budget: '฿1,000–฿3,000/เดือน สำหรับ SaaS tools — ตัดสินใจง่ายถ้าเห็น ROI ชัดเจน',
    researchStyle: 'Google → YouTube review → ถามเพื่อนในกลุ่ม LINE ธุรกิจ → ทดลองฟรี → ซื้อ',
    decisionSpeed: 'Considered — ใช้เวลา 1–3 สัปดาห์ หลังทดลองใช้',
    objections: ['"ฉันไม่ค่อยถนัด AI เลย จะใช้ได้จริงไหม?"', '"ต้องสอนทีมงานด้วยไหม ยุ่งมาก"', '"มีระบบคล้ายๆ กันฟรีบน ChatGPT อยู่แล้ว"'],
    trigger: 'เพิ่งเสียดีลใหญ่เพราะไม่มีข้อมูลลูกค้า / เห็นคู่แข่งโตเร็วกว่า / ที่ปรึกษายื่นบิลแพงแล้วรู้สึกเสียเงินเปล่า',
    onlineHangouts: ['Facebook Group "เจ้าของธุรกิจไทย"', 'YouTube: บิสสิเนส+ / Aom Money', 'LINE OA ธุรกิจ', 'Clubhouse/Podcast ธุรกิจไทย'],
    offlineHangouts: ['งาน SMEX / DITP / หอการค้า', 'สัมมนา ThaiFranchise / SET', 'กลุ่ม BNI'],
    influencers: ['เสี่ยโป้ (เพจธุรกิจ)', 'Dr. Danai / Jiab ADGES', 'ไอดอลที่เห็นแล้วรวยจาก business systemization'],
    messagingTone: 'ตรงไปตรงมา + ผลลัพธ์เป็นตัวเลข — ไม่ต้องการ buzzword ภาษาอังกฤษมากเกินไป',
    attractWords: ['ระบบ', 'อัตโนมัติ', 'ไม่ต้องจ้างที่ปรึกษา', 'ภาษาไทย', 'ทดลองฟรี', 'ROI', 'เวลาที่ประหยัดได้'],
    repelWords: ['disruption', 'AI-powered ecosystem', 'synergy', 'pivot', 'ซับซ้อน', 'ต้องเขียนโค้ด'],
    keyMessage: '"วางแผนธุรกิจแบบมืออาชีพ ด้วย AI ที่เข้าใจ SME ไทย — ไม่ต้องจ้างที่ปรึกษา ฿50,000"',
    dayInLife: 'ตื่น 06:30 ตรวจ LINE ทีม → ประชุมลูกค้า 09:00 → ตรวจยอดขาย 12:00 → แก้ไฟ PM ชั่วโมง → ตกเย็นนึกว่า "น่าจะมีระบบดีกว่านี้" → กลับบ้าน scroll Facebook เจอ ad CEO AI → คลิกดู video → ลง trial',
    voc: [
      '"ที่ปรึกษาเอา Powerpoint มาให้ ฿80,000 แต่ฉันยังงงอยู่เลยว่าจะเอาไปทำอะไร"',
      '"อยากให้มีระบบที่บอกได้ว่าควรโฟกัสอะไรก่อน แทนที่จะต้องเดาเอง"',
      '"ChatGPT ตอบเก่ง แต่มันไม่รู้บริบทธุรกิจฉันเลย ต้องอธิบายใหม่ทุกครั้ง"',
      '"ถ้ามันช่วยประหยัดเวลาได้สัก 5 ชั่วโมง/สัปดาห์ ฿1,490 ถูกมาก"',
    ],
    validationChecks: [
      { label: 'ตรงกับลูกค้าจริง ไม่ใช่ aspirational', ok: true },
      { label: 'สามารถระบุลูกค้า 3 คนที่ตรงกับ persona นี้ได้', ok: true },
      { label: 'Pain points มาจาก feedback จริง (support tickets + survey)', ok: true },
      { label: 'Budget ฿1,490/เดือน ไม่เป็น barrier สำหรับ persona นี้', ok: true },
      { label: 'Messaging tone ตรงกับวิธีที่ลูกค้า Growth ส่วนใหญ่หาเรา', ok: true },
    ],
  },
  {
    id: 'wanna',
    emoji: '💼',
    color: 'var(--green)',
    name: 'วรรณา ชาญกิจ',
    age: '29–42 ปี',
    role: 'Business Consultant / Agency Owner / Fractional CMO',
    income: '฿80,000–฿250,000/เดือน (personal) + รายได้ค่า retainer ลูกค้า',
    location: 'กรุงเทพ, ออนไลน์ 100%',
    education: 'ปริญญาโท (MBA / Marketing / Strategy)',
    tech: 'สูง',
    plan: 'scale',
    portrait: 'วรรณาเป็น freelance consultant หรือเจ้าของ boutique agency ดูแลลูกค้า 4–12 บริษัทพร้อมกัน ทุกบริษัทต้องการ strategic roadmap แต่วรรณามีเวลาจำกัด เธอมองหาเครื่องมือที่ช่วยให้ deliver งาน high-value ได้เร็วขึ้น โดยไม่ลดคุณภาพ',
    values: ['ความเป็นมืออาชีพ', 'leverage — ทำน้อยได้มาก', 'reputation ในวงการ', 'อิสรภาพในการทำงาน', 'ผลลัพธ์ที่วัดได้'],
    aspirations: ['Scale agency ถึง ฿5M ARR โดยไม่จ้างทีมใหญ่', 'เป็น thought leader AI Strategy ในไทย', 'ลูกค้า 20+ บริษัท ด้วย productized service'],
    frustrations: ['ใช้เวลามากกับงาน repetitive (research, framework, deck)', 'ลูกค้าแต่ละเจ้าต้องการ customization — scale ยาก', 'เครื่องมือ AI ทั่วไปเป็น English-first ไม่ fit บริบท Thai client', 'ยากจะ justify ราคา retainer โดยไม่มีข้อมูลที่จับต้องได้'],
    identity: '"ฉันเป็นที่ปรึกษาที่ใช้ AI เป็น multiplier ไม่ใช่แค่คนที่ forward ChatGPT output"',
    budget: '฿5,000–฿15,000/เดือน สำหรับ tools ที่ช่วยให้ client งานได้ดีขึ้น — pass cost ไป client ได้',
    researchStyle: 'Product Hunt → LinkedIn reviews → ทดสอบ API → ดู tech stack ของ tool → ซื้อ',
    decisionSpeed: 'Fast — ตัดสินใจใน 1–7 วัน ถ้า use case ชัด',
    objections: ['"Scale plan ฿5,900 ถ้าใช้คนเดียวแพงไป — มี agency pricing ไหม?"', '"ข้อมูลลูกค้าของฉันปลอดภัยไหม ถ้าแชร์บน platform?"', '"API access ทำ custom integration ได้แค่ไหน?"'],
    trigger: 'รับ client ใหม่แต่ไม่มีเวลา onboard / ลูกค้าถาม AI strategy แต่ตอบไม่ได้ / เห็น competitor ใช้ AI deliver งานเร็วกว่า',
    onlineHangouts: ['LinkedIn', 'Twitter/X (FinTech / AI community)', 'Substack Newsletters', 'Slack communities (Thai Startup, APAC Founders)'],
    offlineHangouts: ['Techsauce Summit', 'RISE Conference', 'Bangkok Founders Meetup', 'Toastmasters'],
    influencers: ['Andrew Ng (AI)', 'Lenny Rachitsky (Product)', 'Thai Techpreneurs LinkedIn'],
    messagingTone: 'Data-driven + aspirational — ชอบเห็นตัวเลข ROI และ case study ที่ชัดเจน',
    attractWords: ['leverage', 'productized', 'API', 'white-label', 'client ROI', 'multi-workspace', 'scale without headcount'],
    repelWords: ['สำหรับมือใหม่', 'ง่ายๆ', 'ไม่ต้องรู้โค้ด', 'สำหรับ SME เล็กๆ'],
    keyMessage: '"จัดการลูกค้า 10 บริษัทในที่เดียว — deliver strategic AI roadmap ใน 1 ชั่วโมง แทน 1 สัปดาห์"',
    dayInLife: '08:00 ตรวจ dashboard ลูกค้าทุกคนใน CEO AI → 09:00 client call พร้อม live VRIO analysis → 11:00 สร้าง roadmap Q3 ให้ client ใหม่ใน 45 นาที → 14:00 ส่ง Win Story report → 16:00 pitch client ใหม่โดยใช้ competitive benchmark จากระบบ → เย็น update pricing strategy ให้ลูกค้า Scale',
    voc: [
      '"ฉันเสนอ retainer ฿35,000/เดือน แต่ใช้ CEO AI ทำงานบางส่วน — margin สูงมาก"',
      '"Multi-workspace คือ killer feature สำหรับ consultant เหมือนฉัน — ดูแลลูกค้าแยกกันชัดเจน"',
      '"ลูกค้าไม่รู้ว่าฉันใช้ AI ช่วย แต่เห็นผลงานที่ออกมาเร็วและ professional กว่าเดิมมาก"',
      '"ถ้า API documentation ดีกว่านี้อีกนิด จะ integrate กับ workflow ตัวเองได้เลย"',
    ],
    validationChecks: [
      { label: 'ตรงกับลูกค้า Scale จริง ไม่ใช่ aspirational', ok: true },
      { label: 'สามารถระบุลูกค้า 3 คนที่ตรงกับ persona นี้ได้', ok: true },
      { label: 'Pain points มาจาก support tickets + churn interviews', ok: true },
      { label: 'Scale ฿5,900/เดือน = cost of doing business สำหรับ consultant', ok: true },
      { label: 'Messaging "leverage + multi-workspace" ตรงกับ Scale conversion page', ok: false },
    ],
  },
];

export interface AntiPersona {
  name: string; role: string; redFlags: string[]; whyBadFit: string[];
}
export const ANTI_PERSONA: AntiPersona = {
  name: 'เกริก — Feature Chaser',
  role: 'นักศึกษา / ผู้สนใจทั่วไป ที่ยังไม่มีธุรกิจจริง',
  redFlags: [
    'ถามว่า "มี free plan ตลอดไหม?" ก่อนถามว่าระบบทำอะไรได้',
    'อยากได้ feature ทุกอย่างแต่บอกว่า "ยังไม่พร้อมจ่าย"',
    'เปรียบราคากับ ChatGPT Plus ($20) ตลอดเวลา',
    'ไม่มี business context จริง — ใช้ทดลองเฉยๆ',
    'ยกเลิก subscription ทันทีหลังเดือนแรก',
  ],
  whyBadFit: [
    'ไม่มี company / revenue จริง → ไม่ได้คุณค่าจากฟีเจอร์ business intelligence',
    'LTV ต่ำมาก — churn ทันที → COCA ไม่คุ้ม',
    'ต้องการ support มากกว่าค่าเฉลี่ย → cost center',
    'Word-of-mouth ลบ — บอกว่า "แพงสำหรับนักเรียน"',
  ],
};

export const MESSAGING_FRAMEWORK = [
  {
    segment: 'สมชาย (Growth)',
    headline: 'วางแผนธุรกิจแบบมืออาชีพ ด้วย AI ที่เข้าใจ SME ไทย',
    subhead: 'แทนที่จะจ้างที่ปรึกษา ฿50,000 — ระบบช่วยวิเคราะห์ VRIO, Journey Map และ Roadmap ในภาษาไทย',
    cta: 'ทดลองฟรี 14 วัน — ไม่ต้องใส่บัตรเครดิต',
    channel: 'Facebook Ads, LINE OA, YouTube Pre-roll',
    tone: 'ตรงไปตรงมา + ผลลัพธ์เป็นตัวเลข',
  },
  {
    segment: 'วรรณา (Scale)',
    headline: 'จัดการลูกค้า 10 บริษัทในที่เดียว — deliver AI strategy ใน 1 ชั่วโมง',
    subhead: 'Multi-workspace, API access, white-label ready — สำหรับ consultant ที่ต้องการ scale โดยไม่จ้างทีม',
    cta: 'เริ่มต้น Scale Plan — ฿5,900/เดือน',
    channel: 'LinkedIn Ads, Techsauce, Referral Program',
    tone: 'Data-driven + ROI-first',
  },
];

// ---- Marketplace SEO ----
export interface SeoKeyword {
  pageType: string; pattern: string; example: string; volume: string;
  competition: 'ต่ำ' | 'กลาง' | 'สูง'; intent: 'Informational' | 'Navigational' | 'Commercial' | 'Transactional';
}
export const SEO_KEYWORD_MAP: SeoKeyword[] = [
  { pageType: 'Homepage',          pattern: 'Brand + primary value prop',    example: 'CEO AI Thailand — ระบบ AI สำหรับ SME',           volume: '1,200/เดือน',  competition: 'ต่ำ',  intent: 'Navigational' },
  { pageType: 'Marketplace Hub',   pattern: '[Marketplace] + [country/city]', example: 'Marketplace คู่ค้า AI ประเทศไทย',               volume: '880/เดือน',   competition: 'ต่ำ',  intent: 'Commercial' },
  { pageType: 'Category: Digital', pattern: '[บริการ] + [SME/ธุรกิจ] + ไทย', example: 'Digital Marketing agency ราคาถูก SME ไทย',      volume: '2,400/เดือน', competition: 'สูง',  intent: 'Transactional' },
  { pageType: 'Category: AI Dev',  pattern: '[AI] + [บริการ] + ไทย',         example: 'รับพัฒนา AI Chatbot ธุรกิจ ราคาเริ่มต้น',       volume: '1,900/เดือน', competition: 'กลาง', intent: 'Transactional' },
  { pageType: 'Category: Consult', pattern: '[ที่ปรึกษา] + [ด้าน] + SME',    example: 'ที่ปรึกษาธุรกิจ SME ราคาเหมาะสม',             volume: '3,100/เดือน', competition: 'สูง',  intent: 'Commercial' },
  { pageType: 'Category: Branding',pattern: '[Branding] + [ธุรกิจ/บริษัท]',  example: 'รับออกแบบ Branding บริษัท ราคา',               volume: '1,600/เดือน', competition: 'กลาง', intent: 'Transactional' },
  { pageType: 'Listing Page',      pattern: '[ชื่อคู่ค้า] + [บริการหลัก]',    example: 'Nexus Digital — Digital Marketing Agency ไทย', volume: '50–200/เดือน',competition: 'ต่ำ',  intent: 'Navigational' },
  { pageType: 'Blog: How-to',      pattern: 'วิธี + [เป้าหมาย] + SME',        example: 'วิธีเลือก Digital Marketing Agency สำหรับ SME', volume: '720/เดือน',   competition: 'ต่ำ',  intent: 'Informational' },
  { pageType: 'Blog: Cost',        pattern: 'ค่าใช้จ่าย + [บริการ] + ปี 2026', example: 'ค่าจ้าง AI Developer ปี 2026 คิดยังไง',        volume: '980/เดือน',   competition: 'ต่ำ',  intent: 'Informational' },
  { pageType: 'Blog: Compare',     pattern: '[บริการ A] vs [บริการ B]',         example: 'AI Chatbot vs Live Chat — อันไหนดีกว่าสำหรับ SME', volume: '540/เดือน', competition: 'ต่ำ', intent: 'Informational' },
];

export interface SeoCategoryPriority {
  category: string; volume: number; competition: 'ต่ำ' | 'กลาง' | 'สูง';
  supply: number; priority: 'P1' | 'P2' | 'P3'; action: string;
}
export const SEO_CAT_PRIORITIES: SeoCategoryPriority[] = [
  { category: 'Digital Marketing', volume: 2400, competition: 'สูง',  supply: 85, priority: 'P1', action: 'เพิ่ม intro 150 คำ + ItemList schema + internal links ไปยัง AI Dev' },
  { category: 'ที่ปรึกษาธุรกิจ',    volume: 3100, competition: 'สูง',  supply: 60, priority: 'P1', action: 'สร้าง sub-category: ERP / Strategy / Lean — หน้า category แยกต่างหาก' },
  { category: 'AI Development',     volume: 1900, competition: 'กลาง', supply: 45, priority: 'P1', action: 'Title tag: "รับพัฒนา AI ไทย | CEO AI Marketplace" + AggregateRating' },
  { category: 'Branding & Design',  volume: 1600, competition: 'กลาง', supply: 70, priority: 'P2', action: 'เพิ่ม buyer guide: "วิธีเลือก Branding Agency"' },
  { category: 'HR & Recruitment',   volume: 1200, competition: 'กลาง', supply: 30, priority: 'P2', action: 'ต้องเพิ่ม supply ก่อน (≥20 listings) ก่อน push SEO' },
  { category: 'Finance & Accounting',volume:900,  competition: 'ต่ำ',  supply: 25, priority: 'P3', action: 'Long-tail: "รับทำบัญชี SME กรุงเทพ ราคา"' },
];

export const SEO_SCHEMA_TEMPLATES = [
  {
    type: 'ItemList (Category Page)',
    description: 'ใส่ใน <head> ของทุก Category page — ช่วยให้ Google แสดงรายชื่อ partners ใน search result',
    code: `{
  "@context": "https://schema.org",
  "@type": "ItemList",
  "name": "Digital Marketing Partners — CEO AI Thailand",
  "description": "รวม Digital Marketing Agency ที่ผ่านการตรวจสอบ สำหรับ SME ไทย",
  "numberOfItems": 24,
  "itemListElement": [
    {
      "@type": "ListItem",
      "position": 1,
      "name": "Nexus Digital",
      "url": "https://ceoai.th/market/nexus-digital"
    }
  ]
}`,
  },
  {
    type: 'LocalBusiness (Listing Page)',
    description: 'ใส่ใน <head> ของทุก Partner listing page — แสดง stars, phone, location ใน Google',
    code: `{
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  "name": "Nexus Digital",
  "description": "Digital Marketing Agency เชี่ยวชาญ SME ไทย",
  "url": "https://ceoai.th/market/nexus-digital",
  "address": { "@type": "PostalAddress", "addressLocality": "กรุงเทพ", "addressCountry": "TH" },
  "aggregateRating": {
    "@type": "AggregateRating",
    "ratingValue": "4.8",
    "reviewCount": "37"
  },
  "priceRange": "฿฿"
}`,
  },
  {
    type: 'BreadcrumbList (All Pages)',
    description: 'ใส่ทุกหน้า listing — ทำให้ URL path แสดงใน search result เป็น breadcrumb',
    code: `{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Home",             "item": "https://ceoai.th/" },
    { "@type": "ListItem", "position": 2, "name": "Marketplace",      "item": "https://ceoai.th/market" },
    { "@type": "ListItem", "position": 3, "name": "Digital Marketing","item": "https://ceoai.th/market?cat=digital" },
    { "@type": "ListItem", "position": 4, "name": "Nexus Digital",    "item": "https://ceoai.th/market/nexus-digital" }
  ]
}`,
  },
];

export const TIS_ARTICLE_SEEDS = [
  {
    id: 'tis-steel',
    cluster: 'เหล็กและก่อสร้าง',
    clusterIcon: '🏗️',
    persona: 'สมชาย',
    month: 'ก.ค. 2026',
    title: 'SME เตรียมพร้อมขอรับรอง TIS 50-2565 ด้วย AI: Checklist ฉบับสมบูรณ์ปี 2569',
    keyword: 'ขอรับรอง TIS 50-2565 โรงงานเหล็ก AI',
    intent: 'Informational',
    target: '/market?cat=iso-consult',
    hook: '"สมชายเสียเวลา 3 เดือนรวบรวมเอกสาร — AI ช่วยทำได้ใน 3 วัน"',
    structure: [
      { sec: 'Hook',      text: 'สมชายเจ้าของโรงงานเหล็กเสียเวลา 3 เดือนรวบรวมเอกสาร TIS — AI ช่วยทำได้ใน 3 วัน' },
      { sec: 'Section 1', text: 'ทำความเข้าใจ TIS 50-2565 ต้องการอะไรบ้าง (Gap Analysis)' },
      { sec: 'Section 2', text: 'เอกสาร 12 รายการที่ต้องเตรียมและ Template ที่ AI ช่วยสร้าง' },
      { sec: 'Section 3', text: 'กระบวนการ Internal Audit ก่อนยื่นขอรับรอง' },
      { sec: 'Section 4', text: 'Case Study: โรงงานเหล็ก X ผ่าน TIS ใน 45 วัน (เทียบ: เดิม 4 เดือน)' },
      { sec: 'CTA',       text: 'ทำ CEO AI Business Audit ฟรี → เพื่อดู Gap ของธุรกิจคุณทันที' },
    ],
  },
  {
    id: 'tis-logistics',
    cluster: 'โลจิสติกส์และขนส่ง',
    clusterIcon: '🚛',
    persona: 'สมชาย',
    month: 'ก.ค. 2026',
    title: 'ISO 9001:2015 สำหรับธุรกิจขนส่งไทย — ลดต้นทุน 20% ด้วย AI Document Automation',
    keyword: 'ISO 9001 ธุรกิจขนส่ง ลดต้นทุน AI',
    intent: 'Commercial',
    target: '/market?cat=iso-consult',
    hook: '"ถ้าบริษัทขนส่งของคุณยังไม่มี ISO 9001 คุณกำลังเสียโอกาสประมูลงานใหญ่ทุกปี"',
    structure: [
      { sec: 'Hook',      text: 'ถ้าบริษัทขนส่งยังไม่มี ISO 9001 — กำลังเสียโอกาสประมูลงานใหญ่ทุกปี' },
      { sec: 'Section 1', text: 'ทำไม ISO 9001 ถึงเป็นข้อกำหนดในการประมูลงานภาครัฐ' },
      { sec: 'Section 2', text: 'ขั้นตอนขอ ISO 9001 สำหรับบริษัทขนส่งขนาดกลาง (Timeline 90 วัน)' },
      { sec: 'Section 3', text: 'เอกสารที่ต้องเตรียม + Template ฟรีจาก CEO AI Thailand' },
      { sec: 'Section 4', text: 'วิธีใช้ AI วิเคราะห์ Route Efficiency ควบคู่ ISO Quality Management' },
      { sec: 'CTA',       text: 'รับ ISO 9001 Readiness Report ฟรี — วิเคราะห์ความพร้อมธุรกิจของคุณใน 5 นาที' },
    ],
  },
  {
    id: 'tis-food',
    cluster: 'อาหารและส่งออก',
    clusterIcon: '🥗',
    persona: 'วนิดา',
    month: 'ส.ค. 2026',
    title: 'HACCP + GMP สำหรับผู้ผลิตอาหาร SME ที่อยากส่งออก: AI ช่วยผ่านการตรวจสอบใน 60 วัน',
    keyword: 'HACCP GMP ผู้ผลิตอาหาร SME ส่งออก AI',
    intent: 'Informational',
    target: '/market?cat=iso-consult',
    hook: '"วนิดาธุรกิจครอบครัวผลิตซอสพริก — ฝันอยากส่งออกแต่ไม่รู้ว่าต้องทำ HACCP ยังไง"',
    structure: [
      { sec: 'Hook',      text: 'วนิดาทายาทธุรกิจซอสพริกรุ่น 2 อยากส่งออกแต่ติด HACCP/GMP — AI ช่วยสร้างระบบใน 60 วัน' },
      { sec: 'Section 1', text: 'ความแตกต่างระหว่าง HACCP และ GMP และธุรกิจอาหารต้องมีอะไรบ้าง' },
      { sec: 'Section 2', text: 'Hazard Analysis 7 ขั้นตอนที่ AI ช่วยวิเคราะห์โดยอัตโนมัติ' },
      { sec: 'Section 3', text: 'เอกสาร Critical Control Points (CCP) + Monitoring Records Template' },
      { sec: 'Section 4', text: 'Case Study: SME ขนมไทยผ่าน GMP แล้วส่งออก Japan ได้ภายใน 4 เดือน' },
      { sec: 'CTA',       text: 'ทำ Food Business Compliance Audit ฟรี → เริ่มเส้นทางส่งออกของคุณวันนี้' },
    ],
  },
  {
    id: 'tis-service',
    cluster: 'บริการและที่ปรึกษา',
    clusterIcon: '💼',
    persona: 'ชาญกิจ',
    month: 'ส.ค. 2026',
    title: 'ISO 20000 IT Service Management ฉบับ SME ไทย — ที่ปรึกษาดูแลลูกค้าได้ 3 เท่าด้วย AI',
    keyword: 'ISO 20000 IT Service SME ที่ปรึกษา AI',
    intent: 'Commercial',
    target: '/market?cat=consult',
    hook: '"ชาญกิจที่ปรึกษา IT ดูแลลูกค้า 12 รายด้วยตัวคนเดียว — AI ช่วยให้รับลูกค้าได้ 36 ราย"',
    structure: [
      { sec: 'Hook',      text: 'ชาญกิจดูแลลูกค้า 12 รายด้วยตัวคนเดียว — AI ช่วยให้รับงานได้เพิ่ม 3 เท่าโดยไม่จ้างพนักงานเพิ่ม' },
      { sec: 'Section 1', text: 'ISO 20000 คืออะไรและทำไมบริษัท IT ที่ดูแลระบบ SME ต้องมี' },
      { sec: 'Section 2', text: 'วิธีใช้ AI สร้าง Service Management Documentation อัตโนมัติ' },
      { sec: 'Section 3', text: 'Partner Program: ที่ปรึกษาที่ใช้ CEO AI Thailand ดูแลลูกค้าได้อย่างไร' },
      { sec: 'Section 4', text: 'ROI Calculation: ลงทุน ฿5,000/เดือน ประหยัดเวลา 120 ชม./เดือน = คุ้มค่า 24 เท่า' },
      { sec: 'CTA',       text: 'สมัคร Partner Program ฟรี → รับ Commission 15% จากลูกค้าที่แนะนำ' },
    ],
  },
];

export const SEO_CONTENT_CALENDAR = [
  { month: 'ก.ค. 2026', title: 'วิธีเลือก Digital Marketing Agency ที่เหมาะกับ SME ไทย',  keyword: 'Digital Marketing Agency SME ไทย',   target: '/market?cat=digital',   intent: 'Informational', status: 'planned'  as const },
  { month: 'ก.ค. 2026', title: 'ค่าจ้าง AI Developer ปี 2026 ในไทย — ราคาจริงจากตลาด',   keyword: 'ค่าจ้าง AI Developer ปี 2026',         target: '/market?cat=ai-dev',    intent: 'Informational', status: 'planned'  as const },
  { month: 'ส.ค. 2026', title: '10 ที่ปรึกษาธุรกิจ SME ที่คนไทยไว้ใจ (Review 2026)',       keyword: 'ที่ปรึกษาธุรกิจ SME ที่ไหนดี',         target: '/market?cat=consult',   intent: 'Commercial',    status: 'planned'  as const },
  { month: 'ส.ค. 2026', title: 'AI Chatbot vs Live Chat — SME ควรเลือกอะไร?',              keyword: 'AI Chatbot ธุรกิจ เปรียบเทียบ',        target: '/market?cat=ai-dev',    intent: 'Informational', status: 'planned'  as const },
  { month: 'ก.ย. 2026', title: 'วิธีสร้าง Branding บริษัทใหม่ด้วยงบน้อย (2026 Guide)',    keyword: 'ออกแบบ Branding บริษัท งบน้อย',       target: '/market?cat=branding',  intent: 'Informational', status: 'draft'    as const },
  { month: 'ก.ย. 2026', title: 'VRIO Analysis คืออะไร และ SME ไทยควรใช้ยังไง',            keyword: 'VRIO analysis ภาษาไทย',               target: '/vrio',                 intent: 'Informational', status: 'draft'    as const },
];

export const TECH_SEO_CHECKS_INIT = [
  'Category pages มี unique title tag และ meta description',
  'Listing pages generate unique meta description จาก description ของ partner',
  'Breadcrumb navigation ใช้งานได้และมองเห็น',
  'Schema markup valid (ผ่าน Google Rich Results Test)',
  'Pagination ใช้ rel="next"/rel="prev" หรือ crawlable links',
  'Filter URL combinations ที่สร้าง thin pages ถูก noindex แล้ว',
  'XML sitemap รวม category + listing pages ทั้งหมด',
  'Page load ≤ 3 วินาที (โดยเฉพาะ category pages)',
  'Mobile responsive ทุกหน้า',
  'Canonical URL ป้องกัน duplicate listings',
];
export const QUALITY_SEO_CHECKS_INIT = [
  'Keyword targets map ครบทุก page type',
  'Top 10 category pages มี H1, intro 150 คำ, และ schema',
  'Title tag formula ใช้ทั่วทุก page type',
  'Internal links เชื่อม listings → categories → homepage',
  'Content calendar มี 3–5 informational articles ต่อ Quarter',
  'Schema markup ทำครบสำหรับ listings และ reviews',
  'Technical SEO issues แก้แล้ว (duplicates, thin content, speed)',
  'XML sitemap submit และ auto-update',
  'SEO metrics track weekly/monthly',
  'Competitor rankings monitor สำหรับ priority keywords',
];

export const SEO_METRICS = [
  { metric: 'Organic Traffic/เดือน',       current: 320,   target: 2000,  unit: 'visits',  tool: 'GA4' },
  { metric: 'Category Page Rankings (Top10)',current: 2,    target: 8,     unit: 'หน้า',   tool: 'GSC' },
  { metric: 'Indexed Pages',               current: 45,    target: 200,   unit: 'pages',   tool: 'GSC' },
  { metric: 'Avg. CTR (Organic)',          current: 1.8,   target: 4.5,   unit: '%',       tool: 'GSC' },
  { metric: 'Backlinks',                   current: 12,    target: 80,    unit: 'links',   tool: 'Ahrefs' },
  { metric: 'Domain Rating',              current: 8,     target: 30,    unit: 'DR',      tool: 'Ahrefs' },
];

// ---- Win Story ----
export const WIN_CAT_LABEL: Record<WinCategory, string> = {
  revenue: '💰 Revenue',
  retention: '🔁 Retention',
  growth: '📈 Growth',
  transformation: '🔄 Transformation',
  efficiency: '⚡ Efficiency',
};
export const WIN_CAT_COLOR: Record<WinCategory, string> = {
  revenue: 'var(--green)',
  retention: 'var(--accent)',
  growth: '#7c6aff',
  transformation: '#f59e0b',
  efficiency: '#06b6d4',
};

export const BLANK_STORY: Omit<WinStory, 'id'> = {
  date: new Date().toISOString().slice(0, 10),
  customerName: '',
  category: 'efficiency',
  headlineMetric: '',
  situation: '',
  challenge: '',
  actions: ['', '', ''],
  turningPoint: '',
  metrics: [{ label: '', before: '', after: '', change: '' }],
  timeline: '',
  quote: '',
  lessons: ['', ''],
  whyItMatters: '',
  documentedBy: 'Admin',
};

export const FB_SOURCES: { id: FeedbackSource; label: string }[] = [
  { id: 'survey',  label: '📋 Survey'  },
  { id: 'review',  label: '⭐ Review'  },
  { id: 'support', label: '🎫 Support' },
  { id: 'social',  label: '📱 Social'  },
  { id: 'email',   label: '📧 Email'   },
];

export type FBAction = 'fix_now' | 'plan' | 'monitor' | 'celebrate';
export const FB_ACTION: Record<FBAction, { emoji: string; label: string; cls: string; desc: (name: string, n: number) => string }> = {
  fix_now:   { emoji: '🔥', label: 'Fix Now',   cls: 'fb-act-fix',       desc: (name, n) => `แก้ไข "${name}" โดยด่วน — มี ${n} รายการ feedback เชิงลบ` },
  plan:      { emoji: '📅', label: 'Plan Q3',   cls: 'fb-act-plan',      desc: (name, _) => `วางแผนปรับปรุง "${name}" ใน Quarter ถัดไป` },
  monitor:   { emoji: '👁', label: 'Monitor',   cls: 'fb-act-monitor',   desc: (name, _) => `ติดตาม "${name}" ต่อไป — ยังไม่ถึง threshold เร่งด่วน` },
  celebrate: { emoji: '🎉', label: 'Celebrate', cls: 'fb-act-celebrate', desc: (name, _) => `"${name}" คือจุดแข็ง — นำไปใช้ใน marketing และ testimonials` },
};

export const BLANK_FB = {
  date: '',
  source: 'survey' as FeedbackSource,
  sentiment: 'positive' as FeedbackSentiment,
  theme: '',
  content: '',
  rating: '',
};
export type FbFormState = typeof BLANK_FB;
