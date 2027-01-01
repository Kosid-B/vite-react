import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {runInNewContext} from "node:vm";
import assert from "node:assert/strict";
import {test} from "node:test";
const source=readFileSync(new URL("../src/lib/access.ts",import.meta.url),"utf8");
const code=stripTypeScriptTypes(source.replace(/^import .*;\r?$/gm,"").replace(/^export \{.*\};\r?$/gm,"").replace(/^export /gm,""));
const ctx={Date,CEO_MONTHLY_PRICE_THB:{starter:790,growth:1490,scale:5900},ANNUAL_MONTHS_CHARGED:10,
  isSupabaseEnabled:true,isFoundingPremiumActive:()=>true};
const access=runInNewContext(code+"\n;({effectiveRank,canAccess,isExpired,planLabel})",ctx);
test("refunded status overrides stale paid plan",()=>{
  const d={subscription:{plan:"scale",status:"refunded",currentPeriodEnd:new Date(Date.now()+86400000).toISOString()}};
  assert.equal(access.effectiveRank(d),0);
  assert.equal(access.canAccess(d,"admin"),false);
  assert.equal(access.canAccess(d,"trade"),false);
  assert.equal(access.canAccess(d,"analytics"),false);
  assert.equal(access.canAccess(d,"dashboard"),true);
  assert.equal(access.isExpired(d),false);
  assert.match(access.planLabel(d),/คืนเงิน/);
});
test("valid paid growth still accesses relevant feature",()=>{
  const d={subscription:{plan:"growth",status:"active",currentPeriodEnd:new Date(Date.now()+86400000).toISOString()}};
  assert.equal(access.effectiveRank(d),2);
  assert.equal(access.canAccess(d,"analytics"),true);
  assert.equal(access.canAccess(d,"admin"),false);
});
