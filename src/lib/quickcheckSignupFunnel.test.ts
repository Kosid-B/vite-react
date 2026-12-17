// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from './analytics';
import { completeQuickcheckSignup, quickcheckSignupUrl, rememberQuickcheckSignup, trackQuickcheckStep } from './quickcheckSignupFunnel';

vi.mock('./analytics', () => ({ track: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.mocked(track).mockClear();
});

describe('calculator to signup measurement', () => {
  it('opens signup and preserves campaign parameters', () => {
    const u = new URL(quickcheckSignupUrl('?utm_source=line&seg=seller&enter=auth'), 'https://example.test');
    expect(u.searchParams.get('enter')).toBe('signup');
    expect(u.searchParams.get('from')).toBe('quickcheck');
    expect(u.searchParams.get('utm_source')).toBe('line');
    expect(u.searchParams.get('seg')).toBe('seller');
  });

  it('does not send analytics without consent', () => {
    localStorage.setItem('ceo_ai_cookie_consent', 'necessary');
    trackQuickcheckStep('landing_view');
    rememberQuickcheckSignup('qa-a');
    completeQuickcheckSignup({ id: 'qa-a', email_confirmed_at: '2026-12-17' });
    expect(track).not.toHaveBeenCalled();
  });

  it('measures each stage once and only credits the confirmed new account', () => {
    localStorage.setItem('ceo_ai_cookie_consent', 'all');
    trackQuickcheckStep('landing_view');
    trackQuickcheckStep('landing_view');
    trackQuickcheckStep('calculated');
    trackQuickcheckStep('signup_form_open');
    rememberQuickcheckSignup('qa-a');
    completeQuickcheckSignup({ id: 'qa-a' });
    completeQuickcheckSignup({ id: 'qa-b', email_confirmed_at: '2026-12-17' });
    expect(track).toHaveBeenCalledTimes(3);
    completeQuickcheckSignup({ id: 'qa-a', email_confirmed_at: '2026-12-17' });
    completeQuickcheckSignup({ id: 'qa-a', email_confirmed_at: '2026-12-17' });
    expect(vi.mocked(track).mock.calls).toEqual([
      ['quickcheck_funnel_landing_view'],
      ['quickcheck_funnel_calculated'],
      ['quickcheck_funnel_signup_form_open'],
      ['quickcheck_funnel_signup_success'],
    ]);
  });
});
