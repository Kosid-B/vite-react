import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {runInNewContext} from "node:vm";
import {test} from "node:test";
import assert from "node:assert/strict";
const source=readFileSync(new URL("../supabase/functions/_shared/ceoStripe.ts",import.meta.url),"utf8");
const code=stripTypeScriptTypes(source.slice(source.indexOf("export async function assertAccount"),source.indexOf("export async function assertPrice")).replace("export ",""));
const assertAccount=runInNewContext(code+"\n;assertAccount",{});
const config=(id,enabled)=>({account:"acct_ceo_fixture",stripe:{accounts:{retrieve:async()=>({id,charges_enabled:enabled})}}});
test("suspended merchant rejects a new checkout but accepts reconciliation identity",async()=>{
  const c=config("acct_ceo_fixture",false);
  await assert.rejects(()=>assertAccount(c)); await assertAccount(c,"webhook");
});
test("wrong merchant cannot reconcile even when charges enabled",async()=>{
  await assert.rejects(()=>assertAccount(config("acct_other_fixture",true),"webhook"));
});
