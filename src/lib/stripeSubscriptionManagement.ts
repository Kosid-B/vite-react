/** No local subscription status is evidence that Stripe will stop or renew billing. */
export type StripeManagementStatus =
  | { status: 'loading' | 'unavailable' | 'none' }
  | { status: 'pending'; plan: 'starter' | 'growth' | 'scale'; cycle: 'monthly' | 'yearly' }
  | { status: 'stripe'; providerStatus: string; cycle: 'monthly' | 'yearly'; periodEnd: string;
      entitlementPlan: 'free' | 'starter' | 'growth' | 'scale'; paidThrough: string | null;
      cancelAtPeriodEnd: boolean; customCancellationScheduled: boolean; canCancel: boolean };

export function parseStripeManagement(value: unknown): StripeManagementStatus {
  if (!value || typeof value !== 'object') return { status: 'unavailable' };
  const v = value as Record<string, unknown>;
  const cycle = v.cycle;
  if (v.status === 'none') return { status: 'none' };
  if (cycle !== 'monthly' && cycle !== 'yearly') return { status: 'unavailable' };
  if (v.status === 'pending' && (v.plan === 'starter' || v.plan === 'growth' || v.plan === 'scale')) {
    return { status: 'pending', plan: v.plan, cycle };
  }
  if (v.status === 'stripe' && typeof v.providerStatus === 'string' &&
      ['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'incomplete_expired', 'paused', 'canceled'].includes(v.providerStatus) &&
      typeof v.periodEnd === 'string' && Number.isFinite(Date.parse(v.periodEnd)) &&
      (v.entitlementPlan === 'free' || v.entitlementPlan === 'starter' || v.entitlementPlan === 'growth' || v.entitlementPlan === 'scale') &&
      (v.entitlementPlan === 'free' ? v.paidThrough === null : typeof v.paidThrough === 'string' && Number.isFinite(Date.parse(v.paidThrough))) &&
      typeof v.cancelAtPeriodEnd === 'boolean' && typeof v.customCancellationScheduled === 'boolean' && typeof v.canCancel === 'boolean') {
    const canCancel = v.canCancel && !v.cancelAtPeriodEnd && !v.customCancellationScheduled &&
      ['active', 'trialing', 'past_due', 'unpaid'].includes(v.providerStatus);
    return { status: 'stripe', providerStatus: v.providerStatus, cycle, periodEnd: v.periodEnd,
      entitlementPlan: v.entitlementPlan, paidThrough: v.paidThrough as string | null,
      cancelAtPeriodEnd: v.cancelAtPeriodEnd, customCancellationScheduled: v.customCancellationScheduled, canCancel };
  }
  return { status: 'unavailable' };
}

export function mayStartStripeCheckout(status: StripeManagementStatus, plan: string, cycle: string): boolean {
  return status.status === 'none' || (status.status === 'pending' && status.plan === plan && status.cycle === cycle);
}
