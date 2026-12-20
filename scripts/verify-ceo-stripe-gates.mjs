import assert from 'node:assert/strict';
import { stripeAccountConfigured, stripePurposeEnabled } from '../supabase/functions/_shared/ceoStripeGate.ts';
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
