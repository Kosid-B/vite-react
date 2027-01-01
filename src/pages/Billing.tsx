import { useEffect, useRef, useState } from 'react';
import type { AppData, PlanId, Invoice, SubStatus } from '../types';
import { promptPayPayload, promptPayQrUrl, baht } from '../utils';
import { BRAND, COMPANY, PAYMENT, TOKENS } from '../config';
import { getAiUsage, PLAN_AI_CALLS, fetchServerUsage, type ServerUsage, fetchServerTokens, type ServerTokens } from '../lib/usage';
import { TOPUP_PACKS, pricePerCall, type TopupPack } from '../lib/topup';
import { TOKEN_PACKS, pricePerMillionThb, type TokenPack } from '../lib/tokenEconomics';
import { GRACE_DAYS, annualPrice } from '../lib/access';
import { foundingEffectivePlan } from '../lib/founding';
import { grantWelcomeKit } from '../lib/welcomeKit';
import { referralLink, REF_REWARD_CALLS } from '../lib/referral';
import { getPendingRef, clearPendingRef, claimReferral } from '../lib/referralClient';
import FoundingBanner from '../components/FoundingBanner';
import { PLAN_COST as COST, BLENDED_CALL_THB } from '../lib/planCost';
import { isSupabaseEnabled, supabase } from '../lib/supabase';
import { submitPaymentSlip, listMyPayments, verifySlip, slipReasonText, submitTopupRequest,
  submitTopupSlip, verifyTopupSlip, submitTokenTopupRequest, cancelStripeSubscription,
  cancelReasonText } from '../lib/payments';
import { track } from '../lib/analytics';
import ExpertEdge from '../components/ExpertEdge';
import { parseStripeManagement, mayStartStripeCheckout, type StripeManagementStatus } from '../lib/stripeSubscriptionManagement';
import { isStripeProductionHost, isStripeQaPreview, stripeCheckoutFunctionName } from '../lib/qaStripePreview';

function addDays(iso: string, n: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + n);
  return d.toISOString();
}
function addMonths(iso: string, n: number): string {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + n);
  return d.toISOString();
}
function thaiDate(iso: string): string {
  return new Date(iso).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' });
}
function daysLeft(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
}

interface Props {
  data: AppData;
  onUpdate: (data: AppData) => void;
  wsId?: string | null;
  /** ติดตั้งสถานะแพ็กที่เซิร์ฟเวอร์ยืนยันแล้ว ลงบนข้อมูลล่าสุดของ workspace นั้น (false = เขียนไม่ได้) */
  onServerSubscription?: (ws: string, sub: AppData['subscription']) => boolean;
}

interface Plan {
  id: PlanId;
  name: string;
  price: number;
  tagline: string;
  apiCalls: number;
  features: string[];
  highlight?: boolean;
  costPerMonth: number;
}

/* ต้นทุน/มาร์จินต่อแพ็ก = แหล่งความจริงเดียว lib/planCost.ts (ใช้ร่วม Analytics/Admin) */

const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'ทดลองใช้ฟรี',
    price: 0,
    tagline: 'ลองใช้ 15 วัน ไม่ต้องผูกบัตรเครดิต',
    apiCalls: 200,
    costPerMonth: 0,
    features: [
      'เอเจนต์ AI สูงสุด 3 ตัว',
      'AI calls 200 ครั้ง (ช่วงทดลอง)',
      'งาน 20 งาน/ช่วงทดลอง',
      'เชื่อมต่อ 1 เครื่องมือ',
      'รองรับภาษาไทยเต็มรูปแบบ',
    ],
  },
  {
    id: 'starter',
    name: 'Starter',
    price: 790,
    tagline: 'เพิ่งเริ่มธุรกิจ — จ่ายเบาๆ เมื่อเริ่มมีรายได้',
    apiCalls: 300,
    costPerMonth: 232,
    features: [
      'ทุกอย่างในแพ็กฟรี',
      'AI calls 300 ครั้ง/เดือน',
      'ซื้อขาย B2B (RFQ) + ออเดอร์',
      'หน้าร้านสาธารณะ + สารบัญธุรกิจ',
      'เอเจนต์ AI สูงสุด 5 ตัว',
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    price: 1490,
    tagline: 'สำหรับ SME ที่ต้องการทีม AI ทำงานจริง',
    apiCalls: 700,
    costPerMonth: 773,
    highlight: true,
    features: [
      'เอเจนต์ AI ไม่จำกัด',
      'AI calls 700 ครั้ง/เดือน',
      'งานในระบบไม่จำกัด',
      'เชื่อมต่อทุกเครื่องมือ',
      'บอร์ดอนุมัติ + แจ้งเตือน',
      'รายงานผลรายสัปดาห์',
    ],
  },
  {
    id: 'scale',
    name: 'Scale',
    price: 5900,
    tagline: 'สำหรับองค์กรที่ต้องการหลายทีม AI พร้อมกัน',
    apiCalls: 5000,
    costPerMonth: 4650,
    features: [
      'ทุกอย่างในแพ็ก Growth',
      'AI calls 5,000 ครั้ง/เดือน',
      '🏢 ปลดล็อกคลัง Skill กลยุทธ์ B.Training ทั้งหมด (มูลค่ารวมหลักหมื่น)',
      'หลายบริษัท AI พร้อมกัน',
      'API ส่วนตัว + Webhook',
      'ใบกำกับภาษีเต็มรูปแบบ',
      'ผู้ดูแลบัญชีเฉพาะ',
    ],
  },
];

// แพ็กรายปี — จ่ายเท่า ~10 เดือน (ประหยัด ~17% และลด churn)
// ที่มาราคา = canonical helper ใน access.ts (annualPrice) กันเลขรายปี drift จาก 2 ที่
const YEARLY_PRICE: Record<PlanId, number> = {
  free: annualPrice('free'), starter: annualPrice('starter'),
  growth: annualPrice('growth'), scale: annualPrice('scale'),
};

const stripeCheckoutEndpoint = stripeCheckoutFunctionName();
const stripeCheckoutEnabled = Boolean(stripeCheckoutEndpoint) && (PAYMENT.stripeLive || isStripeQaPreview());

