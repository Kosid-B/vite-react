// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://checkout-qa.vercel.app/"}
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stripePurchaseParams, trackStripeCheckoutReturn } from './stripePurchaseTracking';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('./supabase', () => ({ supabase: { functions: { invoke } } }));

const intentId = '952e225d-13a3-48eb-a43b-61c31867eb56';
const receipt = {
  status: 'paid' as const,
  transactionId: 'ceo_stripe_' + intentId,
  plan: 'growth' as const,
  cycle: 'monthly' as const,
  livemode: false,
  amountMinor: 149000,
  taxMinor: 9748,
};
const gtag = vi.fn();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  sessionStorage.setItem('ceo_stripe_checkout_receipt', intentId);
  localStorage.setItem('ceo_ai_cookie_consent', 'all');
  vi.stubEnv('VITE_CEO_STRIPE_PREVIEW', 'true');
  vi.stubEnv('VITE_SUPABASE_URL', 'https://tdeuyycqbbktacmxgktn.supabase.co');
  window.gtag = gtag;
  invoke.mockReset();
  gtag.mockClear();
});

afterEach(() => {
  delete window.gtag;
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it('uses the verified amount before VAT and a stable Stripe transaction ID', () => {
  const params = stripePurchaseParams(receipt);
  expect(params).toMatchObject({
    transaction_id: receipt.transactionId, currency: 'THB', value: 1392.52, tax: 97.48,
    payment_provider: 'stripe',
    items: [{ item_id: 'ceo_growth_monthly', quantity: 1, price: 1392.52 }],
  });
  expect(stripePurchaseParams({ ...receipt, taxMinor: 149000 })).toBeNull();
});

it('polls while the webhook is pending, then tracks the verified receipt once', async () => {
  vi.useFakeTimers();
  invoke.mockResolvedValueOnce({ data: { status: 'pending' }, error: null });
  invoke.mockResolvedValueOnce({ data: receipt, error: null });
  const signal = new AbortController().signal;
  const result = trackStripeCheckoutReturn(signal);
  await vi.advanceTimersByTimeAsync(0);
  expect(gtag).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2000);
  const script = document.querySelector<HTMLScriptElement>('script[src*="G-GQQMRMERSC"]');
  expect(script?.src).toBe('https://www.googletagmanager.com/gtag/js?id=G-GQQMRMERSC&l=ceoCheckoutQaData');
  script?.dispatchEvent(new Event('load'));
  await result;
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke).toHaveBeenCalledWith('stripe-create-checkout', {
    body: { action: 'purchase_status', intentId }, signal,
  });
  const qaWindow = window as Window & { ceoCheckoutQaData?: IArguments[] };
  const qaData = qaWindow.ceoCheckoutQaData;
  if (!qaData) throw new Error('QA analytics queue was not initialized');
  const [event] = qaData.map(args => Array.from(args)).filter(args => args[0] === 'event');
  expect(event).toEqual(['event', 'purchase', {
    ...stripePurchaseParams(receipt), send_to: 'G-GQQMRMERSC', debug_mode: true,
    event_callback: expect.any(Function),
  }]);
  event[2].event_callback();
  sessionStorage.setItem('ceo_stripe_checkout_receipt', intentId);
  await trackStripeCheckoutReturn(signal);
  expect(qaData.filter(args => args[0] === 'event')).toHaveLength(1);
  expect(gtag).not.toHaveBeenCalled();
});

it('does not request a receipt without current consent', async () => {
  localStorage.removeItem('ceo_ai_cookie_consent');
  await trackStripeCheckoutReturn(new AbortController().signal);
  expect(invoke).not.toHaveBeenCalled();
  expect(gtag).not.toHaveBeenCalled();
});

it('does not send a Live receipt from the Preview', async () => {
  invoke.mockResolvedValue({ data: { ...receipt, livemode: true }, error: null });
  await trackStripeCheckoutReturn(new AbortController().signal);
  expect(gtag).not.toHaveBeenCalled();
});

it('does not report purchase for a missing or inaccessible receipt', async () => {
  invoke.mockResolvedValue({ data: null, error: { context: { status: 404 } } });
  await trackStripeCheckoutReturn(new AbortController().signal);
  expect(gtag).not.toHaveBeenCalled();
});
