import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import {
  CEO_STRIPE_COMPANY_LIVE_ACCOUNT_ID, CEO_STRIPE_COMPANY_LIVE_PRICE_IDS,
  companyLivePriceMapMatches, stripeAccountConfigured, stripePurposeEnabled, stripeEnvironmentName,
} from '../supabase/functions/_shared/ceoStripeGate.ts';
let count=0;
for(const checkout of [undefined,'','false','true','TRUE','1']){
  for(const webhook of [undefined,'','false','true','TRUE','1']){
    assert.equal(stripePurposeEnabled('checkout',{checkout,webhook}),checkout==='true'&&webhook==='true');
    assert.equal(stripePurposeEnabled('webhook',{checkout,webhook}),webhook==='true');
    count+=2;
  }
}
assert.equal(stripePurposeEnabled('unknown',{checkout:'true',webhook:'true'}),false);
console.log('PASS '+(count+1)+'/'+(count+1)+' flag cases; no provider calls');

// Synthetic identifiers only. Preserve existing test-mode isolation and require independent
// live merchant approval plus explicit shared-merchant exclusion before using any live key.
const ceo = 'acct_ExampleCEO';
const shared = 'acct_ExampleShared';
const other = 'acct_ExampleOther';
const cases = [
  ['live', ceo, ceo, shared, true],
  ['live', shared, ceo, shared, false],
  ['live', shared, shared, shared, false],
  ['live', other, ceo, shared, false],
  ['live', ceo, undefined, shared, false],
  ['live', ceo, ceo, undefined, false],
  ['live', ceo, '', shared, false],
  ['live', ceo, ceo, '', false],
  ['live', ceo, 'not_an_account', shared, false],
  ['live', ceo, ceo, 'not_an_account', false],
  ['live', 'acct_', 'acct_', shared, false],
  ['live', ' acct_ExampleCEO', ' acct_ExampleCEO', shared, false],
  ['live', undefined, ceo, shared, false],
  ['test', shared, undefined, undefined, true],
  ['test', ceo, ceo, shared, true],
  ['test', '', ceo, shared, false],
  ['test', 'acct_', undefined, undefined, false],
  [undefined, ceo, ceo, shared, false],
  ['LIVE', ceo, ceo, shared, false],
];
for (const [mode, account, dedicatedLive, sharedLive, expected] of cases) {
  assert.equal(stripeAccountConfigured(mode, account, dedicatedLive, sharedLive), expected);
}
console.log('PASS ' + cases.length + '/' + cases.length + ' merchant account configuration cases; no provider calls');

const company = CEO_STRIPE_COMPANY_LIVE_ACCOUNT_ID;
assert.equal(stripeAccountConfigured('live', company, undefined, company, 'standard', 'true'), true);
for (const approval of [undefined, 'false', 'TRUE', true]) {
  assert.equal(stripeAccountConfigured('live', company, ceo, company, 'standard', approval), false);
}
assert.equal(stripeAccountConfigured('live', other, ceo, other, 'standard', 'true'), false);
assert.equal(stripeAccountConfigured('live', company, ceo, other, 'standard', 'true'), false);
assert.equal(stripeAccountConfigured('live', company, ceo, company, 'dedicated-qa', 'true'), false);
assert.equal(companyLivePriceMapMatches(CEO_STRIPE_COMPANY_LIVE_PRICE_IDS), true);
assert.equal(companyLivePriceMapMatches({ ...CEO_STRIPE_COMPANY_LIVE_PRICE_IDS, growth_monthly: 'price_other' }), false);
const { starter_monthly, ...missing } = CEO_STRIPE_COMPANY_LIVE_PRICE_IDS;
assert.equal(companyLivePriceMapMatches(missing), false);
assert.equal(companyLivePriceMapMatches({ ...CEO_STRIPE_COMPANY_LIVE_PRICE_IDS, other: starter_monthly }), false);
console.log('PASS 12 company merchant and exact CEO catalog cases; no provider calls');

