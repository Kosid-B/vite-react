import { track } from './analytics';
import { QUICKCHECK_FUNNEL_EVENTS, type QuickcheckFunnelStep } from './quickcheckFunnelEvents';

const consentKey = 'ceo_ai_cookie_consent';
const pendingKey = 'ceo_ai_quickcheck_signup_pending';
const pendingMs = 24 * 60 * 60 * 1000;

type SignupUser = { id: string; email_confirmed_at?: string | null };

export function quickcheckSignupUrl(search: string): string {
  const params = new URLSearchParams(search);
  params.set('enter', 'signup');
  params.set('from', 'quickcheck');
  return `/?${params}`;
}

export function trackQuickcheckStep(step: QuickcheckFunnelStep) {
  try {
    if (localStorage.getItem(consentKey) !== 'all') return;
    const event = QUICKCHECK_FUNNEL_EVENTS[step];
    const key = `ceo_ai_${event}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    // Event names are shared with the Worker-rendered calculator in quickcheckFunnelEvents.ts.
    track(event);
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
