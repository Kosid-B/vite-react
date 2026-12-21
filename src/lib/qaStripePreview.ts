import { isAuthorizedStripeQaPreview } from '../../supabase/functions/_shared/ceoStripePreviewOrigin';

export function isStripeQaBuild(): boolean {
  return import.meta.env.VITE_CEO_STRIPE_PREVIEW === 'true';
}

export function isStripeQaPreview(): boolean {
  return typeof window !== 'undefined' && isAuthorizedStripeQaPreview({
    enabled: import.meta.env.VITE_CEO_STRIPE_PREVIEW,
    projectUrl: import.meta.env.VITE_SUPABASE_URL,
    configuredOrigin: import.meta.env.VITE_CEO_STRIPE_PREVIEW_ORIGIN,
    currentOrigin: window.location.origin,
  });
}

export function isStripeProductionHost(): boolean {
  return !isStripeQaBuild() && typeof window !== 'undefined' &&
    ['ceoaithailand.org', 'www.ceoaithailand.org'].includes(window.location.hostname);
}
