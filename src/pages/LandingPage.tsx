import { useState, useEffect, useMemo, useRef } from 'react';
import { track } from '../lib/analytics';
import { pickHeroVariant } from '../lib/heroVariant';
import { useLandingTrace } from '../hooks/useLandingTrace';
import { markLandingCta, markLandingSignup } from '../lib/landingFunnel';
import { heroAbVariant, HERO_AB_COPY, type HeroAb } from '../lib/heroExperiment';
import { layoutAbVariant, getBrowserAbId, type LayoutAb } from '../lib/landingLayoutExperiment';
import LegalLinks from '../components/LegalLinks';
import AiTransparency from '../components/AiTransparency';
import IsmsBadge from '../components/IsmsBadge';
import InstantPreview from '../components/InstantPreview';
import MarketDemandPanel from '../components/MarketDemandPanel';
import MarketSizerPanel from '../components/MarketSizerPanel';
import PricingCalcPanel from '../components/PricingCalcPanel';
import RoiCalculatorPanel from '../components/RoiCalculatorPanel';
import GainPointsPanel from '../components/GainPointsPanel';
import HowItWorks30 from '../components/HowItWorks30';
import TrustBar from '../components/TrustBar';
import { currentChallenger } from '../lib/challengerRotation';
import SimNotice from '../components/SimNotice';
import { listApprovedTestimonials, aggregateRating, starString, type Testimonial } from '../lib/testimonials';
import LandingReviewWidget from '../components/LandingReviewWidget';
import LeadCapture from '../components/LeadCapture';
import PersonaBanner from '../components/PersonaBanner';
import ValueCompare from '../components/ValueCompare';
import ValueTimeline from '../components/ValueTimeline';
import CommunityJoin from '../components/CommunityJoin';
import GuestAiTry from '../components/GuestAiTry';
import ProductQuickCheck from '../components/ProductQuickCheck';
import ReturningGreeting from '../components/ReturningGreeting';
import TrialRoadmap from '../components/TrialRoadmap';
import WhyNotChatGpt from '../components/WhyNotChatGpt';
import WhyTrustAi from '../components/WhyTrustAi';
import { currentLandingVariant } from '../lib/landingFunnel';
import type { LandingVariant } from '../lib/landingAb';
import { frozenVariantOf } from '../lib/experimentPlan';
import { showNewSections } from '../lib/landingAb';
import SkillShowcase from '../components/SkillShowcase';
import { loadBehavior, derivePersona, persistSignal, type PersonaView } from '../lib/behaviorPersona';
import { LandingThemeCtx } from '../lib/landingTheme';
import { readTheme, setTheme, nextTheme, themeIcon, themeLabel, type ThemeId } from '../lib/theme';

interface Props {
  onGetStarted: () => void;
  onQuickcheckSignup?: () => void;
  /** ลองใช้แอปทันทีโดยไม่ต้องสมัคร (guest mode) — ลด friction #1 */
  onTryGuest?: () => void;
  /** โหมดพรีวิว: สมาชิกที่ล็อกอินแล้วเปิดดูหน้าแนะนำ (เพื่อแชร์/แนะนำต่อ) → มีปุ่มกลับเข้าแอป */
  onExitPreview?: () => void;
}

// ── ธีมเข้ม (ค่าเดิม) / มินิมอลสว่าง — เลือกตาม state ในคอมโพเนนต์ ──
// onCyan = ตัวอักษรบนปุ่มไซแอน (ขาวทั้งสองธีม) แยกจาก white ที่เป็น "ตัวอักษรหลัก" (สลับเป็นดำในมินิมอล)
const DARK_C = {
  bg:       '#020617',
  bg2:      'rgba(15,23,42,0.6)',
  bg3:      '#0f172a',
  border:   '#1e293b',
  border2:  '#334155',
  white:    '#ffffff',
  slate4:   '#94a3b8',
  slate5:   '#8b96a9',   // ยกจาก #64748b (4.23:1 = ตก AA) → ~6.7:1 บนพื้น #020617 · ยังจางกว่า slate4
  cyan3:    '#67e8f9',
  cyan4:    '#22d3ee',
  cyan5:    '#06b6d4',
  amber4:   '#fbbf24',
  amber5:   '#f59e0b',
  dark:     '#020617',
  onCyan:   '#ffffff',
  navBg:    'rgba(2,6,23,0.85)',
};
const LIGHT_C: typeof DARK_C = {
  bg:       '#f8fafc',
  bg2:      '#eef2f6',
  bg3:      '#ffffff',
  border:   '#e2e8f0',
  border2:  '#cbd5e1',
  white:    '#0f172a',   // "ตัวอักษรหลัก" → ดำในมินิมอล
  slate4:   '#475569',
  slate5:   '#64748b',
  cyan3:    '#0e7490',
  cyan4:    '#0891b2',
  cyan5:    '#0e7490',   // ปุ่ม/เส้นไซแอน — เข้มพอให้ตัวอักษรขาวอ่านออก
  amber4:   '#d97706',
  amber5:   '#f59e0b',
  dark:     '#020617',   // ตัวอักษรเข้มบนปุ่มแอมเบอร์ / ชิปดำ — คงเดิมทั้งสองธีม
  onCyan:   '#ffffff',
  navBg:    'rgba(255,255,255,0.85)',
};

// 6 ชั้นความน่าเชื่อถือ (จากสไลด์ "ทำไม AI เชื่อถือได้") — พูดเฉพาะฟีเจอร์ที่มีจริง
const TRUST_PILLARS = [
  { icon: '🛡️', title: 'ไม่ปล่อยให้ AI มั่ว', desc: 'AI ทำงานบนข้อมูล/เทมเพลตจริง ไม่แต่งลอย ๆ — งานที่ได้อ้างอิงของจริง เชื่อถือได้' },
  { icon: '👤', title: 'คุณคุมคำตอบสุดท้าย', desc: 'ทุกงานให้คุณตรวจ + แก้ก่อนใช้เสมอ — AI ช่วยร่าง แต่คุณเป็นคนตัดสินใจ' },
  { icon: '🔄', title: 'ไม่มีวันใช้ไม่ได้', desc: 'AI ล่ม → สลับโมเดลอัตโนมัติ → เทมเพลต ใช้งานต่อเนื่อง ไม่สะดุด' },
  { icon: '💰', title: 'ราคาที่ SME จ่ายไหว', desc: 'เลือกโมเดล AI ให้เหมาะกับงาน (ไม่ใช้ของแพงเกินจำเป็น) — แพ็กราคาเข้าถึงได้' },
  { icon: '🔒', title: 'ข้อมูลไม่รั่ว ไม่ปน', desc: 'แยกข้อมูลแต่ละธุรกิจ 100% + ควบคุมสิทธิ์เข้าถึง ปลอดภัย เป็นส่วนตัว' },
  { icon: '📤', title: 'ข้อมูลเป็นของคุณ', desc: 'ส่งออก (Export) / ลบข้อมูลได้เองทุกเมื่อ — ไม่ผูกมัด ย้าย/เลิกได้อิสระ' },
];

// พูดจากผลลัพธ์ (POD①: หาธุรกิจที่ใช่ + ลดความเสี่ยง) — ทีม AI เป็นกลไกช่วย ไม่ใช่พาดหัว
const steps = [
  { n: '01', title: 'หาธุรกิจที่ใช่', desc: 'บอกสิ่งที่คุณมี → AI ช่วยหากลุ่มลูกค้าและคุณค่าที่ยอมจ่าย (ไม่ต้องเดาเอง)' },
  { n: '02', title: 'ทดสอบก่อนเสี่ยง', desc: 'validate ตลาด/ราคา แล้วเปิดหน้าร้านขายจริง — ทีมผู้บริหาร AI ลงมือทำให้ 24 ชม.' },
  { n: '03', title: 'วางระบบให้โต', desc: 'มีลูกค้า/ดีลจริง → วาง SOP · KPI พร้อมขยายเมื่อธุรกิจติด' },
];

const stats = [
  { value: '20+ ปี', label: 'ประสบการณ์วางระบบธุรกิจไทย' },
  { value: '500+', label: 'ธุรกิจไทยที่เราให้คำปรึกษา' },
  { value: '24/7', label: 'ทีม AI ทำงานไม่หยุด' },
  { value: '฿0–1,490', label: 'เริ่มสร้างธุรกิจเองในแอป (ราคาที่ SME เอื้อมถึง)' },
];

// ป้ายความน่าเชื่อถือที่ "ตรวจสอบได้จริง" — ไม่ใช่ตัวเลขลอย (เพิ่ม trust แบบซื่อสัตย์)
const TRUST_MARKERS = [
  { icon: '🏢', text: 'บริษัทจดทะเบียนจริง — B. Training Consultant Co., Ltd.' },
  { icon: '📞', text: 'โทรคุยกับคนจริงได้ 081-7817-7773' },
  { icon: '🎫', text: 'ทดลองฟรี 15 วัน ไม่ต้องผูกบัตร · ยกเลิกได้ทุกเมื่อ' },
  { icon: '💯', text: 'จ่ายแล้วไม่พอใจใน 7 วัน คืนเงินเต็มจำนวน — ไม่มีเงื่อนไขซับซ้อน' },
  { icon: '📤', text: 'ข้อมูลเป็นของคุณ — ส่งออก/ลบได้เองทุกเมื่อ' },
];

// พาดหัว = ผลลัพธ์ (benefit) ไม่ใช่ชื่อฟีเจอร์ · ISO = ฟีเจอร์เสริม วางท้าย
const features = [
  { icon: '🧠', title: 'วางแผนที่ผ่านการตรวจสอบ ไม่ใช่เดา', desc: 'ทีมผู้บริหาร AI ช่วยหาลูกค้า+วางแผน (VRIO · 24 Steps MIT · Business Model Canvas)' },
  { icon: '🏪', title: 'มีลูกค้าจริงตั้งแต่เดือนแรก', desc: 'เปิดหน้าร้าน + ตลาด B2B รับออเดอร์ ค้นเจอบน Google' },
  { icon: '📊', title: 'รู้ว่าธุรกิจไปถูกทางไหม ทุกวัน', desc: 'Dashboard ติดตาม KPI แบบเรียลไทม์' },
  { icon: '🛡️', title: 'พร้อมมาตรฐานเมื่อธุรกิจต้องใช้', desc: 'ร่าง ISO 9001 / TIS / PDPA (ฟีเจอร์เสริม)' },
];

