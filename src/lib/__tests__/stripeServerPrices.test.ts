import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PLAN_PRICE_NUM, annualPrice, ANNUAL_MONTHS_CHARGED } from '../access';
import { CEO_MONTHLY_PRICE_THB, ANNUAL_MONTHS_CHARGED as SERVER_ANNUAL } from '../../../supabase/functions/_shared/ceoPlanPricing';

const read = (p: string) => readFileSync(p, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const PLANS = ['starter', 'growth', 'scale'] as const;
const WEBHOOK = 'supabase/functions/stripe-webhook/index.ts';

describe('Server pricing and legacy routing contracts', () => {
  it('matches the approved six gross THB prices and the shared server catalog', () => {
    expect(ANNUAL_MONTHS_CHARGED).toBe(10);
    expect(SERVER_ANNUAL).toBe(ANNUAL_MONTHS_CHARGED);
    expect(CEO_MONTHLY_PRICE_THB).toEqual({ starter: 790, growth: 1490, scale: 5900 });
    expect(PLAN_PRICE_NUM).toEqual({ free: 0, ...CEO_MONTHLY_PRICE_THB });
    expect(PLANS.map(p => annualPrice(p))).toEqual([7900, 14900, 59000]);
  });
  it('production checkout uses the shared handler, server-selected price and amount checks', () => {
    expect(read('supabase/functions/stripe-create-checkout/index.ts')).toMatch(/ceoStripeCheckoutHandler\("standard"\)/);
    const handler = read('supabase/functions/_shared/ceoStripeCheckoutHandler.ts');
    expect(handler).toMatch(/line_items:\s*\[\{\s*price:\s*priceId/);
    expect(handler).toMatch(/p_amount:\s*totalAmount\(plan, cycle\)/);
    expect(handler).toMatch(/session\.amount_total\s*!==\s*totalAmount\(plan, cycle\)/);
    expect(read('supabase/functions/_shared/ceoStripe.ts')).toContain('ceoPlanPricing.ts');
  });
  it('slip verifier uses shared canonical pricing and rejects insufficient payment', () => {
    const slip = read('supabase/functions/verify-slip/index.ts');
    expect(slip).toContain('ceoPlanPricing.ts');
    expect(slip).toMatch(/PRICE_MONTHLY[^=]*=\s*CEO_MONTHLY_PRICE_THB/);
    expect(slip).toMatch(/expected = PRICE_MONTHLY\[plan\] \* \(cycle === "yearly" \? ANNUAL_MONTHS_CHARGED : 1\)/);
    expect(slip).toMatch(/paidAmount \+ 0\.01 >= expected/);
  });
  it('keeps all historic 10- and 11-month prices readable without ambiguity', () => {
    const body = read(WEBHOOK);
    const amounts = PLANS.flatMap(p => [PLAN_PRICE_NUM[p], annualPrice(p), PLAN_PRICE_NUM[p] * 11]);
    expect(new Set(amounts).size).toBe(amounts.length);
    for (const p of PLANS) for (const amount of [PLAN_PRICE_NUM[p], annualPrice(p), PLAN_PRICE_NUM[p] * 11]) {
      expect(body).toContain(`${amount}: { plan: "${p}"`);
    }
  });
  it('legacy webhook does not also process events owned by the project intent webhook', () => {
    const body = read(WEBHOOK);
    for (const [event, guard] of [
      ['checkout.session.completed', 'if (s.metadata?.project || s.metadata?.intent_id)'],
      ['invoice.paid', 'if (meta.project || meta.intent_id)'],
      ['customer.subscription.deleted', 'if (meta.project || meta.intent_id)'],
    ]) {
      const start = body.indexOf(`if (event.type === "${event}")`);
      expect(start).toBeGreaterThan(-1);
      const branch = body.slice(start, body.indexOf('const workspaceId', start));
      expect(branch).toContain(guard);
      expect(branch).toContain('delegated_to_project_webhook');
    }
  });
});
