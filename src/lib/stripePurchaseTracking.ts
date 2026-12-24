import { supabase } from './supabase';
import { isStripeProductionHost, isStripeQaPreview, stripeCheckoutFunctionName } from './qaStripePreview';

const pendingKey = 'ceo_stripe_checkout_receipt';
const measurementId = 'G-CHJ99RY1Q1';
const qaMeasurementId = 'G-GQQMRMERSC';
type QaTag = (...args: unknown[]) => void;
let qaTagReady: Promise<QaTag | null> | undefined;
const qaQueued = new Set<string>();

// GA4 QA must not consume index.html's default dataLayer: it can contain
// queued Production commands even on a Preview. Load a separate named queue.
function loadQaTag(): Promise<QaTag | null> {
  if (!isStripeQaPreview()) return Promise.resolve(null);
  if (qaTagReady) return qaTagReady;
  const loaded = new Promise<QaTag | null>(resolve => {
    const queue: IArguments[] = [];
    const qaWindow = window as Window & { ceoCheckoutQaData?: IArguments[] };
    qaWindow.ceoCheckoutQaData = queue;
    // Google tag expects its documented command queue to receive Arguments objects.
    // https://developers.google.com/tag-platform/gtagjs
    const tag: QaTag = function () {
      // eslint-disable-next-line prefer-rest-params -- preserve the Google tag command ABI
      queue.push(arguments);
    };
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
    const finish = (result: QaTag | null) => {
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      if (!result) script.remove();
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), 8000);
    script.onload = () => finish(tag);
    script.onerror = () => finish(null);
    document.head.appendChild(script);
  }).catch(() => null);
  qaTagReady = loaded;
  void loaded.then(tag => { if (!tag && qaTagReady === loaded) qaTagReady = undefined; });
  return loaded;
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
    const production = isStripeProductionHost();
    const preview = isStripeQaPreview();
    const endpoint = stripeCheckoutFunctionName();
    if (!endpoint || (!preview && !production)) return;
    const usedKey = `ceo_stripe_purchase_${intentId}`;
    if (localStorage.getItem(usedKey)) { sessionStorage.removeItem(pendingKey); return; }

    for (let attempt = 0; attempt < 12 && !signal.aborted; attempt += 1) {
      const { data, error } = await supabase.functions.invoke<PaidReceipt | { status: 'pending' } | { status: 'refunded' | 'partially_refunded'; livemode: boolean }>(endpoint, {
        body: { action: 'purchase_status', intentId },
        signal,
      });
      if (signal.aborted) return;
      if (error && [401, 403, 404].includes(error.context?.status)) {
        sessionStorage.removeItem(pendingKey);
        return;
      }
      if (!error && (data?.status === 'refunded' || data?.status === 'partially_refunded')) {
        if (data.livemode === production && sessionStorage.getItem(pendingKey) === intentId) {
          sessionStorage.removeItem(pendingKey);
        }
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
          if (!tag || signal.aborted || !isStripeQaPreview() ||
            localStorage.getItem('ceo_ai_cookie_consent') !== 'all' ||
            localStorage.getItem(usedKey) || qaQueued.has(intentId)) return;
          // Guard concurrent returns while the QA callback is pending. Stable
          // transaction id remains the reporting dedup key across reloads.
          qaQueued.add(intentId);
          const timer = window.setTimeout(() => qaQueued.delete(intentId), 12000);
          try {
            tag('event', 'purchase', {
              ...payload, send_to: qaMeasurementId,
              event_callback: () => { window.clearTimeout(timer); qaQueued.delete(intentId); markSent(); },
            });
          } catch {
            window.clearTimeout(timer);
            qaQueued.delete(intentId);
          }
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
