import { supabase } from './supabase';

const pendingKey = 'ceo_stripe_checkout_receipt';
const measurementId = 'G-CHJ99RY1Q1';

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
    const preview = import.meta.env.VITE_CEO_STRIPE_PREVIEW === 'true' && !production;
    if (!preview && !production) return;
    const usedKey = `ceo_stripe_purchase_${intentId}`;
    if (localStorage.getItem(usedKey)) { sessionStorage.removeItem(pendingKey); return; }

    for (let attempt = 0; attempt < 12 && !signal.aborted; attempt += 1) {
      const { data, error } = await supabase.functions.invoke<PaidReceipt | { status: 'pending' } | { status: 'refunded' | 'partially_refunded'; livemode: boolean }>('stripe-create-checkout', {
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
          localStorage.getItem('ceo_ai_cookie_consent') !== 'all' || !window.gtag) return;
        function markSent() {
          try {
            localStorage.setItem(usedKey, '1');
            if (sessionStorage.getItem(pendingKey) === intentId) sessionStorage.removeItem(pendingKey);
          } catch { /* GA also deduplicates the stable transaction ID. */ }
        }
        // Preview never loads the production tag. The buffer is observed only by QA.
        window.gtag('event', 'purchase', preview ? payload : {
          ...payload, send_to: measurementId, event_callback: markSent,
        });
        if (preview) markSent();
        return;
      }
      await new Promise<void>(resolve => setTimeout(resolve, 2000));
    }
  } catch { /* Analytics never changes payment or entitlement. */ }
}
