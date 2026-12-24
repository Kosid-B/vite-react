import { CEO_STRIPE_QA_PROJECT_URL, isAuthorizedStripeQaPreview } from '../../supabase/functions/_shared/ceoStripePreviewOrigin';

export function isStripeQaBuild(): boolean {
  return import.meta.env.VITE_CEO_STRIPE_PREVIEW === 'true';
}

export function isStripeQaBackend(): boolean {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL?.trim();
    return Boolean(url && new URL(url).origin === CEO_STRIPE_QA_PROJECT_URL);
  } catch {
    return false;
  }
}

export function isStripeQaPreview(): boolean {
  return typeof window !== 'undefined' && isAuthorizedStripeQaPreview({
    enabled: import.meta.env.VITE_CEO_STRIPE_PREVIEW,
    projectUrl: import.meta.env.VITE_SUPABASE_URL,
    configuredOrigin: import.meta.env.VITE_CEO_STRIPE_PREVIEW_ORIGIN,
    currentOrigin: window.location.origin,
  });
}

// Keep the browser on its own merchant endpoint. An invalid QA build must never fall back.
export function stripeCheckoutFunctionName(): string | null {
  if (isStripeQaBuild() || isStripeQaBackend()) return isStripeQaPreview() ? 'ceo-stripe-qa-create-checkout' : null;
  return 'stripe-create-checkout';
}

export function isStripeProductionHost(): boolean {
  return !isStripeQaBuild() && !isStripeQaBackend() && typeof window !== 'undefined' &&
    ['ceoaithailand.org', 'www.ceoaithailand.org'].includes(window.location.hostname);
}
