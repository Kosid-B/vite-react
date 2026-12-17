import { track } from './analytics';

const consentKey = 'ceo_ai_cookie_consent';
const pendingKey = 'ceo_ai_quickcheck_signup_pending';
const pendingMs = 24 * 60 * 60 * 1000;

type Step = 'landing_view' | 'calculated' | 'signup_form_open' | 'signup_success';
type SignupUser = { id: string; email_confirmed_at?: string | null };

export function quickcheckSignupUrl(search: string): string {
  const params = new URLSearchParams(search);
  params.set('enter', 'signup');
  params.set('from', 'quickcheck');
  return `/?${params}`;
}

export function trackQuickcheckStep(step: Step) {
  try {
    if (localStorage.getItem(consentKey) !== 'all') return;
    const key = `ceo_ai_quickcheck_funnel_${step}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    // quickcheck_funnel_landing_view, quickcheck_funnel_calculated,
    // quickcheck_funnel_signup_form_open, quickcheck_funnel_signup_success
    track(`quickcheck_funnel_${step}`);
  } catch { /* Measurement must not block signup. */ }
}

export function rememberQuickcheckSignup(userId: string) {
  try {
    if (localStorage.getItem(consentKey) !== 'all') return;
    localStorage.setItem(pendingKey, JSON.stringify({ userId, expiresAt: Date.now() + pendingMs }));
  } catch { /* Measurement must not block signup. */ }
}

export function completeQuickcheckSignup(user: SignupUser) {
  if (!user.email_confirmed_at) return;
  try {
    const pending = JSON.parse(localStorage.getItem(pendingKey) ?? 'null');
    if (!pending) return;
    const expired = Date.now() >= pending.expiresAt;
    if (!expired && pending.userId !== user.id) return;
    localStorage.removeItem(pendingKey);
    if (!expired) trackQuickcheckStep('signup_success');
  } catch { /* Measurement must not block signup. */ }
}