export default function Billing({ data, onUpdate, wsId, onServerSubscription }: Props) {
  // PLG: usage meter + referral link
  const [refCopied, setRefCopied] = useState(false);
  // usage: ใช้ค่าจริงจาก server (นับต่อ workspace + รวม top-up) ถ้าออนไลน์ · fallback localStorage
  const [srvUsage, setSrvUsage] = useState<ServerUsage | null>(null);
  useEffect(() => { fetchServerUsage().then(setSrvUsage); }, []);
  // token meter (โมเดลใหม่) — โหลดเฉพาะเมื่อ TOKENS.live (ไม่งั้นมิเตอร์ยังเป็น "จำนวน call" ตามที่ server บังคับจริง)
  const [srvTokens, setSrvTokens] = useState<ServerTokens | null>(null);
  useEffect(() => { if (TOKENS.live) fetchServerTokens().then(setSrvTokens); }, []);
  const tokUsed = srvTokens?.used ?? 0;
  const tokQuota = srvTokens?.quota ?? 0;
  const tokPct = tokQuota > 0 ? Math.min(100, Math.round((tokUsed / tokQuota) * 100)) : 0;
  const aiUsed = srvUsage ? srvUsage.used : getAiUsage().count;
  // โควตา: Founding Member ที่จ่าย Starter → ใช้โควตาระดับ Growth (700)
  const aiQuota = srvUsage ? srvUsage.quota : PLAN_AI_CALLS[foundingEffectivePlan(data.subscription.plan, data.foundingMember, new Date())];
  const aiPct = aiQuota > 0 ? Math.min(100, Math.round((aiUsed / aiQuota) * 100)) : 0;
  // ref code = workspace id (attribute ฝั่ง server) · local mode ไม่มี wsId → ลิงก์เปล่า (referral ทำงานเฉพาะออนไลน์)
  const refLink = referralLink(wsId);
  const copyRef = () => {
    navigator.clipboard?.writeText(refLink).then(() => {
      setRefCopied(true);
      setTimeout(() => setRefCopied(false), 2000);
    });
  };
  const sub = data.subscription;
  const [managementRead, setManagementRead] = useState<{ workspace: string; result: StripeManagementStatus } | null>(null);
  const [managementRefresh, setManagementRefresh] = useState(0);
  const [managementBusy, setManagementBusy] = useState(false);
  const [managementError, setManagementError] = useState<string | null>(null);
  const [checkoutSelection, setCheckoutSelection] = useState(false);
  const management: StripeManagementStatus = !isSupabaseEnabled ? { status: 'none' } :
    managementRead && managementRead.workspace === wsId ? managementRead.result : { status: 'loading' };
  // An unverified or unresolved Stripe reservation is never treated as a manual subscription.
  const billingSelectionBlocked = isSupabaseEnabled && management.status !== 'none';
  // Retain the existing release's provider-confirmed cancellation for legacy subscriptions
  // only, never for a pending/active/unverified CEO intent or in QA. The server repeats
  // provider/ownership proof; absence of a mapped intent is not itself paid entitlement.
  const legacyCancellationEnabled = isSupabaseEnabled && isStripeProductionHost() &&
    management.status === 'none' && Boolean(sub.providerSubscriptionId);

  useEffect(() => {
    if (!isSupabaseEnabled || !supabase || !wsId || !stripeCheckoutEndpoint) return;
    let disposed = false;
    setManagementRead({ workspace: wsId, result: { status: 'loading' } });
    setManagementError(null);
    setCheckoutSelection(false);
    supabase.functions.invoke(stripeCheckoutEndpoint, { body: { action: 'subscription_status', workspaceId: wsId } })
      .then(({data: value, error}) => {
        if (!disposed) setManagementRead({ workspace: wsId, result: error ? { status: 'unavailable' } : parseStripeManagement(value) });
      }).catch(() => {
        if (!disposed) setManagementRead({ workspace: wsId, result: { status: 'unavailable' } });
      });
    return () => { disposed = true; };
  }, [wsId, managementRefresh, sub.plan, sub.status, sub.currentPeriodEnd]);

  async function cancelStripeAtPeriodEnd() {
    if (!supabase || !wsId || !stripeCheckoutEndpoint || management.status !== 'stripe' || !management.canCancel || managementBusy) return;
    if (!window.confirm('ยืนยันหยุดการต่ออายุ Stripe เมื่อสิ้นรอบปัจจุบัน? ไม่ใช่การคืนเงิน และไม่ตัดสิทธิ์ทันที')) return;
    const workspace = wsId;
    setManagementBusy(true);
    setManagementError(null);
    try {
      const { data: value, error } = await supabase.functions.invoke(stripeCheckoutEndpoint, {
        body: { action: 'cancel_at_period_end', workspaceId: workspace, confirm: true },
      });
      const result = parseStripeManagement(value);
      if (error || result.status !== 'stripe' || (!result.cancelAtPeriodEnd && result.providerStatus !== 'canceled')) {
        throw new Error('cancellation_unconfirmed');
      }
      // Do not mutate AppData or change entitlement. Only the provider readback is shown;
      // the signed subscription.deleted webhook handles the end of access.
      setManagementRead(prev => prev?.workspace === workspace ? { workspace, result } : prev);
    } catch {
      setManagementError('ยังยืนยันการหยุดต่ออายุจาก Stripe ไม่ได้ กรุณาตรวจสถานะใหม่หรือติดต่อผู้ดูแลก่อนถึงรอบถัดไป');
    } finally { setManagementBusy(false); }
  }
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>(sub.billingCycle ?? 'monthly');
  const priceFor = (id: PlanId) => cycle === 'yearly' ? YEARLY_PRICE[id] : (PLANS.find(p => p.id === id)?.price ?? 0);
  const [selected, setSelected] = useState<PlanId>(sub.plan === 'free' && sub.status !== 'trial' ? 'growth' : sub.plan);
  const [copied, setCopied] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelErr, setCancelErr] = useState<string | null>(null);
  const [invoiceModal, setInvoiceModal] = useState<Invoice | null>(null);
  const [showCost, setShowCost] = useState(false);
  const [topupPack, setTopupPack] = useState<TopupPack | null>(null); // แพ็ก top-up ที่เลือกซื้อ
  const [topupBusy, setTopupBusy] = useState(false);
  const [topupSent, setTopupSent] = useState(false);
  const [topupResult, setTopupResult] = useState<string | null>(null); // ผลตรวจสลิปอัตโนมัติ
  const topupSlipRef = useRef<HTMLInputElement>(null);
  async function notifyTopup() {
    if (!wsId || !topupPack) return;
    setTopupBusy(true);
    const err = await submitTopupRequest(wsId, { id: topupPack.id, calls: topupPack.calls, price: topupPack.price });
    setTopupBusy(false);
    if (!err) setTopupSent(true);
  }
  // อัปสลิป top-up → ตรวจ SlipOK → เปิด credits อัตโนมัติ (ถ้าผ่าน)
  async function onTopupSlip(file: File) {
    if (!wsId || !topupPack) return;
    setTopupBusy(true); setTopupResult(null);
    const sub = await submitTopupSlip(wsId, { id: topupPack.id, calls: topupPack.calls, price: topupPack.price }, file);
    if (sub.error || !sub.requestId) { setTopupBusy(false); setTopupResult('⚠️ ' + (sub.error ?? 'อัปสลิปไม่สำเร็จ')); return; }
    const res = await verifyTopupSlip({ workspaceId: wsId, requestId: sub.requestId });
    setTopupBusy(false);
    if (res.ok) { setTopupSent(true); setTopupResult(`✅ เปิด +${topupPack.calls.toLocaleString()} AI calls แล้ว!`); }
    else setTopupResult('❌ ' + slipReasonText(res.reason) + ' — หรือกด "แจ้งว่าโอนแล้ว" ให้ทีมงานเปิดให้');
  }
  // ── ซื้อ token เพิ่ม (โมเดลใหม่ TOKENS.live) — แจ้งโอน → admin เปิด token ให้ (จำนวน = server-side) ──
  const [tokPack, setTokPack] = useState<TokenPack | null>(null);
  const [tokSent, setTokSent] = useState(false);
  async function notifyTokenTopup() {
    if (!wsId || !tokPack) return;
    setTopupBusy(true);
    const err = await submitTokenTopupRequest(wsId, { id: tokPack.id, tokens: tokPack.tokens, price: tokPack.priceThb });
    setTopupBusy(false);
    if (!err) { setTokSent(true); track('token_topup_requested', { pack: tokPack.id }); }
  }
  const [payBusy, setPayBusy] = useState(false);
  const [payErr, setPayErr] = useState<string | null>(null);
  const [renewMsg, setRenewMsg] = useState<string | null>(null);
  const [slipBusy, setSlipBusy] = useState(false);
  const [slipMsg, setSlipMsg] = useState<string | null>(null);

  /** เปิดใช้งานแพ็กจากสลิป 1 ใบ (ใช้ทั้งตอนอัปทันที + ตอน re-open หน้า) — client เจ้าของ workspace ทำเอง
   *  PLG: ไม่รอ admin อนุมัติ · autoRenew=false → cron เตือน+ผ่อนผัน+ตัด (กัน 'เดือนฟรีไม่สิ้นสุด') */
  function activateFromSlip(sub: { id: string; plan: string; cycle: string; amount: number }, applied: string[], announce = false) {
    if (billingSelectionBlocked || (isSupabaseEnabled && stripeCheckoutEnabled)) return;
    const now = new Date().toISOString();
    const invoice: Invoice = { id: 'inv-' + sub.id.slice(0, 8), date: now, plan: sub.plan as PlanId, amount: sub.amount, status: 'paid' };
    // Value-add bundle: สมัครแพ็กจ่ายเงิน → ปลด Welcome Kit Skills อัตโนมัติ (idempotent, ต้นทุน ≈ 0)
    const kit = grantWelcomeKit(data.aiCompany.purchasedSkills);
    onUpdate({
      ...data,
      appliedPaymentIds: [...applied, sub.id],
      aiCompany: { ...data.aiCompany, purchasedSkills: kit.skills },
      subscription: {
        ...data.subscription,
        plan: sub.plan as PlanId,
        status: 'active',
        autoRenew: false,
        billingCycle: sub.cycle as 'monthly' | 'yearly',
        currentPeriodEnd: addMonths(now, sub.cycle === 'yearly' ? 12 : 1),
        trialEndDate: null,
        invoices: [invoice, ...data.subscription.invoices],
      },
    });
    if (announce) {
      const kitMsg = kit.added.length ? ` + แถม ${kit.added.length} Skills พิเศษ 🎁` : '';
      setSlipMsg('✅ เปิดใช้งานแพ็ก ' + sub.plan.toUpperCase() + ' แล้ว!' + kitMsg + ' (แอดมินจะตรวจสลิปย้อนหลัง)');
    }
    // Self-reported slips are not yet verified purchases.
    track('payment_reported', { transaction_id: invoice.id, value: sub.amount, currency: 'THB', plan: sub.plan, cycle: sub.cycle });
    // ⚠️ ชื่อ event ประกอบจากตัวแปร — grep หาชื่อเต็มไม่เจอ (skill `tracking-contract` กับดัก ②)
    // แตกเป็น 3 ตัว: paid_starter | paid_growth | paid_scale — ทั้งสามเป็น key event ใน GA4 ห้ามลบ
    track('paid_' + sub.plan, { value: sub.amount, cycle: sub.cycle });
    // Referral: ผู้ถูกชวนสมัครแพ็กจ่ายเงิน → server ให้เครดิตทั้งคู่ (referee ต้องเป็นแพ็กจ่ายเงิน — ตรวจฝั่ง server)
    const ref = getPendingRef();
    if (ref && wsId && ref !== wsId) {
      claimReferral(ref).then((r) => {
        if (r.ok) { clearPendingRef(); track('referral_rewarded', { reward: r.reward ?? REF_REWARD_CALLS }); }
        else if (r.reason === 'self' || r.reason === 'already' || r.reason === 'bad_referrer') clearPendingRef();
      });
    }
  }

  // ตรวจสลิปของ workspace ตัวเองเมื่อเปิดหน้า:
  //   1) สลิปที่แอดมินตรวจย้อนหลังแล้ว 'ตีกลับ' (rejected) + เคยเปิดแพ็กไปแล้ว → ถอนแพ็กกลับ free (กันสลิปปลอม)
  //   2) สลิปที่ยังไม่เปิดแพ็ก (เช่นอัปจากเครื่องอื่น) → เปิดให้ (safety net ของ PLG auto-activate)
  useEffect(() => {
    if (!isSupabaseEnabled || !wsId || billingSelectionBlocked || stripeCheckoutEnabled) return;
    let cancelled = false;
    listMyPayments(wsId).then(subs => {
      if (cancelled) return;
      const applied = data.appliedPaymentIds ?? [];
      const revoked = data.revokedPaymentIds ?? [];

      // (1) ถอนสิทธิ์: สลิปที่ถูกตีกลับหลังเปิดแพ็กไปแล้ว
      const toRevoke = subs.filter(s => s.status === 'rejected' && applied.includes(s.id) && !revoked.includes(s.id));
      if (toRevoke.length) {
        onUpdate({
          ...data,
          revokedPaymentIds: [...revoked, ...toRevoke.map(s => s.id)],
          subscription: { ...data.subscription, plan: 'free', status: 'cancelled', autoRenew: false, currentPeriodEnd: null },
        });
        setSlipMsg('⚠️ สลิปไม่ผ่านการตรวจสอบ — แพ็กถูกปรับกลับเป็น Free กรุณาชำระใหม่หรือติดต่อทีมงาน');
        track('slip_revoked', { count: toRevoke.length });
        return;
      }

      // (2) เปิดแพ็กให้สลิปที่ยังไม่เปิด (ไม่รวมที่ถูกตีกลับ) — เฉพาะโหมด PLG เชื่อผู้ใช้ (!slipOkLive)
      //     เมื่อ slipOkLive: server (verify-slip) เป็นผู้เปิดแพ็กหลังตรวจ SlipOK ผ่านเท่านั้น
      //     → ไม่เปิดฝั่ง client (กันช่องโหว่ "อัปรูปมั่วแล้ว re-open หน้าเพื่อเปิดแพ็ก")
      if (!PAYMENT.slipOkLive) {
        const toActivate = subs.find(s => s.status !== 'rejected' && !applied.includes(s.id));
        if (toActivate) activateFromSlip(toActivate, applied, false);
      }
    }).catch(() => { /* เงียบ — ไม่ทำ UX พัง */ });
    return () => { cancelled = true; };
  }, [wsId, billingSelectionBlocked]); // eslint-disable-line react-hooks/exhaustive-deps

  /** อัปสลิป → (slipOkLive) ตรวจกับธนาคารจริงผ่าน SlipOK แล้ว server เปิดแพ็ก
   *  (ไม่ live) เปิดแพ็กทันทีแบบ PLG เชื่อผู้ใช้ + แอดมินตรวจย้อนหลัง */
  async function uploadSlip(file?: File) {
    if (!file || !wsId || billingSelectionBlocked || (isSupabaseEnabled && stripeCheckoutEnabled)) return;
    setSlipBusy(true);
    setSlipMsg(null);
    track('begin_checkout', { plan: selected, cycle, value: chargeAmount, currency: 'THB', method: 'slip' });
    const { error, id } = await submitPaymentSlip({ wsId, plan: selected, cycle, amount: chargeAmount, file });
    if (error || !id) { setSlipBusy(false); setSlipMsg('⚠️ ' + (error ?? 'อัปสลิปไม่สำเร็จ')); return; }

    if (PAYMENT.slipOkLive) {
      // 🔒 ตรวจกับ record ธนาคารจริง — server เป็นผู้เปิดแพ็ก (client ไม่เปิดเอง = ปิดช่องโหว่)
      setSlipMsg('🔎 กำลังตรวจสลิปกับธนาคาร…');
      const res = await verifySlip({ workspaceId: wsId, submissionId: id, plan: selected, cycle });
      setSlipBusy(false);
      if (!res.ok) {
        track('slip_verify_failed', { reason: res.reason ?? 'unknown' });
        setSlipMsg('⚠️ ' + slipReasonText(res.reason));
        return;
      }
      // sync สถานะจาก server (source of truth) — ไม่คำนวณซ้ำฝั่ง client
      onUpdate({
        ...data,
        appliedPaymentIds: res.appliedPaymentIds ?? [...(data.appliedPaymentIds ?? []), id],
        subscription: (res.subscription as typeof data.subscription) ?? data.subscription,
      });
      setSlipMsg('✅ ตรวจสลิปผ่าน — เปิดใช้งานแพ็ก ' + selected.toUpperCase() + ' แล้ว!');
      track('purchase', { transaction_id: 'inv-' + id.slice(0, 8), value: chargeAmount, currency: 'THB', plan: selected, cycle });
      return;
    }

    // โหมดเชื่อผู้ใช้ (ยังไม่เปิด SlipOK) — เปิดแพ็กทันที ไม่รอแอดมิน (ตรวจย้อนหลัง + ตีกลับได้)
    setSlipBusy(false);
    activateFromSlip({ id, plan: selected, cycle, amount: chargeAmount }, data.appliedPaymentIds ?? [], true);
  }

  /** จ่ายผ่าน Stripe (Checkout subscription — ตัดเงินอัตโนมัติทุกงวด) — production เท่านั้น */
  async function payWithStripe(plan: PlanId = selected, billingCycle: 'monthly' | 'yearly' = cycle) {
    if (!supabase || !wsId || !stripeCheckoutEndpoint || !stripeCheckoutEnabled || !mayStartStripeCheckout(management, plan, billingCycle) || plan === 'free') return;
    setPayBusy(true);
    setPayErr(null);
    const amount = billingCycle === 'yearly' ? YEARLY_PRICE[plan] : (PLANS.find(p => p.id === plan)?.price ?? 0);
    track('begin_checkout', { plan, cycle: billingCycle, value: amount, currency: 'THB', method: 'stripe' });
    try {
      const { data: res, error } = await supabase.functions.invoke(stripeCheckoutEndpoint, {
        body: { plan, cycle: billingCycle, workspaceId: wsId },
      });
      if (error || !res?.checkout_url) throw new Error(res?.error ?? error?.message ?? 'สร้างหน้าชำระเงินไม่สำเร็จ');
      window.location.href = res.checkout_url as string;
    } catch (e) {
      setPayErr((e as Error).message);
      setPayBusy(false);
    }
  }

  /** จ่ายผ่าน Stripe Payment Link (static) — ทางลัดไม่ต้อง deploy edge function
   *  แนบ client_reference_id=workspaceId + prefilled_email เพื่อให้ webhook map กลับได้ (ถ้าตั้ง)
   *  method: 'card' (subscription) | 'promptpay' (one-time) — เลือกลิงก์ตามวิธีจ่าย */
  async function payWithStripeLink(method: 'card' | 'promptpay') {
    const base = method === 'promptpay' ? PAYMENT.stripePaymentLinkPromptPay : PAYMENT.stripePaymentLinkCard;
    if (!base || billingSelectionBlocked || (isSupabaseEnabled && stripeCheckoutEnabled)) return;
    setPayBusy(true);
    let email = '';
    try { const { data } = await supabase!.auth.getUser(); email = data?.user?.email ?? ''; } catch { /* noop */ }
    const url = new URL(base);
    if (wsId) url.searchParams.set('client_reference_id', wsId);
    if (email) url.searchParams.set('prefilled_email', email);
    url.searchParams.set('utm_source', 'app');
    url.searchParams.set('utm_campaign', `billing_${selected}_${cycle}_${method}`);
    track('begin_checkout', { plan: selected, cycle, value: chargeAmount, currency: 'THB', method: `stripe_link_${method}` });
    window.location.href = url.toString();
  }

  const selectedPlan = PLANS.find(p => p.id === selected)!;
  const chargeAmount = priceFor(selected);
  const needPayment = chargeAmount > 0;
  // QR เลขภาษี (PromptPay) แสดงเฉพาะเมื่อ promptpayLive = true (ลงทะเบียนกับธนาคารแล้ว)
  // K BIZ ไม่มี PromptPay เลขภาษี → promptpayLive=false → ไม่โชว์ QR ที่สแกนไม่ติด ใช้โอนเข้าบัญชี+สลิปแทน
  const payload = needPayment && PAYMENT.promptpayLive ? promptPayPayload(PAYMENT.promptpayId, chargeAmount) : '';
  const qrUrl = needPayment && PAYMENT.promptpayLive ? promptPayQrUrl(PAYMENT.promptpayId, chargeAmount) : '';

  const isTrial = sub.status === 'trial';
  const trialDaysLeft = sub.trialEndDate ? daysLeft(sub.trialEndDate) : 0;
  const trialExpired = isTrial && trialDaysLeft <= 0;
  const hasUsedTrial = sub.status !== 'none';
  const trialPct = Math.max(0, Math.min(100, (trialDaysLeft / 15) * 100));

  function startTrial() {
    if (billingSelectionBlocked) return;
    const now = new Date().toISOString();
    onUpdate({
      ...data,
      subscription: {
        ...sub,
        plan: 'free',
        status: 'trial',
        trialEndDate: addDays(now, 15),
      },
    });
  }

  function choosePlan(id: PlanId) {
    if (billingSelectionBlocked) return;
    setSelected(id);
    setCheckoutSelection(true);
    const plan = PLANS.find(p => p.id === id)!;
    if (plan.price === 0) return;
    track('plan_selected', { plan: id, value: plan.price, currency: 'THB' });
    // Checkout choice is UI state, not paid or pending entitlement.
    if (!isSupabaseEnabled || !stripeCheckoutEnabled) onUpdate({ ...data, subscription: { ...sub, plan: id, status: 'pending_payment' } });
  }

  function confirmPaid() {
    if (isSupabaseEnabled) return; // Offline demonstration only.
    const now = new Date().toISOString();
    const invoice: Invoice = {
      id: 'inv-' + Date.now().toString(36),
      date: now,
      plan: selectedPlan.id,
      amount: chargeAmount,
      status: 'paid',
    };
    onUpdate({
      ...data,
      subscription: {
        ...sub,
        plan: selectedPlan.id,
        status: 'active',
        autoRenew: false, // จ่ายเอง → เตือน+ผ่อนผัน+ตัด (ไม่ auto-charge)
        billingCycle: cycle,
        currentPeriodEnd: addMonths(now, cycle === 'yearly' ? 12 : 1),
        trialEndDate: null,
        invoices: [invoice, ...sub.invoices],
      },
    });
    // A manual confirmation is not a processor-confirmed purchase.
    track('payment_reported', { transaction_id: invoice.id, value: chargeAmount, currency: 'THB', plan: selectedPlan.id, cycle });
  }

  /** ต่ออายุทันที
   *  🔴 **ของเดิมเป็นช่องโหว่ P1 (Codex · 25 ธ.ค. 2569)**: ปุ่มนี้เขียน `status:'paid'`
   *     + ยืด `currentPeriodEnd` ลง `workspace_state` **ฝั่งเบราว์เซอร์ล้วน ๆ** ไม่ผ่าน checkout
   *     และไม่ผ่านสลิป ⇒ กดกี่ครั้งก็ได้รอบบิลใหม่ฟรี (สมาชิกเขียนตารางนี้เองได้ · policy `wst_all`)
   *     **ราก: เขียนไว้ตอนยังไม่มีช่องทางจ่ายจริงในแอป** — เป็นปุ่ม "บันทึกว่าโอนแล้ว" สมัยทำมือ
   *     พอเปิด Stripe/SlipOK มันก็ยังอยู่ ⇒ ตระกูลเดียวกับ ledger #133 (ข้อสมมติที่หายไป)
   *  ⇒ ออนไลน์: ส่งไป checkout จริง (หรือชี้ไปทางโอน+อัปสลิป ซึ่ง **เซิร์ฟเวอร์** เป็นคนเปิดแพ็ก)
   *  ⇒ โหมดในเครื่อง (ไม่มี Supabase): ไม่มีเงินจริงและไม่มีฐานข้อมูล ⇒ ให้ยืดรอบในเครื่องได้เหมือนเดิม */
  async function renewNow() {
    if (isSupabaseEnabled) {
      setRenewMsg(null);
      if (stripeCheckoutEnabled && management.status === 'none') {
        await payWithStripe(sub.plan, sub.billingCycle === 'yearly' ? 'yearly' : 'monthly');
        return;
      }
      setRenewMsg('ยังไม่สามารถเริ่มต่ออายุผ่าน Stripe ได้ กรุณาตรวจสอบสถานะการสมัครหรือขอความช่วยเหลือ');
      return;
    }
    const base =
      sub.currentPeriodEnd && daysLeft(sub.currentPeriodEnd) > 0
        ? sub.currentPeriodEnd
        : new Date().toISOString();
    const yearly = sub.billingCycle === 'yearly';
    const price = yearly ? YEARLY_PRICE[sub.plan] : (PLANS.find(p => p.id === sub.plan)?.price ?? 0);
    const invoice: Invoice = {
      id: 'inv-' + Date.now().toString(36),
      date: new Date().toISOString(),
      plan: sub.plan,
      amount: price,
      status: 'paid',
    };
    onUpdate({
      ...data,
      subscription: {
        ...sub,
        status: 'active',
        autoRenew: false, // ต่ออายุเอง → รอบหน้าเตือน+ผ่อนผันอีกครั้ง
        currentPeriodEnd: addMonths(base, yearly ? 12 : 1),
        invoices: [invoice, ...sub.invoices],
      },
    });
  }

  /** ยกเลิกการต่ออายุ
   *  🔴 เดิมเขียนแค่ JSON ฝั่ง client — แต่ `stripe-create-checkout` สร้างเซสชัน `mode:"subscription"`
   *     ⇒ **Stripe ตัดเงินงวดถัดไปต่อ** ทั้งที่หน้าจอบอกว่ายกเลิกแล้ว (Codex P1 · 25 ธ.ค. 2569)
   *  ⇒ ออนไลน์: ให้เซิร์ฟเวอร์สั่งยกเลิกที่ผู้ให้บริการก่อน **แล้วค่อย** เปลี่ยนสถานะในแอป
   *     (เซิร์ฟเวอร์เป็นคนเขียน `workspace_state` เอง ⇒ ที่นี่แค่สะท้อนของที่ฐานเก็บจริงกลับมา)
   *  ⇒ ออฟไลน์/โหมด local: ไม่มีการตัดเงินอัตโนมัติอยู่แล้ว ⇒ เปลี่ยนสถานะในเครื่องได้ตรง ๆ
   */
  async function cancelSub() {
    if (isSupabaseEnabled && (!wsId || !legacyCancellationEnabled)) return;
    if (!window.confirm('ยกเลิกการต่ออายุอัตโนมัติ? แพ็กจะใช้ได้จนถึงวันครบรอบบิลปัจจุบัน')) return;
    setCancelErr(null);

    if (!isSupabaseEnabled) {
      // ปิดการต่ออายุ **แต่คงสถานะเดิม** — แพ็กที่จ่ายไปแล้วต้องใช้ได้ถึงวันครบรอบ
      onUpdate({ ...data, subscription: { ...sub, autoRenew: false, cancelAtPeriodEnd: true } });
      return;
    }

    if (!wsId) return;
    setCancelBusy(true);
    try {
      const res = await cancelStripeSubscription(wsId);
      if (!res.ok) {
        // ❗ ห้ามเปลี่ยนสถานะเป็น 'cancelled' เมื่อปลายทางยังไม่ได้ยกเลิก — เงินจะยังถูกตัด
        setCancelErr(cancelReasonText(res.reason));
        return;
      }
      // 🔴 ห้ามแปะสถานะใหม่ลงบน `data` ที่อ่านไว้ **ก่อน** ยิงคำขอ (Codex P1 · ledger #135)
      //    ระหว่างรอ Stripe เพื่อนร่วมทีมอาจเซฟงานลงฐาน · แต่ `onUpdate` จะ bump `rev`
      //    แล้ว `wsSave` ก้อนเก่าทั้งก้อนทับกลับทันที
      //    ⇒ ให้ App เป็นคนอ่านของล่าสุด + `migrate` + ตรวจว่ายังอยู่ workspace เดิม (ledger #138)
      //      หน้านี้ถือ `data` ของ workspace ที่อาจถูกสลับไปแล้วระหว่างรอ ⇒ ตัดสินเองไม่ได้
      const confirmed = res.subscription as typeof data.subscription | undefined;
      if (!confirmed) {
        setCancelErr('ผู้ให้บริการตอบกลับแล้ว แต่ยังยืนยันสถานะล่าสุดไม่ได้ — กรุณารีเฟรช');
        return;
      }
      const applied = onServerSubscription ? onServerSubscription(wsId, confirmed) : false;
      track('subscription_cancelled', { at_provider: res.cancelledAtProvider ? 1 : 0 });
      if (!applied) {
        // เขียนไม่ได้ = ไม่รู้ว่าของล่าสุดหน้าตาอย่างไร / สลับ workspace ไปแล้ว ⇒ ห้ามเขียนทับ
        setCancelErr('หยุดการตัดเงินกับผู้ให้บริการเรียบร้อยแล้ว — กรุณารีเฟรชหน้านี้เพื่อดูสถานะล่าสุด');
      }
    } finally {
      setCancelBusy(false);
    }
  }

  function copyPayload() {
    navigator.clipboard
      ?.writeText(payload)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  }

  const isActivePlan = (id: PlanId) =>
    sub.plan === id && (sub.status === 'active' || sub.status === 'cancelled');

  const dLeft = sub.currentPeriodEnd ? daysLeft(sub.currentPeriodEnd) : null;
  const effective: SubStatus =
    sub.status === 'active' && dLeft !== null && dLeft < 0 ? 'past_due' : sub.status;

  const STATUS_BADGE: Record<SubStatus, { label: string; cls: string }> = {
    none: { label: 'ยังไม่สมัคร', cls: 'sb-none' },
    trial: {
      label: trialExpired ? 'หมดอายุทดลอง' : `ทดลองใช้ (${trialDaysLeft} วัน)`,
      cls: trialExpired ? 'sb-pastdue' : 'sb-trial',
    },
    pending_payment: { label: 'รอชำระเงิน', cls: 'sb-pending' },
    active: {
      label:
        dLeft !== null && dLeft <= 7 ? `ใกล้ครบรอบ (${dLeft} วัน)` : 'ใช้งานอยู่',
      cls: dLeft !== null && dLeft <= 7 ? 'sb-expiring' : 'sb-active',
    },
    past_due: { label: 'เกินกำหนดชำระ', cls: 'sb-pastdue' },
    cancelled: { label: 'ยกเลิกแล้ว — กลับเป็นแพ็กฟรี', cls: 'sb-cancel' },
    refunded: { label: 'คืนเงินแล้ว · Free', cls: 'sb-cancel' },
  };
  // 🔴 "ปิดการต่ออายุ" ≠ "จบแล้ว" — ยังใช้แพ็กได้ถึงวันครบรอบที่จ่ายไปแล้ว
  //    (status 'cancelled' = ปลายทาง ดาวน์เกรดเป็น free แล้ว · ตั้งโดย webhook/cron เท่านั้น)
  const cancelPending = Boolean(sub.cancelAtPeriodEnd) && sub.status !== 'cancelled';

  const showSubCard =
    sub.status === 'active' || sub.status === 'cancelled' || sub.status === 'past_due' || sub.status === 'refunded';
  const subBadge = cancelPending
    ? { label: 'ปิดการต่ออายุแล้ว — ใช้ได้ถึงวันครบรอบ', cls: 'sb-cancel' }
    : null;
  const INV_BADGE: Record<string, string> = { paid: 'ชำระแล้ว', pending: 'รอชำระ', failed: 'ล้มเหลว', refunded: 'คืนเงินเต็มจำนวน', partially_refunded: 'คืนเงินบางส่วน' };

  return (
    <div>
      {data.coupon && (
        <div className="bill-coupon">
          🎁 คูปองส่วนลดจากเกมเมืองบริษัท <b>−{data.coupon.pct}%</b> ค่าแพ็กเกจ
          <span className="bill-coupon-note"> (จาก “{data.coupon.reason}”) — แจ้งแอดมินตอนชำระเพื่อรับส่วนลด</span>
        </div>
      )}
      <ExpertEdge compact />
      <div className="page-header">
        <div className="page-title">แพ็กเกจ & การสมัครสมาชิก</div>
        <div className="page-meta">
          <span className="meta-chip">ราคารวม VAT 7% แล้ว</span>
          <span className="meta-chip">{management.status === 'stripe' || stripeCheckoutEnabled ? 'สมาชิกผ่าน Stripe' : 'ช่องทางชำระเงินตามสถานะบัญชี'}</span>
          <a className="meta-chip bill-guide-link" href={`${import.meta.env.BASE_URL}payment-guide.pdf`}
            target="_blank" rel="noopener noreferrer">
            📄 คู่มือการชำระเงิน (PDF)
          </a>
          {isTrial && !trialExpired && (
            <span className="meta-chip" style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}>
              ทดลองใช้เหลือ {trialDaysLeft} วัน
            </span>
          )}
          {sub.status === 'active' && (
            <span
              className="meta-chip"
              style={{ borderColor: 'var(--green)', color: 'var(--green)' }}
            >
              แพ็กปัจจุบัน: {PLANS.find(p => p.id === sub.plan)?.name}
            </span>
          )}
        </div>
      </div>

      {/* โปรฯ Founding Member (1,000 คนแรก) — สมัคร Starter ได้สิทธิ์ระดับ Growth */}
      <FoundingBanner data={data} onUpdate={onUpdate} wsId={wsId} onPickStarter={() => setSelected('starter')} />

      {/* PLG: usage meter (expansion loop) + referral (viral loop) */}
      <div className="plg-row">
        <div className="plg-card">
          <div className="plg-hd">⚡ การใช้งาน AI เดือนนี้</div>
          <div className="plg-bar">
            <div className="plg-fill" style={{ width: (TOKENS.live ? tokPct : aiPct) + '%', background: (TOKENS.live ? tokPct : aiPct) >= 80 ? '#f59e0b' : '#38bdf8' }} />
          </div>
          <div className="plg-txt">
            {TOKENS.live
              ? `${tokUsed.toLocaleString()} / ${tokQuota.toLocaleString()} tokens (${tokPct}%)`
              : `${aiUsed.toLocaleString()} / ${aiQuota.toLocaleString()} AI calls (${aiPct}%)`}
          </div>
          {(TOKENS.live ? tokPct : aiPct) >= 80 && sub.plan !== 'scale' && (
            <div className="plg-nudge">
              🚀 ใกล้เต็มโควตาแล้ว — อัปเกรดเป็น {sub.plan === 'growth' ? 'Scale (5,000 calls/เดือน)' : 'Growth (700 calls/เดือน)'}
              <button className="plg-nudge-btn" onClick={() => choosePlan(sub.plan === 'growth' ? 'scale' : 'growth')}>
                อัปเกรดเลย →
              </button>
            </div>
          )}

          {/* Top-up (โมเดลใหม่): ซื้อ token เพิ่ม — แจ้งโอน แล้วทีมงานเปิด token ให้ (จำนวน token = server-side) */}
          {TOKENS.live ? (
          <div className="topup-box">
            <div className="topup-hd">➕ ซื้อ Token เพิ่ม (Top-up)</div>
            <div className="topup-sub">ใช้ token ไม่พอเดือนนี้? เติมได้เลย — token เพิ่มเข้าโควตาเดือนนี้ทันทีหลังทีมงานยืนยันการโอน</div>
            <div className="topup-packs">
              {TOKEN_PACKS.map(p => (
                <button
                  key={p.id}
                  className={`topup-pack${tokPack?.id === p.id ? ' active' : ''}${p.best ? ' best' : ''}`}
                  onClick={() => { setTokPack(tokPack?.id === p.id ? null : p); setTokSent(false); }}
                >
                  {p.best && <span className="topup-best">คุ้มสุด</span>}
                  <span className="topup-calls">{p.label}</span>
                  <span className="topup-price">{baht(p.priceThb)}</span>
                  <span className="topup-per">เฉลี่ย ฿{pricePerMillionThb(p).toLocaleString()}/1M</span>
                </button>
              ))}
            </div>
            {tokPack && (
              <div className="topup-pay">
                {PAYMENT.promptpayLive ? (
                  <>
                    <div className="topup-pay-hd">สแกนจ่าย {baht(tokPack.priceThb)} ผ่าน PromptPay</div>
                    <img className="topup-qr" src={promptPayQrUrl(PAYMENT.promptpayId, tokPack.priceThb)} alt="PromptPay QR" width={160} height={160} />
                  </>
                ) : (
                  <div className="topup-pay-hd">โอน {baht(tokPack.priceThb)} → {PAYMENT.promptpayId} (PromptPay)</div>
                )}
                {tokSent ? (
                  <div className="topup-sent">✅ ส่งคำขอแล้ว — ทีมงานเปิด token ให้ (ปกติ &lt; 1 ชม.)</div>
                ) : (
                  <>
                    <div className="topup-pay-note" style={{ marginTop: 6 }}>โอนแล้วแจ้งให้ทีมงานเปิด token ให้:</div>
                    <button className="topup-notify" disabled={!wsId || topupBusy} onClick={notifyTokenTopup}>
                      ✅ แจ้งว่าโอนแล้ว (เข้าคิว)
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          ) : (
          <div className="topup-box">
            <div className="topup-hd">➕ ซื้อ AI เพิ่มเป็นครั้ง (Top-up)</div>
            <div className="topup-sub">ไม่อยากอัปแพ็กถาวร? เติมเฉพาะเดือนนี้ได้ — จ่ายครั้งเดียว credits เพิ่มทันทีหลังยืนยัน</div>
            <div className="topup-packs">
              {TOPUP_PACKS.map(p => (
                <button
                  key={p.id}
                  className={`topup-pack${topupPack?.id === p.id ? ' active' : ''}${p.best ? ' best' : ''}`}
                  onClick={() => setTopupPack(topupPack?.id === p.id ? null : p)}
                >
                  {p.best && <span className="topup-best">คุ้มสุด</span>}
                  <span className="topup-calls">{p.label}</span>
                  <span className="topup-price">{baht(p.price)}</span>
                  <span className="topup-per">เฉลี่ย ฿{pricePerCall(p)}/call</span>
                </button>
              ))}
            </div>
            {topupPack && (
              <div className="topup-pay">
                {PAYMENT.promptpayLive ? (
                  <>
                    <div className="topup-pay-hd">สแกนจ่าย {baht(topupPack.price)} ผ่าน PromptPay</div>
                    <img className="topup-qr" src={promptPayQrUrl(PAYMENT.promptpayId, topupPack.price)} alt="PromptPay QR" width={160} height={160} />
                  </>
                ) : (
                  <div className="topup-pay-hd">โอน {baht(topupPack.price)} → {PAYMENT.promptpayId} (PromptPay)</div>
                )}
                {topupSent ? (
                  <div className="topup-sent">{topupResult ?? '✅ ส่งคำขอแล้ว — รอทีมงานเปิด credits'}</div>
                ) : (
                  <>
                    {PAYMENT.slipOkLive && (
                      <>
                        <div className="topup-pay-note">โอนแล้ว <b>อัปสลิป</b> เพื่อเปิด credits อัตโนมัติทันที (ตรวจกับธนาคารจริง)</div>
                        <button className="topup-notify" disabled={!wsId || topupBusy} onClick={() => topupSlipRef.current?.click()}>
                          {topupBusy ? '⏳ กำลังตรวจสลิป…' : '📎 อัปสลิป → เปิด credits อัตโนมัติ'}
                        </button>
                        <input ref={topupSlipRef} type="file" accept="image/*,.pdf" style={{ display: 'none' }}
                          onChange={e => { const f = e.target.files?.[0]; if (f) onTopupSlip(f); if (topupSlipRef.current) topupSlipRef.current.value = ''; }} />
                      </>
                    )}
                    {topupResult && <div className="topup-pay-note">{topupResult}</div>}
                    <div className="topup-pay-note" style={{ marginTop: 6 }}>หรือแจ้งให้ทีมงานเปิดให้ (ปกติ &lt; 1 ชม.):</div>
                    <button className="topup-notify" style={{ background: '#64748b' }} disabled={!wsId || topupBusy} onClick={notifyTopup}>
                      ✅ แจ้งว่าโอนแล้ว (เข้าคิว)
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          )}
        </div>
        <div className="plg-card">
          <div className="plg-hd">🎁 ชวนเพื่อนใช้ {BRAND.product}</div>
          <div className="plg-ref-desc">
            เพื่อนสมัครผ่านลิงก์ของคุณและชำระแพ็กจ่ายเงิน — <b>ทั้งคู่ได้ +{REF_REWARD_CALLS} AI calls</b> ทันที (เดือนที่สมัคร)
          </div>
          <div className="plg-ref-row">
            <input className="plg-ref-link" readOnly value={refLink} onFocus={e => e.target.select()} />
            <button className="plg-ref-copy" onClick={copyRef}>{refCopied ? '✓ คัดลอกแล้ว' : 'คัดลอกลิงก์'}</button>
          </div>
        </div>
      </div>

      {/* Trial Banner */}
      {isTrial && !trialExpired && (
        <div className="bill-trial-banner">
          <div className="bill-trial-icon">🎁</div>
          <div className="bill-trial-content">
            <div className="bill-trial-title">คุณกำลังทดลองใช้งานอยู่</div>
            <div className="bill-trial-sub">
              เหลืออีก <b>{trialDaysLeft} วัน</b> จาก 15 วัน ·
              หมดอายุ {sub.trialEndDate ? thaiDate(sub.trialEndDate) : ''}
            </div>
            <div className="bill-trial-track">
              <div className="bill-trial-fill" style={{ width: `${trialPct}%` }} />
            </div>
          </div>
          <button className="bill-trial-upgrade" onClick={() => setSelected('growth')}>
            อัปเกรดเพื่อใช้ต่อ →
          </button>
        </div>
      )}

      {trialExpired && (
        <div className="bill-trial-expired">
          ⏰ หมดอายุการทดลองใช้แล้ว — เลือกแพ็กด้านล่างเพื่อใช้งานต่อ
        </div>
      )}

      {/* Stripe status comes from the owner's mapped subscription, not local JSON. */}
      {isSupabaseEnabled && management.status !== 'none' && (
        <div className="bill-sub-card">
          {management.status === 'stripe' ? (
            <>
              <b>สมาชิกผ่าน Stripe · {management.cycle === 'yearly' ? 'รายปี' : 'รายเดือน'}</b>
              <p>แพ็กตามข้อมูลสิทธิ์ล่าสุด: <b>{management.entitlementPlan === 'free' ? 'Free' : PLANS.find(p => p.id === management.entitlementPlan)?.name}</b>
                {management.paidThrough && <> · ชำระยืนยันถึง <b>{thaiDate(management.paidThrough)}</b></>}
              </p>
              {management.paidThrough && Date.parse(management.paidThrough) < Date.now() && management.providerStatus !== 'canceled' && (
                <p>รอบที่ชำระยืนยันสิ้นสุดแล้ว การผ่อนผันตามนโยบายเดิม {GRACE_DAYS} วันไม่ใช่การชำระเงินหรือการต่อสิทธิ์รอบใหม่</p>
              )}
              {management.providerStatus === 'canceled' ? (
                <p>Stripe ยืนยันยกเลิกแล้ว ระบบจะปรับสิทธิ์ตามข้อมูลที่ตรวจสอบได้</p>
              ) : management.cancelAtPeriodEnd ? (
                <p>Stripe ยืนยันหยุดต่ออายุเมื่อสิ้นรอบ <b>{thaiDate(management.periodEnd)}</b> แล้ว ไม่มีการยกเลิกหรือคืนเงินย้อนหลังจากปุ่มนี้</p>
              ) : management.customCancellationScheduled ? (
                <p>Stripe มีคำสั่งยกเลิกที่กำหนดไว้แล้ว กรุณาติดต่อผู้ดูแลเพื่อตรวจวันยกเลิก</p>
              ) : (
                <p>Stripe จะเรียกเก็บเงินตามรอบโดยอัตโนมัติหากสมาชิกยังมีผล รอบปัจจุบันสิ้นสุด <b>{thaiDate(management.periodEnd)}</b> การจ่ายไม่สำเร็จต้องตรวจสอบกับ Stripe</p>
              )}
              {management.canCancel ? (
                <button className="bill-cancel-btn" disabled={managementBusy} onClick={cancelStripeAtPeriodEnd}>
                  {managementBusy ? 'กำลังยืนยันกับ Stripe…' : 'หยุดต่ออายุเมื่อสิ้นรอบ'}
                </button>
              ) : management.providerStatus !== 'canceled' && !management.cancelAtPeriodEnd && !management.customCancellationScheduled && (
                <p>การยกเลิกออนไลน์ยังไม่พร้อมสำหรับบัญชีนี้ กรุณา<a href="mailto:support@b-tctraining.com?subject=CEO%20AI%20Stripe%20subscription">ติดต่อผู้ดูแล</a>ก่อนรอบถัดไปเพื่อดำเนินการกับ Stripe</p>
              )}
              {managementError && <p role="alert">{managementError}</p>}
            </>
          ) : management.status === 'pending' ? (
            <>
              <b>กำลังรอยืนยัน Checkout จาก Stripe</b>
              <p>ทำรายการเดิมให้เสร็จก่อนเพื่อป้องกันการชำระซ้ำ ระบบจะไม่เปิดหรือเพิ่มสิทธิ์จากปุ่มในเครื่อง</p>
              {stripeCheckoutEnabled && <button className="bill-xendit" disabled={payBusy} onClick={() => payWithStripe(management.plan, management.cycle)}>
                {payBusy ? 'กำลังเปิดหน้าชำระเงิน…' : 'กลับไป Checkout รายการเดิม'}
              </button>}
              {payErr && <p role="alert">{payErr}</p>}
            </>
          ) : (
            <p role="status">{management.status === 'loading' ? 'กำลังตรวจสอบสถานะสมาชิกกับเซิร์ฟเวอร์…' : 'ยังยืนยันช่องทางและสถานะสมาชิกไม่ได้ จึงไม่เปิดรับรายการใหม่หรือเปลี่ยนสิทธิ์จากหน้านี้ กรุณาตรวจสอบซ้ำหรือติดต่อผู้ดูแล'}</p>
          )}
          <button disabled={managementBusy} onClick={() => setManagementRefresh(n => n + 1)}>ตรวจสอบสถานะอีกครั้ง</button>
        </div>
      )}

      {/* Legacy/local plan card never claims a Stripe cancellation. */}
      {showSubCard && (!isSupabaseEnabled || management.status === 'none') && (
        <div className="bill-sub-card">
          <div className="bill-sub-main">
            <div className="bill-sub-top">
              <span className="bill-sub-plan">แพ็ก {PLANS.find(p => p.id === sub.plan)?.name}</span>
              <span className={`bill-sub-badge ${(subBadge ?? STATUS_BADGE[effective]).cls}`}>
                {(subBadge ?? STATUS_BADGE[effective]).label}
              </span>
            </div>
            <div className="bill-sub-meta">
              {sub.currentPeriodEnd
                ? effective === 'past_due'
                  ? (
                    <>
                      ครบกำหนดเมื่อ <b>{thaiDate(sub.currentPeriodEnd)}</b> — กรุณาต่ออายุ
                    </>
                  )
                  : (
                    <>
                      ต่ออายุครั้งถัดไป <b>{thaiDate(sub.currentPeriodEnd)}</b>
                      {dLeft !== null && ` (อีก ${dLeft} วัน)`}
                    </>
                  )
                : 'ยังไม่มีรอบบิล'}
            </div>
          </div>
          <div className="bill-sub-actions">
            <div className="bill-renew-note">
              {isSupabaseEnabled ? 'ไม่พบรายการสมาชิก Stripe ที่ยังเปิดอยู่ กรุณาติดต่อผู้ดูแลเพื่อตรวจสอบช่องทางและการต่ออายุ ไม่มีการยืนยันการชำระเงินจากปุ่มในเครื่อง' : `โหมดสาธิตในเครื่อง · ผ่อนผัน ${GRACE_DAYS} วันก่อนปรับเป็นแพ็กฟรี` }
            </div>
            {!isSupabaseEnabled && (effective === 'past_due' ||
              (dLeft !== null && dLeft <= 7) ||
              cancelPending ||
              sub.status === 'cancelled') && (
              <button className="bill-renew-btn" onClick={renewNow} disabled={payBusy}>
                {payBusy ? 'กำลังเปิดหน้าชำระเงิน…' : 'ต่ออายุทันที'}
              </button>
            )}
            {renewMsg && <div className="bill-renew-note">💡 {renewMsg}</div>}
            {(!isSupabaseEnabled || legacyCancellationEnabled) && sub.status !== 'cancelled' && !cancelPending && (
              <button className="bill-cancel-btn" onClick={cancelSub} disabled={cancelBusy}>
                {cancelBusy ? 'กำลังยกเลิก…' : 'ยกเลิกแพ็ก'}
              </button>
            )}
            {cancelErr && <p className="bill-cancel-err" role="alert">⚠️ {cancelErr}</p>}
            {isSupabaseEnabled && <a className="bill-renew-btn" href="mailto:support@b-tctraining.com?subject=CEO%20AI%20subscription">ติดต่อผู้ดูแลเรื่องสมาชิก</a>}
          </div>
        </div>
      )}

      {/* Billing cycle toggle — รายปีจ่ายเท่า ~10 เดือน */}
      <div className="bill-cycle">
        <button disabled={billingSelectionBlocked} className={`bill-cycle-btn${cycle === 'monthly' ? ' active' : ''}`} onClick={() => setCycle('monthly')}>รายเดือน</button>
        <button disabled={billingSelectionBlocked} className={`bill-cycle-btn${cycle === 'yearly' ? ' active' : ''}`} onClick={() => setCycle('yearly')}>
          รายปี <span className="bill-cycle-save">ประหยัด ~17%</span>
        </button>
      </div>

      {/* Plan Cards */}
      <div className="bill-plans">
        {PLANS.map(p => (
          <div
            key={p.id}
            className={`bill-plan${p.highlight ? ' featured' : ''}${selected === p.id ? ' selected' : ''}`}
          >
            {p.highlight && <div className="bill-ribbon">ยอดนิยม</div>}
            <div className="bill-plan-name">{p.name}</div>
            <div className="bill-plan-price">
              {p.price === 0 ? 'ฟรี' : baht(priceFor(p.id))}
              {p.price > 0 && <span className="bill-plan-per">/{cycle === 'yearly' ? 'ปี' : 'เดือน'}</span>}
            </div>
            {p.price > 0 && cycle === 'yearly' && (
              <div className="bill-plan-save">เท่ากับจ่าย 10 เดือน — ฟรี 2 เดือน (จาก {baht(p.price * 12)})</div>
            )}
            {p.price > 0 && COST[p.id as keyof typeof COST] && (
              <div className="bill-plan-margin-badge">
                กำไรบริษัท {COST[p.id as keyof typeof COST].margin.toFixed(0)}% · ต้นทุน {baht(COST[p.id as keyof typeof COST].total)}
              </div>
            )}
            <div className="bill-plan-tag">{p.tagline}</div>
            <div className="bill-plan-calls">
              🤖 {p.apiCalls.toLocaleString()} AI calls{p.price > 0 ? '/เดือน' : ' (ช่วงทดลอง)'}
            </div>
            <ul className="bill-feat">
              {p.features.map((f, i) => (
                <li key={i}>
                  <span className="bill-check">✓</span>
                  {f}
                </li>
              ))}
            </ul>

            {isActivePlan(p.id) ? (
              <button className="bill-choose current" disabled>
                ✓ กำลังใช้งาน
              </button>
            ) : p.id === 'free' ? (
              hasUsedTrial ? (
                <button className="bill-choose" disabled>
                  ทดลองใช้แล้ว
                </button>
              ) : (
                <button disabled={billingSelectionBlocked} className="bill-choose trial-btn" onClick={startTrial}>
                  🎁 เริ่มทดลองใช้ฟรี 15 วัน
                </button>
              )
            ) : (
              <button
                className={`bill-choose${p.highlight ? ' primary' : ''}`}
                disabled={billingSelectionBlocked}
                onClick={() => choosePlan(p.id)}
              >
                เลือกแพ็กนี้
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Cost Transparency */}
      <div className="bill-cost-section">
        <button className="bill-cost-toggle" onClick={() => setShowCost(!showCost)}>
          {showCost ? '▲' : '▼'} วิเคราะห์ต้นทุนระบบ — ความโปร่งใสด้านราคา
        </button>
        {showCost && (
          <div className="bill-cost-wrap">
            <div className="bill-cost-intro">
              ราคาที่คุณจ่ายประกอบด้วยต้นทุน AI API + Infrastructure + ทีมพัฒนา
              ส่วนที่เหลือคือกำไรที่นำกลับไปพัฒนาแพลตฟอร์มต่อเนื่อง (คิดจากการใช้งานจริงแบบเฉลี่ย)
            </div>
            <div className="bill-cost-grid">
              {(['starter', 'growth', 'scale'] as const).map(key => {
                const c = COST[key];
                const plan = PLANS.find(p => p.id === key)!;
                return (
                  <div key={key} className="bill-cost-card">
                    <div className="bill-cost-plan-name">แพ็ก {plan.name}</div>
                    <div className="bill-cost-subtitle">
                      ต้นทุนต่อเดือน / {plan.apiCalls.toLocaleString()} AI calls
                    </div>
                    {c.items.map((item, i) => (
                      <div key={i} className="bill-cost-row">
                        <div className="bill-cost-item">
                          <span className="bill-cost-label">{item.label}</span>
                          <span className="bill-cost-note">{item.note}</span>
                        </div>
                        <span className="bill-cost-amt">{baht(item.amount)}</span>
                      </div>
                    ))}
                    <div className="bill-cost-divider" />
                    <div className="bill-cost-row bill-cost-total">
                      <span>ต้นทุนรวม</span>
                      <span>{baht(c.total)}</span>
                    </div>
                    <div className="bill-cost-row bill-cost-price-row">
                      <span>ราคาขาย (รวม VAT 7%)</span>
                      <span>{baht(c.price)}</span>
                    </div>
                    <div className="bill-cost-margin-wrap">
                      <div className="bill-cost-margin-track">
                        <div
                          className="bill-cost-margin-fill"
                          style={{ width: `${c.margin}%` }}
                        />
                      </div>
                      <span className="bill-cost-margin-pct">กำไรบริษัท {c.margin.toFixed(1)}%</span>
                    </div>
                    <div className="bill-cost-api-note">
                      💡 Claude Sonnet ~$3/MTok input · $15/MTok output<br />
                      ≈ ฿{BLENDED_CALL_THB.toFixed(2)}/call เฉลี่ยงานจริง (อัตรา $1 = ฿36)
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Stripe-enabled Checkout must exclusively use the server's mapped, idempotent entry. */}
      {!billingSelectionBlocked && isSupabaseEnabled && stripeCheckoutEnabled && needPayment &&
        (checkoutSelection || (selected === sub.plan && sub.status === 'pending_payment')) && (
        <div className="bill-pay">
          <div className="bill-pay-left">
            <div className="bill-pay-hd">สมัครแพ็ก {selectedPlan.name} ผ่าน Stripe</div>
            <div className="bill-amount-row"><span>ราคารวม VAT · {cycle === 'yearly' ? 'รายปี' : 'รายเดือน'}</span><span className="bill-amount">{baht(chargeAmount)}</span></div>
            <p>สมาชิกจะต่ออายุโดยอัตโนมัติตามรอบเมื่อมีผล การเปลี่ยนสิทธิ์ต้องรอ Stripe ยืนยันการชำระเงินจริง หากต้องการหยุดต่ออายุ กรุณาตรวจสถานะสมาชิกหรือติดต่อผู้ดูแลก่อนสิ้นรอบ</p>
            <button className="bill-xendit" onClick={() => payWithStripe()} disabled={payBusy || !wsId}>
              {payBusy ? 'กำลังเปิดหน้าชำระเงิน…' : 'ดำเนินการต่อไปยัง Stripe Checkout'}
            </button>
            {payErr && <div className="bill-warn" role="alert">{payErr}</div>}
          </div>
        </div>
      )}

      {/* Legacy Payment Panel — not an alternative to a Stripe-enabled Checkout. */}
      {!billingSelectionBlocked && (!isSupabaseEnabled || !stripeCheckoutEnabled) && needPayment && selected === sub.plan && sub.status !== 'active' && (
        <div className="bill-pay">
          <div className="bill-pay-left">
            <div className="bill-pay-hd">ชำระเงินแพ็ก {selectedPlan.name}</div>
            <div className="bill-pay-sub">
              {PAYMENT.promptpayLive || PAYMENT.qrImageUrl
                ? 'สแกน QR หรือโอนเข้าบัญชีธนาคารด้านล่าง'
                : 'โอนเข้าบัญชีธนาคารด้านล่าง แล้วอัปสลิป — เปิดแพ็กทันที'} ·{' '}
              <a className="bill-guide-inline" href={`${import.meta.env.BASE_URL}payment-guide.pdf`}
                target="_blank" rel="noopener noreferrer">
                ดูคู่มือทีละขั้นตอน (PDF)
              </a>
            </div>

            <div className="bill-bank">
              <div className="bill-bank-hd">โอนเข้าบัญชีบริษัท{!PAYMENT.promptpayLive && !PAYMENT.qrImageUrl && <span className="bill-bank-tag">แนะนำ</span>}</div>
              <div className="bill-bank-row">
                <span>ธนาคาร</span>
                <b>{PAYMENT.bankName}</b>
              </div>
              <div className="bill-bank-row">
                <span>ชื่อบัญชี</span>
                <b>{PAYMENT.accountName}</b>
              </div>
              <div className="bill-bank-row">
                <span>เลขที่บัญชี</span>
                <b>{PAYMENT.accountNo}</b>
              </div>
              <div className="bill-bank-row">
                <span>สาขา</span>
                <b>{PAYMENT.bankBranch}</b>
              </div>
            </div>

            <div className="bill-slip-box">
              <div className="bill-slip-hd">
                {PAYMENT.slipOkLive ? '🔒 ส่งสลิปหลังโอนเงิน → ตรวจกับธนาคารจริง → เปิดแพ็ก' : '📎 ส่งสลิปหลังโอนเงิน → เปิดแพ็กทันที'}
              </div>
              <div className="bill-slip-desc">
                {PAYMENT.slipOkLive
                  ? <>หลังโอนเงินแล้ว อัปสลิปได้เลย — ระบบ<b>ตรวจสลิปกับ record ธนาคารจริง</b> (ยอด · บัญชีผู้รับ · กันสลิปซ้ำ)
                     ผ่านแล้วเปิดแพ็กให้อัตโนมัติภายในไม่กี่วินาที</>
                  : <>หลังโอนเงินแล้ว อัปสลิปในระบบได้เลย — <b>ระบบเปิดใช้งานแพ็กให้ทันที</b> ไม่ต้องรอแอดมิน
                     (ทีมงานตรวจสลิปย้อนหลังตามปกติ)</>}
              </div>
              {isSupabaseEnabled && (
                <label className={`bill-slip-upload${slipBusy ? ' busy' : ''}`}>
                  {slipBusy ? '⏳ กำลังส่งสลิป…' : '📤 อัปสลิปในระบบ (รูป/PDF)'}
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden disabled={slipBusy || !wsId}
                    onChange={e => uploadSlip(e.target.files?.[0])} />
                </label>
              )}
              {slipMsg && <div className="bill-slip-msg">{slipMsg}</div>}
              <div className="bill-slip-or">หรือส่งผ่านช่องทางอื่น:</div>
              <div className="bill-slip-btns">
                <a
                  className="bill-slip-btn bill-slip-line"
                  href={`https://line.me/ti/p/0817817773`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  📱 ส่งสลิปผ่าน LINE
                </a>
                <a
                  className="bill-slip-btn bill-slip-email"
                  href={`mailto:support@b-tctraining.com?subject=ยืนยันการชำระเงิน - แพ็ก ${selectedPlan.name}&body=สวัสดีครับ%0A%0Aชำระแพ็ก ${selectedPlan.name} (${cycle === 'yearly' ? 'รายปี' : 'รายเดือน'}) ฿${chargeAmount} แล้ว%0AWorkspace ID: (กรอก ID ของคุณ)%0A%0Aแนบสลิปมาด้วยครับ`}
                >
                  📧 ส่งสลิปทางอีเมล
                </a>
              </div>
            </div>

            <div className="bill-amount-row">
              <span>ยอดชำระ</span>
              <span className="bill-amount">{baht(chargeAmount)}</span>
            </div>

            {/* บัตร: dynamic checkout (เลือกแพ็ก/รอบได้ตรงราคา) ถ้า stripeLive · ไม่งั้น Payment Link (ราคาตายตัว) */}
            {isSupabaseEnabled && (stripeCheckoutEnabled || PAYMENT.stripePaymentLinkCard || PAYMENT.stripePaymentLinkPromptPay) && (
              <>
                {stripeCheckoutEnabled ? (
                  <button className="bill-xendit" onClick={() => payWithStripe()} disabled={payBusy || !wsId}>
                    {payBusy ? 'กำลังเปิดหน้าชำระเงิน…' : '💳 จ่ายผ่าน Stripe — บัตรเครดิต/เดบิต · ตัดเงินอัตโนมัติทุกงวด'}
                  </button>
                ) : PAYMENT.stripePaymentLinkCard && (
                  <button className="bill-xendit" onClick={() => payWithStripeLink('card')} disabled={payBusy || !wsId}>
                    {payBusy ? 'กำลังเปิดหน้าชำระเงิน…' : '💳 จ่ายด้วยบัตรเครดิต/เดบิต — ตัดเงินอัตโนมัติทุกงวด'}
                  </button>
                )}
                {/* PromptPay one-time: แสดงเสมอถ้ามีลิงก์ (เสริมกับบัตร subscription — PromptPay ตัดต่อเนื่องไม่ได้) */}
                {PAYMENT.stripePaymentLinkPromptPay && (
                  <button className="bill-promptpay" onClick={() => payWithStripeLink('promptpay')} disabled={payBusy || !wsId}>
                    {payBusy ? 'กำลังเปิดหน้าชำระเงิน…' : '📱 จ่ายด้วย PromptPay QR — ครั้งเดียว'}
                  </button>
                )}
                {payErr && <div className="bill-warn">⚠️ {payErr}</div>}
                <div className="bill-note">
                  ชำระเงินผ่าน Stripe · ต่ออายุอัตโนมัติทุก{cycle === 'yearly' ? 'ปี' : 'เดือน'} หากต้องการหยุดต่ออายุ ให้ตรวจสถานะสมาชิกหรือติดต่อผู้ดูแลก่อนสิ้นรอบ
                  {PAYMENT.stripePaymentLinkPromptPay ? ' · PromptPay = จ่ายครั้งเดียว' : ''}
                  <br />หลังชำระสำเร็จ ระบบเปิดใช้งานแพ็กให้อัตโนมัติ (Stripe webhook)
                </div>
              </>
            )}
            {/* Xendit/Omise = retired (ใช้ Stripe แทน) — เก็บโค้ด adapter ไว้เผื่ออนาคต แต่ไม่แสดงปุ่ม */}
            {isSupabaseEnabled && !stripeCheckoutEnabled && !PAYMENT.stripePaymentLinkCard && !PAYMENT.stripePaymentLinkPromptPay && (
              <div className="bill-soon">
                ⏳ ระบบชำระออนไลน์อัตโนมัติกำลังเปิดใช้เร็วๆ นี้ — ระหว่างนี้โอนหรือสแกน QR ด้านบน
                แล้วอัปสลิป ระบบเปิดใช้งานแพ็กให้ทันที (ทีมงานตรวจย้อนหลัง)
              </div>
            )}
            {payload && (
              <button className="bill-copy" onClick={copyPayload}>
                {copied ? '✓ คัดลอกแล้ว' : 'คัดลอกข้อมูล PromptPay QR (payload)'}
              </button>
            )}
            {!isSupabaseEnabled && (
              <button className="bill-confirm" onClick={confirmPaid}>
                ฉันชำระเงินแล้ว — เปิดใช้งาน (เดโม)
              </button>
            )}
            <div className="bill-note">
              {payload || PAYMENT.qrImageUrl
                ? 'โอนหรือสแกน QR แล้วอัปสลิป — ระบบเปิดใช้งานแพ็กให้ทันที'
                : 'โอนเข้าบัญชีบริษัทด้านบน แล้วอัปสลิป — ระบบเปิดใช้งานแพ็กให้ทันที'}
            </div>
          </div>

          <div className="bill-pay-qr">
            {PAYMENT.qrImageUrl ? (
              <>
                <div className="bill-qr-frame">
                  <div className="bill-qr-brand">สแกนจ่าย</div>
                  <img src={PAYMENT.qrImageUrl} alt="QR ชำระเงิน" width={196} height={196}
                    onError={e => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }} />
                </div>
                <div className="bill-qr-cap">Thai QR Payment · เข้าบัญชีบริษัท</div>
              </>
            ) : qrUrl ? (
              <>
                <div className="bill-qr-frame">
                  <div className="bill-qr-brand">PromptPay</div>
                  <img
                    src={qrUrl}
                    alt="PromptPay QR"
                    width={196}
                    height={196}
                    onError={e => {
                      (e.target as HTMLImageElement).style.visibility = 'hidden';
                    }}
                  />
                </div>
                <div className="bill-qr-cap">Thai QR Payment</div>
              </>
            ) : (
              <div className="bill-qr-frame placeholder">โอนเข้าบัญชีบริษัท<br />ตามเลขด้านบน</div>
            )}
          </div>
        </div>
      )}

      {sub.status === 'active' && sub.plan !== 'free' && (!isSupabaseEnabled || management.status === 'none' ||
        (management.status === 'stripe' && management.entitlementPlan === sub.plan && management.providerStatus !== 'canceled' &&
          management.paidThrough !== null && Date.parse(management.paidThrough) > Date.now())) && (
        <div className="bill-success">
          🎉 เปิดใช้งานแพ็ก <b>{PLANS.find(p => p.id === sub.plan)?.name}</b> เรียบร้อยแล้ว
          — ทีม AI ของคุณพร้อมทำงานเต็มรูปแบบ
        </div>
      )}

      {sub.status === 'refunded' && (
        <div className="bill-sub-card">
          <b>คืนเงินเต็มจำนวนแล้ว · สิทธิ์แพ็กเกจกลับเป็น Free</b>
          <p>การคืนเงินไม่ใช่การยกเลิกการต่ออายุอัตโนมัติ หากต้องการยกเลิกการต่ออายุ กรุณาติดต่อผู้ดูแลก่อนรอบถัดไป</p>
        </div>
      )}
      {/* Invoice History */}
      {sub.invoices.length > 0 && (
        <div className="bill-invoices">
          <div className="bill-inv-hd">ประวัติใบแจ้งหนี้</div>
          <div className="bill-inv-table">
            <div className="bill-inv-row bill-inv-head">
              <div>วันที่</div>
              <div>แพ็ก</div>
              <div className="bill-inv-amt">ยอด</div>
              <div className="bill-inv-st">สถานะ</div>
              <div />
            </div>
            {sub.invoices.map(inv => (
              <div key={inv.id} className="bill-inv-row">
                <div>{thaiDate(inv.date)}</div>
                <div>{PLANS.find(p => p.id === inv.plan)?.name ?? inv.plan}</div>
                <div className="bill-inv-amt">{baht(inv.amount)}
                  {(inv.refundAmount ?? 0) > 0 && <div>คืน {baht(inv.refundAmount ?? 0)} · สุทธิ {baht(inv.amount - (inv.refundAmount ?? 0))}</div>}
                </div>
                <div className="bill-inv-st">
                  <span className={`bill-inv-badge inv-${inv.status}`}>
                    {INV_BADGE[inv.status]}
                  </span>
                </div>
                <div className="bill-inv-view">
                  {inv.status === 'refunded' || inv.status === 'partially_refunded'
                    ? <span>ติดต่อผู้ดูแลเรื่องเอกสารคืนเงิน</span>
                    : <button onClick={() => setInvoiceModal(inv)}>ใบกำกับภาษี</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ISO 9001 Add-on */}
      <div className="bill-addon-section">
        <div className="bill-addon-hd">🏆 Add-on พิเศษ — ระบบมาตรฐานสากล</div>
        <div className="bill-addon-cards">
          <div className="bill-addon-card">
            <div className="bill-addon-badge">ISO 9001:2015 Add-on</div>
            <div className="bill-addon-name">ระบบบริหารคุณภาพ ISO 9001</div>
            <div className="bill-addon-tagline">สำหรับองค์กรที่มีหรือกำลังเตรียมรับรอง ISO 9001:2015</div>
            <div className="bill-addon-price-row">
              <span className="bill-addon-price">฿30,000</span>
              <span className="bill-addon-per">–49,999/ปี</span>
            </div>
            <ul className="bill-addon-feats">
              <li>ตรวจสอบ 28 ข้อกำหนด ISO 9001:2015 (ข้อ 4–10)</li>
              <li>บันทึก NC Log (ความไม่เป็นไปตามข้อกำหนด)</li>
              <li>ระบบควบคุมเอกสาร QMS ครบวงจร</li>
              <li>ตารางวางแผนการตรวจประเมินภายใน</li>
              <li>Readiness Score พร้อมใช้กับทุกหน่วยรับรอง</li>
              <li>รองรับ SGS, Bureau Veritas, TÜV SÜD</li>
            </ul>
            <button
              className={`bill-addon-btn${data.iso9001?.enabled ? ' active' : ''}`}
              onClick={() => {
                if (!data.iso9001?.enabled) {
                  const updated = { ...data, iso9001: { ...data.iso9001!, enabled: true, tier: 'basic' as const } };
                  onUpdate(updated);
                }
              }}
              disabled={data.iso9001?.enabled}
            >
              {data.iso9001?.enabled ? '✓ เปิดใช้งานแล้ว' : 'ติดต่อขอใช้งาน / เปิดใช้'}
            </button>
          </div>
        </div>
      </div>

      <div className="bill-auto-note">
        ⚙️ <b>Automate billing:</b> เมื่อเปิด "ต่ออายุอัตโนมัติ"
        ระบบจะออกใบแจ้งหนี้และต่ออายุให้ทุกรอบบิล งานเบื้องหลังจะรันด้วย Supabase Edge
        Function <code>billing-cron</code> (ตั้งเวลาด้วย pg_cron รายวัน)
        เพื่อสร้างรายการเรียกเก็บผ่าน PromptPay และอัปเดตสถานะอัตโนมัติ — ดูรายละเอียดใน{' '}
        <code>supabase/README.md</code>
      </div>

      {/* Tax Invoice Modal */}
      {invoiceModal &&
        (() => {
          const inv = invoiceModal;
          const base = Math.round(inv.amount / 1.07);
          const vat = inv.amount - base;
          const planName = PLANS.find(p => p.id === inv.plan)?.name ?? inv.plan;
          return (
            <div className="inv-overlay" onClick={() => setInvoiceModal(null)}>
              <div className="inv-modal" onClick={e => e.stopPropagation()}>
                <div className="inv-doc" id="inv-doc">
                  <div className="inv-doc-hd">
                    <div>
                      <div className="inv-doc-brand">{BRAND.product}</div>
                      <div className="inv-doc-sub">
                        ใบกำกับภาษี / ใบเสร็จรับเงิน
                        <br />
                        Tax Invoice / Receipt
                      </div>
                    </div>
                    <div className="inv-doc-no">
                      เลขที่: <b>{inv.id.toUpperCase()}</b>
                      <br />
                      วันที่: {thaiDate(inv.date)}
                    </div>
                  </div>
                  <div className="inv-doc-parties">
                    <div>
                      <span className="inv-doc-lbl">ผู้ให้บริการ / ผู้ขาย</span>
                      {COMPANY.nameTh}
                      <br />
                      {COMPANY.address}
                      <br />
                      โทร {COMPANY.tel} ·{' '}
                      {COMPANY.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                      <br />
                      เลขประจำตัวผู้เสียภาษี: {COMPANY.taxId || '(โปรดระบุใน config)'}
                      <br />
                      {PAYMENT.bankName} เลขที่ {PAYMENT.accountNo}
                      {PAYMENT.promptpayLive && (
                        <>
                          <br />
                          PromptPay: {PAYMENT.promptpayId}
                        </>
                      )}
                    </div>
                    <div>
                      <span className="inv-doc-lbl">ลูกค้า</span>ผู้ใช้ระบบ
                      <br />
                      (แก้ชื่อ/เลขผู้เสียภาษีได้ในการตั้งค่าบริษัท)
                    </div>
                  </div>
                  <table className="inv-doc-table">
                    <thead>
                      <tr>
                        <th>รายการ</th>
                        <th>จำนวนเงิน</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>แพ็กเกจ {planName} — รอบบิล 1 เดือน</td>
                        <td>{baht(base)}</td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="inv-doc-totals">
                    <div>
                      <span>มูลค่าก่อนภาษี</span>
                      <span>{baht(base)}</span>
                    </div>
                    <div>
                      <span>ภาษีมูลค่าเพิ่ม 7%</span>
                      <span>{baht(vat)}</span>
                    </div>
                    <div className="inv-doc-grand">
                      <span>ยอดรวมทั้งสิ้น</span>
                      <span>{baht(inv.amount)}</span>
                    </div>
                  </div>
                  <div className="inv-doc-foot">
                    สถานะการชำระเงิน: <b>{INV_BADGE[inv.status]}</b> · ชำระผ่าน PromptPay (Thai QR)
                  </div>
                </div>
                <div className="inv-actions">
                  <button className="inv-close" onClick={() => setInvoiceModal(null)}>
                    ปิด
                  </button>
                  <button className="inv-print" onClick={() => window.print()}>
                    พิมพ์ / บันทึก PDF
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}