const source = readFileSync(new URL('../supabase/functions/_shared/ceoStripe.ts', import.meta.url), 'utf8');
const configCode = stripTypeScriptTypes(source.slice(source.indexOf('export function configuration'),
  source.indexOf('export async function assertAccount')).replace('export ', ''));
const companyEnv = {
  CEO_STRIPE_MODE: 'live',
  CEO_STRIPE_ACCOUNT_ID: company,
  CEO_STRIPE_SHARED_LIVE_ACCOUNT_ID: company,
  CEO_STRIPE_COMPANY_LIVE_CEO_APPROVED: 'true',
  CEO_STRIPE_SECRET_KEY: 'rk_live_x',
  CEO_STRIPE_WEBHOOK_SECRET: 'whsec_x',
  CEO_STRIPE_CHECKOUT_ENABLED: 'true',
  CEO_STRIPE_WEBHOOK_ENABLED: 'true',
  CEO_STRIPE_VAT_RATE_ID: 'txr_fixture',
  CEO_STRIPE_PRICE_IDS: JSON.stringify(CEO_STRIPE_COMPANY_LIVE_PRICE_IDS),
  SUPABASE_URL: 'https://waigsnxhrlwtiotspaim.supabase.co',
};
function config(overrides) {
  const env = { ...companyEnv, ...overrides };
  const fn = runInNewContext(configCode + '\nconfiguration', {
    Deno: { env: { get: (key) => env[key] } },
    Stripe: class {},
    CEO_STRIPE_COMPANY_LIVE_ACCOUNT_ID, companyLivePriceMapMatches,
    stripeAccountConfigured, stripePurposeEnabled, stripeEnvironmentName,
  });
  return fn('checkout');
}
assert.equal(config({}).sharedMerchant, true);
for (const override of [
  { CEO_STRIPE_COMPANY_LIVE_CEO_APPROVED: 'false' },
  { CEO_STRIPE_PRICE_IDS: JSON.stringify({ ...CEO_STRIPE_COMPANY_LIVE_PRICE_IDS, growth_monthly: 'price_other' }) },
  { CEO_STRIPE_PRICE_IDS: '{}' },
  { CEO_STRIPE_SECRET_KEY: 'rk_test_x' },
  { CEO_STRIPE_CHECKOUT_ENABLED: 'false' },
  { SUPABASE_URL: 'https://tdeuyycqbbktacmxgktn.supabase.co' },
]) assert.equal(config(override), null);
console.log('PASS 7 actual company configuration cases; no provider calls');

const priceCode = stripTypeScriptTypes(source.slice(source.indexOf('export async function assertPrice'),
  source.indexOf('export const objectId')).replace('export ', ''));
const verifyPrice = runInNewContext(priceCode + '\nassertPrice', {
  totalAmount: () => 1490000,
  PROJECT: 'ceo-ai-thailand',
});
const product = { id: 'prod_ceo_ai_thailand_growth', active: true, metadata: { project: 'ceo-ai-thailand' } };
const price = {
  active: true, livemode: true, currency: 'thb', unit_amount: 1490000,
  tax_behavior: 'inclusive', recurring: { interval: 'year', interval_count: 1 }, product,
};
const priceConfig = {
  sharedMerchant: true, livemode: true, taxRate: 'txr_fixture',
  prices: CEO_STRIPE_COMPANY_LIVE_PRICE_IDS,
  stripe: {
    prices: { retrieve: async () => price },
    taxRates: { retrieve: async () => ({ active: true, livemode: true, inclusive: true, percentage: 7 }) },
  },
};
assert.equal(await verifyPrice(priceConfig, 'growth', 'yearly'), CEO_STRIPE_COMPANY_LIVE_PRICE_IDS.growth_yearly);
product.id = 'prod_other';
await assert.rejects(() => verifyPrice(priceConfig, 'growth', 'yearly'), /catalog_mismatch/);
product.id = 'prod_ceo_ai_thailand_growth';
product.metadata.project = 'other-project';
await assert.rejects(() => verifyPrice(priceConfig, 'growth', 'yearly'), /catalog_mismatch/);
console.log('PASS 3 company product identity and VAT proof cases; no provider calls');
