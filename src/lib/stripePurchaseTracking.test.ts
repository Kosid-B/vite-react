// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stripePurchaseParams, trackStripeCheckoutReturn } from './stripePurchaseTracking';

const { invoke, preview, production } = vi.hoisted(() => ({ invoke: vi.fn(), preview: vi.fn(), production: vi.fn() }));
vi.mock('./supabase', () => ({ supabase: { functions: { invoke } } }));
vi.mock('./qaStripePreview', () => ({
  isStripeQaPreview: preview, isStripeProductionHost: production,
  stripeCheckoutFunctionName: () => preview() ? 'ceo-stripe-qa-create-checkout' :
    production() ? 'stripe-create-checkout' : null,
}));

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
  preview.mockReturnValue(true);
  production.mockReturnValue(false);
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

it('polls while pending, routes only to the QA queue, then marks the callback once', async () => {
  vi.useFakeTimers();
  invoke.mockResolvedValueOnce({ data: { status: 'pending' }, error: null });
  invoke.mockResolvedValueOnce({ data: receipt, error: null });
  const signal = new AbortController().signal;
  const result = trackStripeCheckoutReturn(signal);
  await vi.advanceTimersByTimeAsync(0);
  expect(gtag).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2000);
  const script = document.querySelector<HTMLScriptElement>('script[src*="ceoCheckoutQaData"]');
  expect(script?.src).toBe('https://www.googletagmanager.com/gtag/js?id=G-GQQMRMERSC&l=ceoCheckoutQaData');
  script?.dispatchEvent(new Event('load'));
  await result;
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke).toHaveBeenCalledWith('ceo-stripe-qa-create-checkout', {
    body: { action: 'purchase_status', intentId }, signal,
  });
  const queue = (window as Window & { ceoCheckoutQaData?: IArguments[] }).ceoCheckoutQaData;
  expect(queue).toBeDefined();
  if (!queue) throw new Error('QA command queue not initialized');
  const event = queue.map(args => Array.from(args)).find(args => args[0] === 'event' && args[1] === 'purchase');
  expect(event?.[2]).toMatchObject({ ...stripePurchaseParams(receipt), send_to: 'G-GQQMRMERSC' });
  expect(gtag).not.toHaveBeenCalled();
  expect(localStorage.getItem('ceo_stripe_purchase_' + intentId)).toBeNull();
  (event?.[2] as { event_callback: () => void }).event_callback();
  sessionStorage.setItem('ceo_stripe_checkout_receipt', intentId);
  await trackStripeCheckoutReturn(signal);
  expect(queue.map(args => Array.from(args)).filter(args => args[0] === 'event')).toHaveLength(1);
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

it('does not request a receipt from an unauthorized host/backend', async () => {
  preview.mockReturnValue(false);
  await trackStripeCheckoutReturn(new AbortController().signal);
  expect(invoke).not.toHaveBeenCalled();
  expect(gtag).not.toHaveBeenCalled();
});
