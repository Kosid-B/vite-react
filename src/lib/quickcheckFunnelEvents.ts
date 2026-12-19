// Shared by the React signup flow and server-rendered calculator and acquisition pages.
export const QUICKCHECK_FUNNEL_EVENTS = {
  landing_view: 'quickcheck_funnel_landing_view',
  calculated: 'quickcheck_funnel_calculated',
  signup_form_open: 'quickcheck_funnel_signup_form_open',
  signup_success: 'quickcheck_funnel_signup_success',
} as const;

export type QuickcheckFunnelStep = keyof typeof QUICKCHECK_FUNNEL_EVENTS;
