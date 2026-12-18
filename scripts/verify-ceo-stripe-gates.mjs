import assert from 'node:assert/strict';
import { stripePurposeEnabled } from '../supabase/functions/_shared/ceoStripeGate.ts';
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
