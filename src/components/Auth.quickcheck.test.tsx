// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Auth from './Auth';
import { track } from '../lib/analytics';

const { signUp } = vi.hoisted(() => ({ signUp: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { signUp } } }));
vi.mock('../lib/analytics', () => ({ track: vi.fn() }));
vi.mock('../lib/lineLogin', () => ({ lineLoginEnabled: () => false, startLineLogin: vi.fn() }));
vi.mock('../lib/seo', () => ({ authRedirectOrigin: () => 'https://example.test' }));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('ceo_ai_cookie_consent', 'all');
  sessionStorage.clear();
  vi.clearAllMocks();
});
afterEach(cleanup);

it('opens the email signup form directly and records a confirmed signup once', async () => {
  const user = { id: 'qa-new-user', email_confirmed_at: '2026-12-17', identities: [{}] };
  signUp.mockResolvedValue({ data: { user, session: { user } }, error: null });
  render(<Auth quickcheckSignup />);
  expect(screen.getByLabelText('รหัสผ่าน').getAttribute('autocomplete')).toBe('new-password');
  fireEvent.change(screen.getByLabelText('อีเมล'), { target: { value: 'qa@example.test' } });
  fireEvent.change(screen.getByLabelText('รหัสผ่าน'), { target: { value: 'preview-test-only' } });
  fireEvent.click(screen.getByRole('button', { name: /เริ่มใช้งานเลย/ }));
  await waitFor(() => expect(track).toHaveBeenCalledWith('quickcheck_funnel_signup_success'));
  expect(signUp).toHaveBeenCalledTimes(1);
  expect(track).toHaveBeenCalledWith('quickcheck_funnel_signup_form_open');
});

it('leaves ordinary account access on the sign-in tab', () => {
  render(<Auth />);
  expect(screen.getByLabelText('รหัสผ่าน').getAttribute('autocomplete')).toBe('current-password');
  expect(track).not.toHaveBeenCalledWith('quickcheck_funnel_signup_form_open');
});