// ─── เนื้อหาจูงใจเพิ่มเติม ───
const differentiators = [
  { icon: '🏆', title: 'พัฒนาโดยผู้เชี่ยวชาญ 20+ ปี', desc: 'สร้างโดย B. Training Consultant ผู้วางระบบธุรกิจ/มาตรฐานให้ธุรกิจไทยกว่า 20 ปี — ประสบการณ์จริงถูกใส่ลงในระบบ ไม่ใช่แค่ AI ลอย ๆ' },
  { icon: '🇹🇭', title: 'เข้าใจธุรกิจไทยจริง', desc: 'ตลาด B2B · DBD · PromptPay · ISO/มอก.ภาษาไทย — เข้าใจบริบทและกฎเกณฑ์ของไทย ต่างจาก AI ทั่วไป' },
  { icon: '🧩', title: 'ครบจบในที่เดียว', desc: 'ทีมบริหาร AI + หน้าร้าน/ตลาด B2B + การเงิน + งานมาตรฐาน — ไม่ต้องต่อหลายเครื่องมือให้ยุ่งยาก' },
];

// Skill AI ที่โตไปกับธุรกิจ — ปลดล็อกตามระดับ (สื่อสาร "ระบบพัฒนา skill ให้ + มี skill ใหม่ตามระดับธุรกิจ")
const SKILL_STAGES = [
  { icon: '🌱', stage: 'เริ่มต้น', desc: 'เพิ่งเริ่ม หาที่ยืน', skills: ['หาลูกค้ากลุ่มแรกที่ใช่', 'ทดสอบไอเดียก่อนลงเงิน', 'เปิดหน้าร้าน + ขึ้นสารบัญธุรกิจ'] },
  { icon: '🚀', stage: 'เติบโต', desc: 'มีลูกค้าแล้ว อยากโต', skills: ['ตั้งราคา & วางโปรโมชัน', 'วิจัยตลาด + ประเมินโอกาส', 'ปิดดีล B2B (RFQ) + จับคู่ดีมานด์'] },
  { icon: '🏗️', stage: 'ขยาย', desc: 'พร้อมสเกล', skills: ['วางระบบ SOP · KPI', 'ร่าง ISO / มาตรฐาน (มอก./PDPA)', 'จับคู่คู่ค้า + การค้าระหว่างเมือง'] },
];

const outcomes = [
  { icon: '🤖', text: 'ทีม AI ทำงานแทนคุณ 24 ชม. โดยไม่ต้องจ้างพนักงานเพิ่ม' },
  { icon: '🏪', text: 'หน้าร้านออนไลน์ + ช่องขาย B2B ที่ลูกค้าค้นเจอคุณบน Google' },
  { icon: '📈', text: 'เห็นทุกตัวเลขธุรกิจในที่เดียว ตัดสินใจได้เร็วและมั่นใจขึ้น' },
  { icon: '📄', text: 'เอกสาร ISO / แผนธุรกิจ ที่พร้อมใช้และยื่นได้จริง — ไม่ใช่แค่ทฤษฎี' },
];

const learnCases = [
  { icon: '🍜', name: 'Momofuku Ando', lesson: 'เริ่มใหม่หลังล้มเหลว วัย 48' },
  { icon: '🧮', name: 'Warren Buffett', lesson: 'วินัยจัดสรรทุน ไม่ตาม FOMO' },
  { icon: '💧', name: 'ร้าน “เนื้อแท้”', lesson: 'Cash is King — กำไร ≠ เงินสด' },
  { icon: '🏁', name: 'BMW × Benz', lesson: 'ใช้คู่แข่งเป็นแรงยกแบรนด์' },
];

const plans = [
  {
    id: 'free',
    name: 'ทดลองใช้ฟรี',
    price: '฿0',
    period: '15 วัน',
    tagline: 'ลองใช้ฟรี ไม่ต้องผูกบัตรเครดิต',
    features: ['เอเจนต์ AI สูงสุด 3 ตัว', 'AI calls 200 ครั้ง', 'งาน 20 งาน', 'รองรับภาษาไทยเต็มรูปแบบ'],
    highlight: false,
    cta: 'เริ่มทดลองฟรี',
  },
  {
    id: 'starter',
    name: 'Starter',
    price: '฿790',
    period: '/เดือน',
    tagline: 'เพิ่งเริ่มธุรกิจ — จ่ายเบาๆ เมื่อเริ่มมีรายได้',
    features: ['ทุกอย่างในแพ็กฟรี', 'AI calls 300 ครั้ง/เดือน', 'เอเจนต์ AI สูงสุด 5 ตัว', 'ซื้อขาย B2B (RFQ) + ออเดอร์', 'หน้าร้านสาธารณะ + สารบัญธุรกิจ'],
    highlight: false,
    cta: 'เริ่มต้นเลย',
  },
  {
    id: 'growth',
    name: 'Growth',
    price: '฿1,490',
    period: '/เดือน',
    tagline: 'สำหรับ SME ที่ต้องการทีม AI ทำงานจริง',
    features: ['เอเจนต์ AI ไม่จำกัด', 'AI calls 700 ครั้ง/เดือน', 'งานในระบบไม่จำกัด', 'บอร์ดอนุมัติ + แจ้งเตือน', 'รายงานผลรายสัปดาห์'],
    highlight: true,
    cta: 'เริ่มต้นเลย',
  },
  {
    id: 'scale',
    name: 'Scale',
    price: '฿5,900',
    period: '/เดือน',
    tagline: 'สำหรับองค์กรที่ต้องการหลายทีม AI พร้อมกัน',
    features: ['ทุกอย่างในแพ็ก Growth', 'AI calls 5,000 ครั้ง/เดือน', 'หลายบริษัท AI พร้อมกัน', 'API ส่วนตัว + Webhook', 'ผู้ดูแลบัญชีเฉพาะ'],
    highlight: false,
    cta: 'ติดต่อทีมงาน',
  },
];

