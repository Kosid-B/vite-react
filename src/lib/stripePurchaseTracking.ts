import { supabase } from './supabase';

const pendingKey = 'ceo_stripe_checkout_receipt';
const measurementId = 'G-CHJ99RY1Q1';

// A dedicated queue prevents the QA tag from reading Production's buffered events.
const qaMeasurementId = 'G-GQQMRMERSC';
type QaTag = (...args: unknown[]) => void;
let qaTagReady: Promise<QaTag | null> | undefined;

function loadQaTag() {
  qaTagReady ??= new Promise<QaTag | null>(resolve => {
    const queue: IArguments[] = [];
    const qaWindow = window as Window & { ceoCheckoutQaData?: IArguments[] };
    qaWindow.ceoCheckoutQaData = queue;
    const tag: QaTag = function () { queue.push(arguments); };
    tag('js', new Date());
    tag('config', qaMeasurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' +
      qaMeasurementId + '&l=ceoCheckoutQaData';
    script.onload = () => resolve(tag);
    script.onerror = () => { script.remove(); qaTagReady = undefined; resolve(null); };
    document.head.appendChild(script);
  });
  return qaTagReady;
}

type PaidReceipt = {
  status: 'paid';
  transactionId: string;
  amountMinor: number;
  taxMinor: number;
  plan: 'starter' | 'growth' | 'scale';
  cycle: 'monthly' | 'yearly';
  livemode: boolean;
};

export function stripePurchaseParams(receipt: PaidReceipt) {
  if (receipt.status !== 'paid' || !/^ceo_stripe_[\da-f-]{36}$/i.test(receipt.transactionId) ||
    !Number.isSafeInteger(receipt.amountMinor) || !Number.isSafeInteger(receipt.taxMinor) ||
    receipt.taxMinor < 0 || receipt.amountMinor <= receipt.taxMinor ||
    !['starter', 'growth', 'scale'].includes(receipt.plan) ||
    !['monthly', 'yearly'].includes(receipt.cycle)) return null;
  const value = (receipt.amountMinor - receipt.taxMinor) / 100;
  return {
    transaction_id: receipt.transactionId,
    currency: 'THB',
    value,
    tax: receipt.taxMinor / 100,
    payment_provider: 'stripe',
    items: [{
      item_id: `ceo_${receipt.plan}_${receipt.cycle}`,
      item_name: `CEO AI Thailand ${receipt.plan} ${receipt.cycle}`,
      price: value,
      quantity: 1,
    }],
  };
}

export async function trackStripeCheckoutReturn(signal: AbortSignal) {
  try {
    if (!supabase || localStorage.getItem('ceo_ai_cookie_consent') !== 'all') return;
    const intentId = sessionStorage.getItem(pendingKey);
    if (!intentId || !/^[\da-f-]{36}$/i.test(intentId)) return;
    const production = ['ceoaithailand.org', 'www.ceoaithailand.org'].includes(window.location.hostname);
    const preview = import.meta.env.VITE_CEO_STRIPE_PREVIEW === 'true' &&
      import.meta.env.VITE_SUPABASE_URL === 'https://tdeuyycqbbktacmxgktn.supabase.co' &&
      window.location.hostname.endsWith('.vercel.app') && !production;
    if (!preview && !production) return;
    const usedKey = `ceo_stripe_purchase_${intentId}`;
    if (localStorage.getItem(usedKey)) { sessionStorage.removeItem(pendingKey); return; }

    for (let attempt = 0; attempt < 12 && !signal.aborted; attempt += 1) {
      const { data, error } = await supabase.functions.invoke<PaidReceipt | { status: 'pending' }>('stripe-create-checkout', {
        body: { action: 'purchase_status', intentId },
        signal,
      });
      if (signal.aborted) return;
      if (error && [401, 403, 404].includes(error.context?.status)) {
        sessionStorage.removeItem(pendingKey);
        return;
      }
      if (!error && data?.status === 'paid') {
        const payload = stripePurchaseParams(data);
        if (!payload || data.livemode !== production ||
          localStorage.getItem('ceo_ai_cookie_consent') !== 'all') return;
        function markSent() {
          try {
            localStorage.setItem(usedKey, '1');
            if (sessionStorage.getItem(pendingKey) === intentId) sessionStorage.removeItem(pendingKey);
          } catch { /* GA also deduplicates the stable transaction ID. */ }
        }
        if (preview) {
          const tag = await loadQaTag();
          if (!tag || signal.aborted || localStorage.getItem('ceo_ai_cookie_consent') !== 'all') return;
          tag('event', 'purchase', {
            ...payload, send_to: qaMeasurementId, debug_mode: true, event_callback: markSent,
          });
          return;
        }
        window.gtag?.('event', 'purchase', {
          ...payload, send_to: measurementId, event_callback: markSent,
        });
        return;
      }
      await new Promise<void>(resolve => setTimeout(resolve, 2000));
    }
  } catch { /* Analytics never changes payment or entitlement. */ }
}
