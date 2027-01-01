// Shared, pure guard used by the Checkout Edge Function and browser QA build.
// No approved hostname is embedded: it must come from the independently verified
// QA deployment and be configured identically on both sides.
export const CEO_STRIPE_QA_PROJECT_URL = 'https://tdeuyycqbbktacmxgktn.supabase.co';
const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const previewHost = new RegExp(`^(?:${label}\\.vercel\\.app|${label}\\.${label}\\.workers\\.dev)$`);

export function verifiedPreviewOrigin(value: unknown): string | null {
  if (typeof value !== 'string' || value !== value.trim()) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || value !== parsed.origin || !previewHost.test(parsed.hostname)) return null;
    return parsed.origin;
  } catch { return null; }
}

// A provider suffix is syntax validation only, never the authorization boundary.
// The active origin must match the exact configured origin AND QA project.
export function isAuthorizedStripeQaPreview(input: {
  enabled: unknown;
  projectUrl: unknown;
  configuredOrigin: unknown;
  currentOrigin: unknown;
}): boolean {
  const approved = verifiedPreviewOrigin(input.configuredOrigin);
  return input.enabled === 'true' && input.projectUrl === CEO_STRIPE_QA_PROJECT_URL &&
    approved !== null && input.currentOrigin === approved;
}