export default function LandingPage({ onGetStarted, onQuickcheckSignup, onTryGuest, onExitPreview }: Props) {
  const [ctaHover, setCtaHover] = useState(false);
  // A/B holdout: กลุ่ม 'show' เห็น 2 ส่วนใหม่ (ลอง AI จริง + จัดการความกลัว AI) · 'control' ไม่เห็น → วัดผล conversion
  const abShowNew = useMemo(() => {
    const frozen = frozenVariantOf('new_sections_v1');
    if (frozen) return showNewSections(frozen as LandingVariant);
    return showNewSections(currentLandingVariant());
  }, []);
  const [showSticky, setShowSticky] = useState(false);   // sticky CTA มือถือ (โผล่หลังเลื่อนพ้น hero)
  const [stickyClosed, setStickyClosed] = useState(false);
  const [navHover, setNavHover] = useState(false);
  const [guestHover, setGuestHover] = useState(false);

  // ── ธีมหน้า Landing (เข้ม/มินิมอล) — ผู้ใช้กดเลือกเอง, บันทึกลง localStorage เดียวกับในแอป ──
  const [theme, setThemeState] = useState<ThemeId>(() => readTheme());
  const C = theme === 'minimal' ? LIGHT_C : DARK_C;
  const toggleTheme = () => {
    const nx = nextTheme(theme);
    setTheme(nx);            // บันทึก + ตั้ง data-theme บน <html> (ให้ในแอปสลับตามด้วย)
    setThemeState(nx);
    track('theme_changed', { theme: nx, where: 'landing' });
  };

  // Dynamic hero (Hyper-Personalization) — เลือก hero ตาม signal ของคนที่เข้ามา (UTM/referrer)
  // → ยิงตรงแก่นอารมณ์ + ดันเข้า 2 ทาง: เปิดร้าน (seller) / เริ่มธุรกิจ (newbie·owner) · default = ทั่วไป
  const hero = useMemo(() => {
    try { return pickHeroVariant(window.location.search, document.referrer); }
    catch { return pickHeroVariant(''); }
  }, []);
  useEffect(() => { track('landing_hero_variant', { seg: hero.seg }); }, [hero.seg]);

  // วัดความลึกของความสนใจ (scroll depth + dwell + exit + rage) — PDPA-safe · first-party funnel
  // ตอบ "คนค้างตรงไหน · หยุดดูนานไหม · ไม่กดสมัคร" ทั้งใน GA และแผงแอดมิน (ผูก seg เพื่อแยกตามแคมเปญ)

  // A/B ทดสอบพาดหัว (เฉพาะ seg 'default' = คนที่ยังไม่ระบุกลุ่ม) — assign คงที่ต่อ browser
  const heroAb = useMemo<HeroAb | null>(() => {
    if (hero.seg !== 'default') return null;
    try {
      let id = localStorage.getItem('ceo_ai_ab');
      if (!id) { id = 'ab-' + Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('ceo_ai_ab', id); }
      return heroAbVariant(id);
    } catch { return null; }
  }, [hero.seg]);
  useEffect(() => { if (heroAb) track('hero_ab_exposed', { variant: heroAb }); }, [heroAb]);

  // A/B ลำดับบล็อก landing — "อธิบายระบบก่อน" vs "โชว์ดีมานด์/ROI ก่อน" (ทดสอบทุก seg)
  // ตอบ pain "ไม่เข้าใจระบบ → ไม่กล้าสมัคร" · เนื้อหาครบเท่ากันทั้งคู่ ต่างแค่ลำดับ (ซื่อสัตย์)
  const layoutAb = useMemo<LayoutAb>(() => {
    // เคารพแผนการทดลอง: ชุดที่ถูกหยุดต้องใช้ค่าตั้งต้นคงที่ ไม่สุ่มต่อ
    // (หยุดเพราะทดสอบของใต้ครึ่งหน้า ซึ่งคนเลื่อนถึงแค่ 1 ใน 60 — ดู experimentPlan.ts)
    const frozen = frozenVariantOf('layout');
    if (frozen === 'explain_first' || frozen === 'proof_first') return frozen;
    try { return layoutAbVariant(getBrowserAbId()); } catch { return 'explain_first'; }
  }, []);
  useEffect(() => { track('layout_ab_exposed', { variant: layoutAb }); }, [layoutAb]);

  // วางไว้หลัง heroAb/layoutAb ประกาศแล้ว — ผูกกลุ่ม A/B ทุกตัวเข้าฐานข้อมูลเรา
  // (เดิม hero/layout ส่งเข้า GA อย่างเดียว แอดมินในระบบอ่านผลไม่ได้เลย)
  useLandingTrace(hero.seg, true, heroAb ?? undefined, layoutAb);

  // ── Dynamic Persona: เว็บปรับตาม "พฤติกรรมจริง" (Dark AI Marketing #5/#6/#7) ──
  // นับการมาเยือน + อ่านสัญญาณสะสม (นิรนาม/PDPA) → เลือกข้อความส่วนตัวใต้ hero
  // persona ตัดสินที่ mount ครั้งเดียว (ไม่เด้งกลางสกรอลล์) — สัญญาณรอบนี้มีผลรอบถัดไป
  const [persona, setPersona] = useState<PersonaView | null>(null);
  useEffect(() => {
    try {
      const b = loadBehavior(Date.now());
      const p = derivePersona(b, Date.now());
      if (p) { setPersona(p); track('persona_banner_shown', { persona: p.id, visits: b.visits }); }
    } catch { /* noop */ }
  }, []);

  // เก็บสัญญาณ "เลื่อนถึงส่วนแพ็กเกจ" = intent ราคา (มีผลกับ persona รอบหน้า)
  const pricingRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = pricingRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) { persistSignal('reachedPricing'); io.disconnect(); }
    }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // hero ที่ใช้แสดงจริง — ถ้าอยู่ในกลุ่ม A/B ทับพาดหัว/ประโยคเปิดด้วย copy ของกลุ่มนั้น
  const heroCopy = heroAb ? { ...hero, ...HERO_AB_COPY[heroAb] } : hero;
  // กดปุ่มหลัก → จำเป้าหมายไว้ให้แอปพาไปหน้าถูก (ข้าม GoalChooser) แล้วเข้าโหมดที่เหมาะ
  const enterWithGoal = () => {
    try {
      if (hero.goal && hero.page) {
        localStorage.setItem('ceo_ai_goal', hero.goal);
        localStorage.setItem('ceo_ai_goal_page', hero.page);
      }
    } catch { /* noop */ }
    const ab = heroAb ?? '-';
    markLandingCta(); // funnel: กด CTA หลัก
    if (onTryGuest) { track('landing_cta_click', { cta: 'hero_try_guest', seg: hero.seg, ab, layout: layoutAb }); onTryGuest(); }
    else { markLandingSignup(); track('landing_cta_click', { cta: 'hero_free_trial', seg: hero.seg, ab, layout: layoutAb }); onGetStarted(); }
  };

  // Challenger headline — สลับ content 2 ครั้ง/วัน ที่เวลาไทย 11:00 และ 20:00 (เช็คทุกนาที)
  const [challenger, setChallenger] = useState(() => currentChallenger(Date.now()));
  useEffect(() => {
    const tick = () => setChallenger(currentChallenger(Date.now()));
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  // รีวิวจริงจากสมาชิก (อนุมัติแล้ว) — ถ้ายังไม่มี ไม่โชว์ section (ไม่สร้าง social proof ปลอม)
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  useEffect(() => { listApprovedTestimonials(12).then(setTestimonials).catch(() => {}); }, []);

  // sticky CTA มือถือ: โผล่เมื่อเลื่อนพ้น hero + คุกกี้แบนเนอร์ปิดแล้ว (กันซ้อนแถบคุกกี้ fixed bottom)
  useEffect(() => {
    const consented = () => { try { return !!localStorage.getItem('ceo_ai_cookie_consent'); } catch { return true; } };
    const onScroll = () => setShowSticky(window.scrollY > 680 && consented());
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const agg = aggregateRating(testimonials);

  return (
    <LandingThemeCtx.Provider value={theme}>
    <div style={{ minHeight: '100vh', backgroundColor: C.bg, color: C.white, fontFamily: "'Kanit', sans-serif", overflowX: 'hidden' }}>

      {/* ─── โหมดพรีวิว (สมาชิกเปิดดูหน้าแนะนำ) — ปุ่มกลับเข้าแอป ─── */}
      {onExitPreview && (
        <div style={{ position: 'sticky', top: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '10px 16px', background: C.amber5, color: C.dark }}>
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>👀 กำลังดูหน้าแนะนำ (สำหรับแชร์ให้เพื่อน) — นี่คือหน้าที่คนใหม่จะเห็น</span>
          <button onClick={onExitPreview}
            style={{ padding: '8px 18px', borderRadius: 8, border: 'none', background: C.dark, color: '#fff', fontFamily: 'inherit', fontWeight: 700, fontSize: 13.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            ← กลับเข้าแอป
          </button>
        </div>
      )}

      {/* ─── Nav ─── */}
      <nav className="lp-nav" style={{ position: 'sticky', top: 0, zIndex: 50, borderBottom: `1px solid ${C.border}`, backgroundColor: C.navBg, backdropFilter: 'blur(12px)', padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 60 }}>
        <span className="lp-nav-brand" style={{ fontWeight: 700, fontSize: 18, color: C.cyan4, letterSpacing: '-0.5px' }}>
          CEO AI Thailand
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <a href="#pricing" style={{ color: C.slate4, fontSize: 14, textDecoration: 'none', padding: '8px 12px' }}>แพ็กเกจ</a>
          {/* สลับธีม เข้ม/มินิมอล — ให้ผู้ใช้เลือกโหมดอ่านสบายตา (เคารพความชอบ = ลด friction) */}
          <button
            onClick={toggleTheme}
            title={`สลับเป็นธีม “${themeLabel(nextTheme(theme))}”`}
            aria-label={`สลับธีม ปัจจุบัน ${themeLabel(theme)}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 8, border: `1px solid ${C.border2}`, background: 'transparent', color: C.slate4, fontFamily: 'inherit', fontWeight: 600, fontSize: 14, cursor: 'pointer', transition: 'all .2s' }}
          >
            <span aria-hidden="true">{themeIcon(nextTheme(theme))}</span>
            <span className="lp-nav-theme-label" style={{ display: 'inline' }}>{themeLabel(nextTheme(theme))}</span>
          </button>
          <button
            onClick={() => { markLandingSignup(); track('landing_cta_click', { cta: 'nav_signup', layout: layoutAb }); onGetStarted(); }}
            onMouseEnter={() => setNavHover(true)}
            onMouseLeave={() => setNavHover(false)}
            style={{ padding: '8px 20px', borderRadius: 8, border: `1px solid ${C.cyan5}`, background: navHover ? 'rgba(6,182,212,0.15)' : 'transparent', color: C.cyan4, fontFamily: 'inherit', fontWeight: 600, fontSize: 14, cursor: 'pointer', transition: 'all .2s' }}
          >
            เข้าสู่ระบบ
          </button>
        </div>
      </nav>

      {/* ─── Challenger banner (สลับ 11:00 / 20:00 เวลาไทย · จุดยืน co-opetition) ─── */}
      {/* 🔴 ซ่อนบนมือถือ (20 ส.ค. 2569): กิน 63px ของจอแรก และข้อความซ้ำกับ hero อยู่แล้ว
          จอแรกบนมือถือมีที่จำกัดมาก ต้องเก็บไว้ให้ "เครื่องคำนวณ" ซึ่งเป็นของที่ใช้ได้จริง */}
      <div className="lp-promo-strip" style={{ borderBottom: `1px solid ${C.border}`, background: 'linear-gradient(90deg, rgba(245,158,11,0.10), rgba(6,182,212,0.10))', padding: '10px 20px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, textAlign: 'center' }}>
        <span style={{ flex: 'none', background: C.amber5, color: '#020617', fontWeight: 800, fontSize: 11, padding: '3px 9px', borderRadius: 999 }}>SME</span>
        <span key={challenger} style={{ color: C.white, fontSize: 14, fontWeight: 600, lineHeight: 1.5, animation: 'lpFadeIn .5s ease' }}>{challenger}</span>
      </div>
      <style>{`@keyframes lpFadeIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
        /* มือถือ: h1 ใหญ่ → ลด h1 + ไหลจากบน ให้เนื้อหาชิ้นถัดไปขึ้นมาอยู่ในจอแรกให้ได้มากที่สุด */
        /* 🔴 เคยเว้น padding-bottom 200px แล้ว 104px ไว้ "กันแถบคุกกี้บังปุ่ม" — ผิดโดยโครงสร้าง
           แถบคุกกี้ position:fixed บัง "ก้นจอ" ไม่ใช่ "ก้น hero" ⇒ เว้นเท่าไรก็ไม่ช่วย
           วัดจริง iPhone 390x664: เว้น 104px แล้วปุ่มยังถูกบัง 34px อยู่ดี แถมกินจอแรกไป 104px
           ที่ถูกคือกันที่ท้าย <body> — ย้ายไปทำใน CookieConsent.tsx แล้ว (20 ส.ค. 2569) */
        @media (max-width: 768px) {
          .lp-hero { min-height: auto !important; justify-content: flex-start !important; padding-top: 12px !important; padding-bottom: 10px !important; }
          .lp-hero-h1 { font-size: 30px !important; }
          /* บีบ "ตัวหนังสือรอง" ในจอแรกให้แน่นขึ้น — ไม่ตัดข้อความสักคำ แค่ขนาด/ระยะบรรทัดบนมือถือ
             (พาดหัวคงขนาดเดิม เพราะเป็นชิ้นเดียวที่ต้องอ่านออกจากระยะแขน) */
          .lp-hero > p:first-of-type { font-size: 15.5px !important; line-height: 1.55 !important; margin-bottom: 10px !important; }
          .lp-hero .lp-hero-h1 { margin-bottom: 8px !important; }
          .lp-hero > div:first-of-type + div { font-size: 12px !important; padding: 5px 12px !important; letter-spacing: 0 !important; margin-bottom: 8px !important; }
          /* ปุ่ม CTA หลัก: 18px + padding 16/40 = สูง 123px บนมือถือ (ตกบรรทัด 2 บรรทัด)
             ย่อเหลือ 16px + padding 13/20 = ยังเป็นเป้ากดที่ใหญ่กว่าเกณฑ์ 44px มาก
             แต่คืนพื้นที่ให้เครื่องคำนวณโผล่ขึ้นมา "เหนือแถบคุกกี้" ได้ */
          .lp-hero > div:last-of-type button { font-size: 16px !important; padding: 13px 20px !important; }
          .lp-hero > div:last-of-type > div { font-size: 12px !important; margin-top: 8px !important; }
          .lp-promo-strip { display: none !important; }
        }

        /* 🔴 จอที่แคบกว่า 390px ยังไม่พ้นขอบจอ — วัดจริง 20 ส.ค. 2569 (worst case seg=food)
           ก่อนแก้: iPhone SE 320x568 พาดหัวเครื่องคำนวณเกินไป 263px · Android 360x640 เกิน 111px
                   iPhone 8 375x667 เกิน 26px  ⇐ เครื่องที่ยังมีคนใช้เยอะ ไม่ใช่แค่ SE
           สาเหตุ: ตัวอักษรขนาดเดิมตกบรรทัดมากขึ้นตามความกว้างที่หายไป
                   (h1 ที่ 390px = 3 บรรทัด · ที่ 320px = 5 บรรทัด) — hero จึงสูงขึ้นทั้งที่จอเตี้ยลง
           แก้เป็น 2 ชั้นตามความกว้าง ไม่ใช่ชั้นเดียว เพราะ 375px มีที่เหลือเยอะกว่า 320px มาก
           ⇒ บีบเท่ากันหมด = 375px ถูกย่อเกินจำเป็นโดยไม่ได้อะไรเพิ่ม */
        @media (max-width: 389px) {
          /* 🔴 nav ล้นอยู่แล้วตั้งแต่ก่อนแก้ (ปุ่มสูง 62px ในแถบสูง 60px · แบรนด์ตก 2 บรรทัด)
             แก้ที่ "เนื้อหาในแถบ" ไม่ใช่บังคับความสูงแถบ — บังคับความสูงคือซ่อนอาการ ไม่ใช่แก้เหตุ */
          .lp-nav { padding-left: 14px !important; padding-right: 14px !important; }
          .lp-nav-brand { font-size: 15px !important; white-space: nowrap !important; }
          .lp-nav > div { gap: 6px !important; }
          .lp-nav a, .lp-nav button { font-size: 12.5px !important; padding: 6px 9px !important; }
          .lp-hero { padding-top: 8px !important; padding-bottom: 6px !important; }
          .lp-hero .lp-hero-h1 { font-size: 26px !important; line-height: 1.2 !important; margin-bottom: 7px !important; }
          .lp-hero > p:first-of-type { font-size: 14px !important; line-height: 1.45 !important; margin-bottom: 7px !important; }
          .lp-hero > div:first-of-type + div { font-size: 11px !important; padding: 3px 9px !important; margin-bottom: 6px !important; }
          .lp-hero > div:last-of-type button { font-size: 15px !important; padding: 11px 16px !important; }
          .lp-hero > div:last-of-type > div { font-size: 11px !important; margin-top: 5px !important; line-height: 1.4 !important; }
          /* กฎของเครื่องคำนวณอยู่ที่นี่ด้วย เพราะมันถูกใช้เฉพาะบนหน้านี้ และต้องคิดพร้อมกับ hero
             (แยกไฟล์แล้วจะกลายเป็นสองที่ที่ต้องแก้พร้อมกัน — เคยพลาดแบบนั้นมาแล้ว) */
          .pqc-section { padding-top: 4px !important; }
          .pqc-section > div { padding-top: 8px !important; }
          .pqc-section h2 { font-size: 19px !important; line-height: 1.28 !important; margin-bottom: 5px !important; }
        }

        /* ชั้นที่ 2 — จอ 320px (iPhone SE) บีบเพิ่มอีกชั้น เพราะยังเกินอยู่ 150px หลังชั้นแรก */
        @media (max-width: 340px) {
          /* 320px: ป้ายชื่อธีมไม่พอที่จริง ๆ — เหลือไอคอนอย่างเดียว ปุ่มยังกดได้เหมือนเดิม
             และยังมี aria-label บอกว่ามันคืออะไร (ไม่ได้ตัดฟังก์ชันทิ้ง แค่ไม่แสดงตัวหนังสือ) */
          .lp-nav-brand { font-size: 13.5px !important; }
          .lp-nav a, .lp-nav button { font-size: 11.5px !important; padding: 5px 7px !important; }
          .lp-nav-theme-label { display: none !important; }
          .lp-hero { padding-top: 5px !important; padding-bottom: 5px !important; }
          .lp-hero .lp-hero-h1 { font-size: 22px !important; margin-bottom: 6px !important; }
          .lp-hero > p:first-of-type { font-size: 13px !important; line-height: 1.42 !important; margin-bottom: 6px !important; }
          .lp-hero > div:first-of-type + div { font-size: 10.5px !important; padding: 2px 8px !important; margin-bottom: 5px !important; }
          .lp-hero > div:last-of-type button { font-size: 15px !important; padding: 10px 13px !important; }
          .lp-hero > div:last-of-type > div { font-size: 10.5px !important; margin-top: 4px !important; line-height: 1.35 !important; }
          .pqc-section > div { padding-top: 4px !important; }
          .pqc-section h2 { font-size: 18.5px !important; margin-bottom: 4px !important; }
        }`}</style>

      {/* ⏰ ประกาศชั่วคราว (หายเองหลัง 30 ส.ค. 2569) — เหนือ hero และ **ไม่ติด data-sec**
          เพื่อไม่ให้ไปแทรกระหว่าง hero กับเครื่องคำนวณ และไม่รบกวนจังหวะอารมณ์ของหน้า */}
      <SimNotice />

      {/* ─── Hero ─── */}
      <section data-sec="hero" className="lp-hero" style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 'calc(90vh - 60px)', padding: '80px 24px', textAlign: 'center' }}>
        {/* Glow */}
        <div style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: 600, height: 600, background: 'radial-gradient(circle, rgba(6,182,212,0.15) 0%, transparent 70%)', pointerEvents: 'none', borderRadius: '50%' }} />

        <div style={{ display: 'inline-block', padding: '6px 16px', borderRadius: 100, border: `1px solid rgba(6,182,212,0.4)`, background: 'rgba(6,182,212,0.08)', color: C.cyan4, fontSize: 13, fontWeight: 500, marginBottom: 28, letterSpacing: '0.05em' }}>
          {heroCopy.badge}
        </div>

        <h1 className="lp-hero-h1" style={{ fontSize: 'clamp(36px, 6vw, 72px)', fontWeight: 700, lineHeight: 1.15, marginBottom: 24, maxWidth: 820 }}>
          {heroCopy.h1a}<br />
          <span style={{ color: C.cyan4 }}>{heroCopy.h1bLines.map((ln, i) => (
            <span key={i}>{ln}{i < heroCopy.h1bLines.length - 1 && <br />}</span>
          ))}</span>
        </h1>

        <p style={{ fontSize: 18, color: C.slate4, marginBottom: 16, maxWidth: 620, lineHeight: 1.7 }}>
          <strong style={{ color: C.white }}>{heroCopy.subLead}</strong><br />
          {heroCopy.subRest}
        </p>
        <div style={{ position: 'relative', display: 'inline-block' }}>
          {/* Guest-first: ปุ่มหลัก = "ลองเลยไม่ต้องสมัคร" (ลด friction ก่อนเห็นคุณค่า) · สมัคร = ปุ่มรอง
              โหมด local (ไม่มี onTryGuest) → ปุ่มหลักเป็นสมัครเหมือนเดิม */}
          <button
            onClick={enterWithGoal}
            onMouseEnter={() => setCtaHover(true)}
            onMouseLeave={() => setCtaHover(false)}
            style={{
              padding: '16px 40px',
              borderRadius: 12,
              border: 'none',
              background: ctaHover ? C.amber4 : C.amber5,
              color: C.dark,
              fontFamily: 'inherit',
              fontWeight: 700,
              fontSize: 18,
              cursor: 'pointer',
              transition: 'all .2s',
              transform: ctaHover ? 'scale(1.05)' : 'scale(1)',
              boxShadow: '0 0 32px rgba(245,158,11,0.45)',
            }}
          >
            {heroCopy.ctaLabel || (onTryGuest ? '⚡ ลองเลย — ไม่ต้องกรอกอะไรสักช่อง' : 'เริ่มสร้างธุรกิจของผม — ฟรี 15 วัน →')}
          </button>
          <div style={{ marginTop: 12, color: C.slate5, fontSize: 13 }}>
            {onTryGuest
              ? 'ไม่ต้องล็อกอิน · ใช้ได้ทันที · เก็บงานที่ทำไว้ทีหลังได้'
              : 'ไม่ต้องใช้บัตรเครดิต · กรอกแค่ชื่อกับอีเมล · ใช้งานได้ทันที ไม่ต้องรออนุมัติ'}
          </div>
        </div>
      </section>

      {/* ─── Matchmaker VP band — ไม่ใช่แค่ "สร้างร้าน" แต่ "จับคู่" ให้ (แก้ pain รอ walk-in) ─── */}
      {/* 🔴 ย้ายขึ้นมาไว้ใต้ hero ทันที (20 ส.ค. 2569)
          เดิมอยู่ถัดจาก positioning = ลงไปเกือบ 2 หน้าจอบนมือถือ (hero สูง 90vh)
          แต่ข้อมูลจริงของเราเอง: ผู้เข้าชม 72 คน **เลื่อนเกินครึ่งหน้าแค่ 2 คน (2.8%)**
          ⇒ เครื่องมือที่เป็นคุณค่าชิ้นแรกของเว็บ ถูก 97% ของคนที่มาไม่เคยเห็น
          ยืนยันด้วยการเดินระบบจริงบน iPhone 390px (ต้องเลื่อนผ่าน hero เต็มจอ + positioning ก่อน) */}
      <div data-sec="quickcheck"><ProductQuickCheck onGetStarted={onQuickcheckSignup ?? onGetStarted} /></div>

      {/* 🔴 ย้ายลงมาจาก hero (20 ส.ค. 2569 — เจ้าของเลือกทางเลือก A)
          เดิม hero มี CTA ซ้อนกัน 3 ชั้น รวม 318px ⇒ ดันเครื่องคำนวณจมใต้ขอบจอ
          วัดจริง: ผู้เข้าชม 75 คน · คนที่เคยเห็นเครื่องคำนวณ = **0**
          ⇒ ย้าย 2 ตัวเลือกรองลงมาไว้ "หลัง" ของที่ใช้ได้จริง — ไม่ได้ลบ ใครอยากได้ยังเจอ
          (ลำดับนี้ตรงกับหลักของโปรเจกต์: ให้ก่อน ขอทีหลัง) */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '4px 24px 40px', textAlign: 'center' }}>
        {/* loss aversion (ซื่อสัตย์ — ไม่ขู่ปลอม): ต้นทุนของการยังไม่เริ่ม
            🔴 ย้ายลงมาจาก hero (20 ส.ค. 2569) — 2 เหตุผล:
              ① วัดจริง: บรรทัดนี้กินจอแรกบนมือถือ 54px ⇒ ดันพาดหัวเครื่องคำนวณจมใต้แถบคุกกี้
              ② มันได้ผลกว่าตรงนี้ — คนเพิ่งเห็น "กำไรจริง" ของตัวเองไปหมาด ๆ
                 คำว่า "เวลาที่หายไป" จึงมีตัวเลขรองรับ ไม่ใช่คำขู่ลอย ๆ ก่อนเห็นอะไรเลย */}
        <p style={{ fontSize: 14.5, color: C.slate5, margin: '4px 0 6px', maxWidth: 560, lineHeight: 1.6 }}>
          ⏳ ทุกวันที่ยังทำเองทุกอย่าง คือเวลาที่เอาไปโตธุรกิจได้...ที่หายไปเรื่อย ๆ
        </p>
        {onTryGuest && (
          <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <button
              onClick={() => { markLandingSignup(); track('landing_cta_click', { cta: 'hero_signup', layout: layoutAb }); onGetStarted(); }}
              onMouseEnter={() => setGuestHover(true)}
              onMouseLeave={() => setGuestHover(false)}
              style={{
                padding: '13px 30px', borderRadius: 12,
                border: `1.5px solid ${C.cyan5}`,
                background: guestHover ? 'rgba(6,182,212,0.16)' : 'rgba(6,182,212,0.06)',
                color: C.cyan3, fontFamily: 'inherit', fontWeight: 700, fontSize: 16,
                cursor: 'pointer', transition: 'all .2s',
              }}
            >
              หรือ เปิดพื้นที่ทำงานของผม — ฟรี 15 วัน ไม่ต้องใช้บัตร →
            </button>
            <span style={{ color: C.slate5, fontSize: 12.5 }}>กรอกแค่ชื่อกับอีเมล · งานที่ทำไว้จะถูกเก็บให้ · ยกเลิกเมื่อไหร่ก็ได้</span>
            </div>
        )}
          {/* ทางเลือกรอง (ร้านฝากขาย) — ลดจากปุ่มเด่นเป็นลิงก์ subtle เพื่อโฟกัส CTA หลัก (ลด decision paralysis) */}
        <div style={{ marginTop: 22 }}>
          <a
            href="/shop"
            onClick={() => { markLandingCta(); track('landing_cta_click', { cta: 'hero_shop_signup', layout: layoutAb }); }}
            style={{ color: C.slate5, fontSize: 13.5, textDecoration: 'none', borderBottom: `1px dashed ${C.border}`, paddingBottom: 1 }}
          >
            หรือแค่อยากเปิดร้านฝากขายสินค้า? 🏪 เริ่มฟรี · รายวัน ฿19
          </a>
        </div>
      </div>

      <section data-sec="positioning" style={{ padding: '0 24px' }}>
        <div style={{ maxWidth: 920, margin: '0 auto', borderRadius: 16, border: `1px solid ${C.border}`, background: C.bg2, padding: '22px 24px' }}>
          <div style={{ textAlign: 'center', fontSize: 'clamp(17px, 2.4vw, 22px)', fontWeight: 800, color: C.white, marginBottom: 4 }}>
            ไม่ใช่แค่ “สร้างบริษัท AI” — <span style={{ color: C.cyan4 }}>AI หาลูกค้าและคู่ค้ามาจับคู่ให้</span>
          </div>
          <div style={{ textAlign: 'center', color: C.slate4, fontSize: 14, marginBottom: 18, lineHeight: 1.6 }}>
            แก้ pain “ต้องรอลูกค้า walk-in” — ระบบจับคู่ธุรกิจของคุณกับดีมานด์ที่รออยู่จริง
          </div>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
            {[
              ['🛒', 'หาลูกค้าให้', 'จับคู่ร้านกับกลุ่มผู้บริโภคที่ “ใช่” + บอกช่องทางหาเจอ'],
              ['🤝', 'หาคู่ค้า / ซัพพลายเออร์', 'จับคู่ตาม “ต้องการ ↔ มีให้” พร้อมเหตุผลที่จับคู่'],
              ['📈', 'เห็นดีมานด์ที่รออยู่', 'ใบขอราคา (RFQ) จริงในระบบ = มีคนกำลังหาสินค้า/บริการ'],
            ].map(([ic, t, d]) => (
              <div key={t} style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: '14px 16px', background: C.bg3 }}>
                <div style={{ fontSize: 22, marginBottom: 6 }}>{ic}</div>
                <div style={{ fontWeight: 800, color: C.white, fontSize: 15, marginBottom: 4 }}>{t}</div>
                <div style={{ color: C.slate4, fontSize: 13, lineHeight: 1.55 }}>{d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── ประตูหน้า: กรอกตัวเลขสินค้า → เห็นกำไรจริงทันที (ไม่เรียก AI · ไม่ต้องสมัคร) ───
           วางสูงที่สุดโดยตั้งใจ — ข้อมูลจริง 11–15 ส.ค. 2569 บอกว่าผู้เข้าชมจากโซเชียล 28 คน
           มี max_scroll = 0 ทั้ง 28 คน · อะไรที่อยู่ล่าง fold เท่ากับไม่มี */}
      <div data-sec="returning"><ReturningGreeting onGetStarted={onGetStarted} /></div>

      {/* ─── 15 วันฟรีจะเกิดอะไรขึ้น — ตอบข้อกังวลจริง "เสียเวลาแล้วไม่ได้อะไร" ───
           วางต่อจากประตูหน้าทันที: เห็นตัวเลขของตัวเองแล้ว → เห็นว่าเดินต่อยังไง → ค่อยกดเริ่ม */}
      <div data-sec="roadmap"><TrialRoadmap onGetStarted={onGetStarted} /></div>

      {/* ─── "ก็ถาม ChatGPT เอาก็ได้" — คู่แข่งตัวจริง ต้องตอบก่อนที่เขาจะคิดเอง ───
           เจ้าของชี้เอง 16 ส.ค. 2569 ว่ากลุ่มเป้าหมายแยกไม่ออกระหว่างระบบเรากับแชต */}
      <div data-sec="why_not_chatgpt"><WhyNotChatGpt onGetStarted={onGetStarted} /></div>

      {/* ─── A/B holdout: 2 ส่วนใหม่แสดงเฉพาะกลุ่ม 'show' (control ไม่เห็น) เพื่อวัดผล conversion จริง ─── */}
      {abShowNew && (
        <>
          {/* ลองใช้ AI จริงทันที (ไม่ต้องสมัคร) — แก้ pain "คิดว่าต้องสมัครถึงใช้ AI ได้" (PLG aha) */}
          <div data-sec="try_ai"><GuestAiTry onGetStarted={onGetStarted} /></div>
          {/* objection handling: จัดการความกลัว AI (ใช้ไม่เป็น/ถูกต้องไหม/ไม่เคยใช้) */}
          <div data-sec="why_trust_ai"><WhyTrustAi onGetStarted={onGetStarted} /></div>
        </>
      )}

      {/* 🔀 ย้ายขึ้นมาจากท้ายหน้า 26 ส.ค. 2569 — "อธิบายว่าทำงานยังไง" ควรอยู่ต่อจาก "ทำไมไม่ใช่ ChatGPT"
           ไม่ใช่ไปโผล่หลังราคา · และช่วยไม่ให้ช่วงกลางหน้าโล่งติดกันยาว (emotionalArc.flatnessDebt) */}
      {/* ─── Steps ─── */}
      <section data-sec="how_it_works" style={{ padding: '64px 24px', backgroundColor: C.bg2, borderTop: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          <h2 style={{ textAlign: 'center', fontSize: 32, fontWeight: 700, marginBottom: 12, color: C.white }}>
            เริ่มต้น <span style={{ color: C.cyan4 }}>3 ขั้นตอน</span>
          </h2>
          <p style={{ textAlign: 'center', color: C.slate4, fontSize: 15, maxWidth: 560, margin: '0 auto 44px', lineHeight: 1.6 }}>
            ไม่ต้องตั้งค่าซับซ้อน — เริ่มใน 2 นาที ตอบไม่กี่คำถาม แล้วลงลึกทีละขั้นได้เมื่อพร้อม
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 32 }}>
            {steps.map(s => (
              <div key={s.n} style={{ borderLeft: `3px solid ${C.cyan5}`, paddingLeft: 24 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: C.cyan5, letterSpacing: '0.1em', marginBottom: 8 }}>STEP {s.n}</div>
                <h3 style={{ fontSize: 28, fontWeight: 700, color: C.cyan3, marginBottom: 10 }}>{s.title}</h3>
                <p style={{ color: C.slate4, lineHeight: 1.65, fontSize: 15 }}>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Features ─── */}
      <section data-sec="features" style={{ padding: '80px 24px' }}>
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          <h2 style={{ textAlign: 'center', fontSize: 32, fontWeight: 700, marginBottom: 48 }}>
            ทุกอย่างที่ธุรกิจ<span style={{ color: C.cyan4 }}>ต้องการ</span> — อยู่ที่เดียว
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 24 }}>
            {features.map(f => (
              <div key={f.title} style={{ padding: 24, borderRadius: 12, border: `1px solid ${C.border}`, backgroundColor: C.bg2, transition: 'border-color .2s' }}>
                <div style={{ fontSize: 32, marginBottom: 12 }}>{f.icon}</div>
                <h3 style={{ fontWeight: 600, fontSize: 16, marginBottom: 8, color: C.white }}>{f.title}</h3>
                <p style={{ color: C.slate4, fontSize: 14, lineHeight: 1.6 }}>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── เครื่องมือประเมินตลาดฟรี (interactive · dopamine) — วางใกล้ hero ให้เห็นทันที ─── */}
      <div data-sec="market_sizer"><MarketSizerPanel onGetStarted={onGetStarted} onEngage={() => persistSignal('usedDemand')} /></div>

      {/* ─── Dynamic Persona banner — ปรับตามพฤติกรรมจริง (โปร่งใส/ปิดได้/ลบข้อมูลได้) ─── */}
      {persona && <div data-sec="persona_banner"><PersonaBanner persona={persona} onGetStarted={onGetStarted} onClose={() => setPersona(null)} /></div>}

      {/* 🔀 ย้ายขึ้นมา 26 ส.ค. 2569 — วางต่อจากคำถาม "ปีที่ผ่านมาคุณได้ไปเท่าไหร่" ของเครื่องประเมินตลาด
           คำถามสร้างความตึง → สองบล็อกนี้คือคำตอบว่า "ถ้าเริ่มวันนี้ เห็นอะไรเมื่อไร" (emotionalArc: ตึงแล้วต้องมีของคลาย) */}
      {/* ─── เส้นทางเห็นผล วันที่ 1/3/7/15 (time-to-value จับต้องได้ — บทวิเคราะห์ item #3) ─── */}
      <div data-sec="value_timeline"><ValueTimeline onGetStarted={onGetStarted} /></div>

      {/* ─── AI Skills ที่โตไปกับธุรกิจ — ระบบพัฒนา Skill ให้ + มี Skill ใหม่ตามระดับ ─── */}
      <section data-sec="team" style={{ padding: '80px 24px' }}>
        <div style={{ maxWidth: 960, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', color: C.cyan4, fontSize: 12.5, fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 12 }}>
            AI Skills ที่โตไปกับคุณ
          </div>
          <h2 style={{ textAlign: 'center', fontSize: 'clamp(24px, 3.4vw, 32px)', fontWeight: 700, marginBottom: 12 }}>
            ทีม AI <span style={{ color: C.cyan4 }}>เก่งขึ้นเรื่อย ๆ</span> — ปลดล็อก Skill ใหม่ตามระดับธุรกิจคุณ
          </h2>
          <p style={{ textAlign: 'center', color: C.slate4, fontSize: 16, lineHeight: 1.7, maxWidth: 660, margin: '0 auto 44px' }}>
            ระบบ<strong style={{ color: C.white }}>พัฒนา Skill ให้ต่อเนื่อง</strong> แล้วเสนอให้เลือกตามจุดที่ธุรกิจคุณไปถึง —
            ไม่ใช่จ่ายแล้วจบ แต่มี "ทักษะถัดไป" รอเสมอเมื่อคุณพร้อม
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20 }}>
            {SKILL_STAGES.map((s, i) => (
              <div key={s.stage} style={{ position: 'relative', padding: '26px 22px', borderRadius: 16, border: `1px solid ${i === 1 ? C.cyan5 : C.border2}`, backgroundColor: i === 1 ? 'rgba(6,182,212,0.06)' : C.bg3 }}>
                <div style={{ fontSize: 34, marginBottom: 10 }}>{s.icon}</div>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.cyan4, letterSpacing: '0.08em', marginBottom: 2 }}>ระดับ {i + 1}</div>
                <div style={{ fontWeight: 800, fontSize: 19, color: C.white, marginBottom: 2 }}>{s.stage}</div>
                <div style={{ color: C.slate5, fontSize: 13, marginBottom: 14 }}>{s.desc}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {s.skills.map(sk => (
                    <div key={sk} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 14, color: C.slate4, lineHeight: 1.5 }}>
                      <span style={{ color: C.cyan4, fontWeight: 700, flexShrink: 0 }}>✦</span> {sk}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p style={{ textAlign: 'center', color: C.slate5, fontSize: 13.5, marginTop: 26, lineHeight: 1.6 }}>
            มี Skill ใหม่เพิ่มเข้ามาต่อเนื่อง — เลือกใช้เฉพาะที่ธุรกิจคุณต้องการ "ตอนนี้" ไม่ต้องเก่งทุกอย่างเอง
          </p>
          <div style={{ textAlign: 'center', marginTop: 24 }}>
            <button onClick={() => { track('landing_cta_click', { cta: 'skills_section', layout: layoutAb }); onGetStarted(); }}
              style={{ background: C.amber5, color: C.dark, border: 0, borderRadius: 12, padding: '13px 30px', fontWeight: 800, fontSize: 16, cursor: 'pointer', fontFamily: 'inherit' }}>
              เริ่มจาก Skill แรกของคุณ — ฟรี
            </button>
            <div style={{ marginTop: 14 }}>
              <a href="/skills" onClick={() => track('landing_cta_click', { cta: 'skills_learn_more' })}
                style={{ color: C.cyan4, fontSize: 14, textDecoration: 'none', fontWeight: 600 }}>
                อ่านเพิ่ม: AI Skills ที่โตไปกับธุรกิจ →
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ─── A/B ลำดับบล็อก (layoutAb) — เนื้อหาครบเท่ากันทั้งคู่ ต่างแค่ลำดับ ─── */}
      {/* explainBlock: อธิบายระบบ (TrustBar → วิธีใช้ 30 วิ → สิ่งที่ได้) · proofBlock: ดีมานด์/ROI ของจริง */}
      {(() => {
        const explainBlock = (
          <>
            {/* ─── ทำไมต้องเป็นเรา (Differentiation) ─── */}
            <section data-sec="compare" style={{ padding: '80px 24px', backgroundColor: C.bg2, borderTop: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
              <div style={{ maxWidth: 900, margin: '0 auto' }}>
                <h2 style={{ textAlign: 'center', fontSize: 32, fontWeight: 700, marginBottom: 12 }}>
                  ทำไมต้อง <span style={{ color: C.cyan4 }}>CEO AI Thailand</span> — ไม่ใช่ AI ทั่วไป?
                </h2>
                <p style={{ textAlign: 'center', color: C.slate4, marginBottom: 44, fontSize: 16, maxWidth: 640, margin: '0 auto 44px' }}>
                  AI ทั่วไปตอบคำถามได้ แต่ไม่รู้จักธุรกิจไทยและไม่ลงมือทำงานให้ — เราต่างตรงนี้
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 24 }}>
                  {differentiators.map(d => (
                    <div key={d.title} style={{ padding: 28, borderRadius: 14, border: `1px solid ${C.border2}`, backgroundColor: C.bg3 }}>
                      <div style={{ fontSize: 36, marginBottom: 14 }}>{d.icon}</div>
                      <h3 style={{ fontWeight: 700, fontSize: 18, marginBottom: 10, color: C.white }}>{d.title}</h3>
                      <p style={{ color: C.slate4, fontSize: 14.5, lineHeight: 1.7 }}>{d.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
            {/* Trust bar (Dark AI Marketing #17) — authority/PDPA/risk-reversal ของจริง */}
            <div data-sec="trust_bar"><TrustBar /></div>
            {/* "ระบบทำงานยังไงใน 30 วินาที" (explainer เคลื่อนไหว) — เข้าใจภาพรวมเร็ว */}
            <div data-sec="how_30s"><HowItWorks30 onGetStarted={onGetStarted} /></div>
            {/* คุณจะได้อะไร (pain → gain): แก้ "คนไม่เข้าใจระบบ → ไม่กล้าสมัคร" */}
            <div data-sec="gain_points"><GainPointsPanel seg={hero.seg} onGetStarted={onGetStarted} /></div>


            {/* สารบัญทักษะที่ปรึกษา: มีอะไรบ้าง · เหมาะกับธุรกิจไหน · ขั้นตอนไหน · ราคาเท่าไร */}
            <div data-sec="skills"><SkillShowcase onGetStarted={onGetStarted} /></div>
          </>
        );
        const proofBlock = (
          <>
            {/* Demand/Supply Board (first-party จริง): พิมพ์ธุรกิจ → เห็นดีมานด์ในระบบ */}
            <div data-sec="market_demand"><MarketDemandPanel onGetStarted={onGetStarted} onEngage={() => persistSignal('usedDemand')} /></div>
            {/* ตั้งราคาขาย+กำไร (lead magnet): ต้นทุน+กำไร% → ราคาที่ควรตั้ง */}
            <div data-sec="pricing_calc"><PricingCalcPanel onGetStarted={onGetStarted} onEngage={() => persistSignal('usedRoi')} /></div>
            {/* ROI อย่างง่าย: กรอกตัวเลข → เทียบค่าสมัคร + บทวิเคราะห์ */}
            <div data-sec="roi_calc"><RoiCalculatorPanel onGetStarted={onGetStarted} onEngage={() => persistSignal('usedRoi')} /></div>
            {/* ─── Instant Proof (Black Hole: เห็นค่าก่อนสมัคร) — ย้ายเข้าก้อน "หลักฐาน" 26 ส.ค. 2569 ─── */}
            <div data-sec="instant_preview"><InstantPreview onGetStarted={onGetStarted} /></div>
            {/* ─── Stats ─── */}
            {/* ─── Stats ─── */}
            <section data-sec="credibility_bar" style={{ borderTop: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border}`, backgroundColor: C.bg2, padding: '48px 24px' }}>
              <div style={{ maxWidth: 900, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 32, textAlign: 'center' }}>
                {stats.map(s => (
                  <div key={s.label}>
                    <div style={{ fontSize: 36, fontWeight: 700, color: C.cyan4, marginBottom: 6 }}>{s.value}</div>
                    <div style={{ fontSize: 14, color: C.slate4 }}>{s.label}</div>
                  </div>
                ))}
              </div>
            </section>
          </>
        );
        return layoutAb === 'proof_first'
          ? <>{proofBlock}{explainBlock}</>
          : <>{explainBlock}{proofBlock}</>;
      })()}





      {/* ─── เทียบชัด: ทำเอง vs จ้างคน vs CEO AI (ลดความลังเล — Dark AI Marketing #2/#16) ─── */}
      <div data-sec="value_compare"><ValueCompare onGetStarted={onGetStarted} /></div>



      {/* ─── Social Proof (ซื่อสัตย์: track record ที่ปรึกษาจริง ไม่อ้างจำนวนผู้ใช้ AI) ─── */}
      <section data-sec="consultant_proof" style={{ padding: '64px 24px', textAlign: 'center' }}>
        <p style={{ fontSize: 12, letterSpacing: '0.15em', textTransform: 'uppercase', color: C.cyan5, marginBottom: 14 }}>
          เบื้องหลังระบบ คือทีมที่ปรึกษาตัวจริง
        </p>
        <h3 style={{ fontSize: 'clamp(20px, 3vw, 26px)', fontWeight: 700, color: C.white, lineHeight: 1.5, maxWidth: 720, margin: '0 auto 14px' }}>
          B. Training Consultant ให้คำปรึกษา&วางระบบธุรกิจไทยมาแล้วกว่า{' '}
          <span style={{ color: C.cyan4 }}>500 ราย</span> ตลอด <span style={{ color: C.cyan4 }}>20+ ปี</span>
        </h3>
        <p style={{ color: C.slate4, fontSize: 15.5, lineHeight: 1.7, maxWidth: 640, margin: '0 auto 32px' }}>
          ประสบการณ์วางระบบ · มาตรฐาน ISO/มอก. · PDPA ของจริง ถูกกลั่นลงในระบบ AI นี้ —
          ไม่ใช่ AI ที่เพิ่งเกิดเมื่อวาน แต่มีองค์ความรู้ 20 ปีอยู่เบื้องหลัง
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 12, maxWidth: 820, margin: '0 auto' }}>
          {TRUST_MARKERS.map(m => (
            <div key={m.text} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 16px', borderRadius: 999, border: `1px solid ${C.border2}`, background: C.bg2, color: C.slate4, fontSize: 13.5, fontWeight: 500 }}>
              <span style={{ fontSize: 15 }}>{m.icon}</span> {m.text}
            </div>
          ))}
        </div>
      </section>


      {/* ─── รีวิวจากสมาชิกจริง: แสดงรีวิวที่อนุมัติ (ถ้ามี) + วิดเจ็ตให้ดาว/เขียนรีวิว (แสดงเสมอ) ─── */}
      <section data-sec="testimonials" style={{ padding: '64px 24px' }}>
        <div style={{ maxWidth: 1000, margin: '0 auto' }}>
          <p style={{ fontSize: 12, letterSpacing: '0.15em', textTransform: 'uppercase', color: C.cyan5, marginBottom: 10, textAlign: 'center' }}>
            เสียงจากผู้ใช้จริง
          </p>
          <h3 style={{ fontSize: 'clamp(20px, 3vw, 26px)', fontWeight: 700, color: C.white, lineHeight: 1.4, textAlign: 'center', margin: '0 auto 8px' }}>
            {testimonials.length > 0 ? 'สมาชิกที่ใช้งานจริงพูดถึงเรา' : 'รีวิวจากสมาชิกที่ใช้งานจริง'}
          </h3>
          {agg.count > 0 ? (
            <p style={{ textAlign: 'center', color: C.slate4, fontSize: 14.5, margin: '0 0 32px' }}>
              <span style={{ color: C.amber4, fontSize: 16 }}>{starString(agg.average)}</span>{' '}
              เฉลี่ย <strong style={{ color: C.white }}>{agg.average}</strong>/5 จากรีวิวจริง {agg.count} รายการ
            </p>
          ) : (
            <p style={{ textAlign: 'center', color: C.slate4, fontSize: 14.5, margin: '0 0 8px', lineHeight: 1.6 }}>
              เราแสดงเฉพาะรีวิวจากสมาชิกที่ล็อกอินใช้งานจริง — ยังไม่มีรีวิวขึ้นตอนนี้ เป็นคนแรกได้เลย 👇
            </p>
          )}
          {testimonials.length > 0 && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
                {testimonials.map(t => (
                  <figure key={t.id} style={{ margin: 0, padding: 22, borderRadius: 14, border: `1px solid ${C.border}`, background: C.bg2, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <span style={{ color: C.amber4, fontSize: 15, letterSpacing: 1 }}>{starString(t.rating)}</span>
                    <blockquote style={{ margin: 0, color: C.white, fontSize: 15, lineHeight: 1.7, flex: 1 }}>“{t.body}”</blockquote>
                    <figcaption style={{ color: C.slate4, fontSize: 13.5, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
                      <strong style={{ color: C.cyan3 }}>{t.authorName || 'สมาชิก'}</strong>
                      {t.companyName && <span> · {t.companyName}</span>}
                      {t.role && <div style={{ color: C.slate5, fontSize: 12.5, marginTop: 2 }}>{t.role}</div>}
                    </figcaption>
                  </figure>
                ))}
              </div>
              <p style={{ textAlign: 'center', color: C.slate5, fontSize: 12.5, margin: '24px 0 0' }}>
                ✅ รีวิวทุกชิ้นมาจากสมาชิกที่ล็อกอินใช้งานจริง และผ่านการตรวจก่อนแสดง
              </p>
            </>
          )}

          {/* วิดเจ็ตให้ดาว 1–5 + เขียนรีวิว (สมาชิกส่งได้เลย · ไม่ล็อกอิน = ชวนเข้าสู่ระบบ) */}
          <LandingReviewWidget onGetStarted={onGetStarted} />
        </div>
      </section>

      {/* ─── Lead capture: ดักคนสนใจที่ยังไม่พร้อมสมัคร (First-party data + PDPA) ─── */}
      <div data-sec="lead_capture"><LeadCapture /></div>










      {/* ─── 2 ชั้น: แอปทำเองได้ (เข้าถึงง่าย) · ที่ปรึกษาลึกส่งต่อ B.Training (คลาย correlational: มืออาชีพ↔ถูก) ─── */}
      <section data-sec="self_serve" style={{ padding: '56px 24px' }}>
        <div style={{ maxWidth: 820, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
          <div style={{ padding: '24px 26px', borderRadius: 16, border: `1px solid ${C.cyan5}`, backgroundColor: C.bg2 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.cyan4, letterSpacing: '0.05em', marginBottom: 8 }}>เริ่มเองในแอป · ฿0–1,490/เดือน</div>
            <p style={{ color: C.slate4, fontSize: 14.5, lineHeight: 1.7, margin: 0 }}>
              ลงมือสร้างธุรกิจเองทั้งหมดในราคาที่ SME ไทยเอื้อมถึง — เริ่มฟรี ไม่ต้องผูกบัตร ทำเป็นขั้น ๆ ด้วยตัวเอง
            </p>
          </div>
          <div style={{ padding: '24px 26px', borderRadius: 16, border: `1px solid ${C.border2}`, backgroundColor: C.bg3 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.amber4, letterSpacing: '0.05em', marginBottom: 8 }}>อยากได้ที่ปรึกษาลงลึก?</div>
            <p style={{ color: C.slate4, fontSize: 14.5, lineHeight: 1.7, margin: 0 }}>
              งานที่ต้องมืออาชีพลงมือ (วางระบบ ISO เชิงลึก · ที่ปรึกษาเฉพาะทาง) ส่งต่อผู้เชี่ยวชาญ B. Training 20+ ปี — แยกจากแอป จ่ายเฉพาะเมื่อต้องการ
            </p>
          </div>
        </div>
      </section>

      {/* ─── Pricing ─── */}
      <section data-sec="pricing" id="pricing" ref={pricingRef} style={{ padding: '80px 24px', backgroundColor: C.bg2, borderTop: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
          <h2 style={{ textAlign: 'center', fontSize: 32, fontWeight: 700, marginBottom: 12, color: C.white }}>
            แพ็กเกจ <span style={{ color: C.cyan4 }}>สำหรับทุกขนาดธุรกิจ</span>
          </h2>
          <p style={{ textAlign: 'center', color: C.slate4, marginBottom: 48, fontSize: 16 }}>
            ทดลองฟรี 15 วัน — ไม่ต้องผูกบัตรเครดิต
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
            {plans.map(p => (
              <div key={p.id} style={{
                padding: 32,
                borderRadius: 16,
                border: `2px solid ${p.highlight ? C.cyan5 : C.border}`,
                backgroundColor: p.highlight ? 'rgba(6,182,212,0.06)' : C.bg3,
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
              }}>
                {p.highlight && (
                  <div style={{ position: 'absolute', top: -13, left: '50%', transform: 'translateX(-50%)', background: C.cyan5, color: '#fff', fontSize: 12, fontWeight: 700, padding: '4px 16px', borderRadius: 100, letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
                    แนะนำ
                  </div>
                )}
                <div style={{ fontSize: 18, fontWeight: 700, color: C.white, marginBottom: 4 }}>{p.name}</div>
                <div style={{ color: C.slate4, fontSize: 13, marginBottom: 20 }}>{p.tagline}</div>
                <div style={{ marginBottom: 24 }}>
                  <span style={{ fontSize: 38, fontWeight: 700, color: p.highlight ? C.cyan4 : C.white }}>{p.price}</span>
                  <span style={{ color: C.slate5, fontSize: 14, marginLeft: 4 }}>{p.period}</span>
                </div>
                <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 28px', flexGrow: 1 }}>
                  {p.features.map(f => (
                    <li key={f} style={{ color: C.slate4, fontSize: 14, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ color: C.cyan4, fontWeight: 700, flexShrink: 0 }}>✓</span> {f}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={onGetStarted}
                  style={{
                    width: '100%',
                    padding: '12px 0',
                    borderRadius: 10,
                    border: p.highlight ? 'none' : `1px solid ${C.border2}`,
                    background: p.highlight ? C.cyan5 : 'transparent',
                    color: p.highlight ? C.onCyan : C.slate4,
                    fontFamily: 'inherit',
                    fontWeight: 600,
                    fontSize: 15,
                    cursor: 'pointer',
                    transition: 'all .2s',
                  }}
                >
                  {p.cta}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>



      {/* ─── ผลลัพธ์ที่คุณจะได้ (Outcomes) ─── */}
      <section data-sec="outcomes" style={{ padding: '80px 24px' }}>
        <div style={{ maxWidth: 820, margin: '0 auto' }}>
          <h2 style={{ textAlign: 'center', fontSize: 32, fontWeight: 700, marginBottom: 44 }}>
            ภายในไม่กี่นาที คุณจะได้ <span style={{ color: C.amber4 }}>ผลลัพธ์จริง</span>
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
            {outcomes.map(o => (
              <div key={o.text} style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: '18px 20px', borderRadius: 12, border: `1px solid ${C.border}`, backgroundColor: C.bg2 }}>
                <span style={{ fontSize: 26, lineHeight: 1 }}>{o.icon}</span>
                <span style={{ color: C.white, fontSize: 15.5, lineHeight: 1.6 }}>{o.text}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── เรียนรู้จากเคสธุรกิจจริง (Social proof / content) ─── */}
      <section data-sec="case_studies" style={{ padding: '80px 24px', backgroundColor: C.bg2, borderTop: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border}` }}>
        <div style={{ maxWidth: 900, margin: '0 auto' }}>
          <h2 style={{ textAlign: 'center', fontSize: 32, fontWeight: 700, marginBottom: 12 }}>
            เรียนรู้จาก <span style={{ color: C.cyan4 }}>เคสธุรกิจระดับโลก</span> — แล้วลงมือกับธุรกิจคุณ
          </h2>
          <p style={{ textAlign: 'center', color: C.slate4, marginBottom: 44, fontSize: 16, maxWidth: 640, margin: '0 auto 44px' }}>
            ในระบบมีคลังกรณีศึกษาพร้อมเครื่องมือลงมือจริง (canvas · checklist · สูตร) ให้คุณใช้กับธุรกิจตัวเองได้ทันที
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 18 }}>
            {learnCases.map(c => (
              <div key={c.name} style={{ padding: 22, borderRadius: 12, border: `1px solid ${C.border}`, backgroundColor: C.bg3, textAlign: 'center' }}>
                <div style={{ fontSize: 34, marginBottom: 10 }}>{c.icon}</div>
                <div style={{ fontWeight: 700, fontSize: 15.5, color: C.white, marginBottom: 6 }}>{c.name}</div>
                <div style={{ color: C.slate4, fontSize: 13.5, lineHeight: 1.5 }}>{c.lesson}</div>
              </div>
            ))}
          </div>
          <p style={{ textAlign: 'center', color: C.slate5, marginTop: 28, fontSize: 13.5 }}>…และอีกหลายเคส พร้อมทักษะ (Skill) ที่นำไปใช้ได้จริงในตลาดของระบบ</p>
        </div>
      </section>


      {/* ─── Trust (ทำไม AI เชื่อถือได้) ─── */}
      <section data-sec="trust" style={{ padding: '80px 24px' }}>
        <div style={{ maxWidth: 960, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', color: C.cyan4, fontSize: 12.5, fontWeight: 600, letterSpacing: '0.22em', textTransform: 'uppercase', marginBottom: 12 }}>
            ความน่าเชื่อถือของระบบ AI
          </div>
          <h2 style={{ textAlign: 'center', fontSize: 32, fontWeight: 700, marginBottom: 12 }}>
            AI ที่ <span style={{ color: C.cyan4 }}>ควบคุมได้</span> — ไม่ใช่ AI ที่เดาสุ่ม
          </h2>
          <p style={{ textAlign: 'center', color: C.slate4, fontSize: 16, lineHeight: 1.7, maxWidth: 640, margin: '0 auto 44px' }}>
            6 ชั้นที่ทำให้ AI ของเราช่วย<strong style={{ color: C.white }}>สร้าง &amp; ทำธุรกิจ</strong>ได้อย่างมั่นใจ — สั่งงานได้ ตรวจสอบได้ ไม่เดาสุ่ม
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18 }}>
            {TRUST_PILLARS.map(p => (
              <div key={p.title} style={{ padding: 24, borderRadius: 12, border: `1px solid ${C.border}`, backgroundColor: C.bg3 }}>
                <div style={{ fontSize: 30, marginBottom: 12 }}>{p.icon}</div>
                <div style={{ fontWeight: 700, fontSize: 16, color: C.white, marginBottom: 8 }}>{p.title}</div>
                <div style={{ color: C.slate4, fontSize: 14, lineHeight: 1.55 }}>{p.desc}</div>
              </div>
            ))}
          </div>
          <p style={{ textAlign: 'center', color: C.slate5, marginTop: 28, fontSize: 13.5 }}>
            พัฒนาโดย <strong style={{ color: C.slate4 }}>B. Training Consultant</strong> — ผู้เชี่ยวชาญ ISO / PDPA / มอก. 20+ ปี
          </p>
        </div>
      </section>


      {/* ─── Bottom CTA ─── */}
      <section data-sec="final_cta" style={{ padding: '80px 24px', textAlign: 'center', borderTop: `1px solid ${C.border}`, background: 'radial-gradient(ellipse at center, rgba(6,182,212,0.06) 0%, transparent 70%)' }}>
        <h2 style={{ fontSize: 'clamp(28px, 4vw, 48px)', fontWeight: 700, marginBottom: 16 }}>
          พร้อมจ้าง AI <span style={{ color: C.amber5 }}>ทำงานแทนคุณ</span> แล้วหรือยัง?
        </h2>
        <p style={{ color: C.slate4, marginBottom: 40, fontSize: 16 }}>ทดลองฟรี 15 วัน ไม่ต้องใช้บัตรเครดิต</p>
        <button
          onClick={onGetStarted}
          style={{ padding: '16px 48px', borderRadius: 12, border: 'none', background: C.cyan5, color: C.onCyan, fontFamily: 'inherit', fontWeight: 700, fontSize: 18, cursor: 'pointer', boxShadow: '0 0 32px rgba(6,182,212,0.4)' }}
        >
          เริ่มต้นฟรีเลย →
        </button>
        {/* risk-reversal: การรับประกันคืนเงิน 7 วัน (ลดความกลัวจ่ายแล้วไม่คุ้ม) */}
        <p style={{ color: C.slate5, marginTop: 20, fontSize: 14 }}>
          💯 <strong style={{ color: C.white }}>รับประกันความพอใจ:</strong> จ่ายแล้วไม่พอใจ แจ้งภายใน 7 วัน คืนเงินเต็มจำนวน
        </p>
      </section>

      {/* ─── ชุมชน LINE/Facebook (โชว์เมื่อมี URL จริงใน config — บทวิเคราะห์ item #5) ─── */}
      <div data-sec="community"><CommunityJoin /></div>

      {/* ─── Footer ─── */}
      <footer style={{ borderTop: `1px solid ${C.border}`, padding: '24px', textAlign: 'center', color: C.slate5, fontSize: 13, lineHeight: 1.9 }}>
        เราให้บริการที่ปรึกษามามากกว่า 20 ปีในประเทศไทย ·
        โทร <a href="tel:08178177773" style={{ color: C.cyan4, textDecoration: 'none', fontWeight: 600 }}>081-7817-7773</a>
        <br />
        <a href="/mit24" style={{ color: C.cyan4, textDecoration: 'none' }}>MIT 24 Steps คืออะไร</a> ·{' '}
        <a href="/trust" style={{ color: C.cyan4, textDecoration: 'none' }}>T.R.U.S.T. Framework</a> ·{' '}
        <a href="/faq" style={{ color: C.cyan4, textDecoration: 'none' }}>คำถามที่พบบ่อย</a> ·{' '}
        <a href="/calc" style={{ color: C.cyan4, textDecoration: 'none' }}>คำนวณกำไรสินค้าฟรี</a> ·{' '}
        <a href="/blog" style={{ color: C.cyan4, textDecoration: 'none' }}>บทความ SME</a> ·{' '}
        <a href="/b" style={{ color: C.cyan4, textDecoration: 'none' }}>สารบัญธุรกิจ</a> ·{' '}
        <AiTransparency linkStyle={{ color: C.cyan4, textDecoration: 'none' }} />
        <br />
        {/* 🔎 ประโยคนิยาม entity ที่ **มองเห็นได้จริง** — เครื่องอ่าน title/schema ได้ก็จริง
            แต่ข้อความที่แสดงบนหน้าเป็นสัญญาณคนละชั้น และก่อนหน้านี้คำว่า
            "AI Business Operating System" ไม่ปรากฏในเนื้อหาที่มองเห็นเลยสักที่
            ⚠️ วางที่ footer โดยตั้งใจ — พาดหัวยังต้องเป็น "ปัญหา" ตามกฎที่เจ้าของ freeze ไว้
               (คนที่ไม่รู้ว่าตัวเองมีปัญหา ไม่ค้นชื่อหมวดหมู่) ⇒ พูดกับเครื่องได้โดยไม่แย่งที่พูดกับคน */}
        <p style={{ maxWidth: 720, margin: '0 auto 14px', lineHeight: 1.8 }}>
          <b style={{ color: C.slate4 }}>CEO AI Thailand</b> คือ <b style={{ color: C.slate4 }}>AI Business
          Operating System</b> สำหรับผู้เริ่มต้นธุรกิจและ SME ไทย — ช่วยวางกลยุทธ์ การตลาด คอนเทนต์
          การวัดผล และขั้นต่อไปที่ควรทำ ในระบบเดียว ·{' '}
          <a href="/about" style={{ color: C.cyan4, textDecoration: 'none' }}>เกี่ยวกับเรา</a>
        </p>
        © 2026 CEO AI Thailand · ceoaithailand.org · B. Training Consultant Co., Ltd.
        <br />
        <LegalLinks linkStyle={{ color: C.slate5, textDecoration: 'none' }} />
        <div style={{ marginTop: 16 }}><IsmsBadge /></div>
      </footer>

      {/* ─── Sticky CTA (มือถือ) — recapture ตอนเลื่อน · ปิดได้ · gate ด้วย consent กันซ้อนแถบคุกกี้ ─── */}
      {showSticky && !stickyClosed && (
        <>
          <style>{`@media(min-width:768px){.lp-sticky-cta{display:none!important}}`}</style>
          <div className="lp-sticky-cta" style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 45, display: 'flex', gap: 8, alignItems: 'center', padding: '10px 12px', background: C.navBg, borderTop: `1px solid ${C.border}`, backdropFilter: 'blur(12px)' }}>
            <button onClick={() => { track('landing_cta_click', { cta: 'sticky_mobile', layout: layoutAb }); enterWithGoal(); }}
              style={{ flex: 1, padding: '13px 16px', borderRadius: 10, border: 'none', background: C.amber5, color: C.dark, fontFamily: 'inherit', fontWeight: 800, fontSize: 15.5, cursor: 'pointer', boxShadow: '0 0 20px rgba(245,158,11,0.4)' }}>
              {onTryGuest ? '⚡ เริ่มใช้ฟรี — ไม่ต้องสมัคร' : 'เริ่มฟรี 15 วัน'}
            </button>
            <button onClick={() => setStickyClosed(true)} aria-label="ปิด" style={{ flex: 'none', width: 38, height: 44, borderRadius: 10, border: `1px solid ${C.border}`, background: 'transparent', color: C.slate5, fontSize: 16, cursor: 'pointer', fontFamily: 'inherit' }}>✕</button>
          </div>
        </>
      )}
    </div>
    </LandingThemeCtx.Provider>
  );
}
