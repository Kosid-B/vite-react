import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {runInNewContext} from "node:vm";
import assert from "node:assert/strict";
import {test} from "node:test";
import {stripeEnvironmentName} from "../supabase/functions/_shared/ceoStripeGate.ts";
const src=readFileSync(new URL("../supabase/functions/_shared/ceoStripeCheckoutHandler.ts",import.meta.url),"utf8")
  + "\n" + readFileSync(new URL("../supabase/functions/stripe-create-checkout/index.ts",import.meta.url),"utf8");
const code=stripTypeScriptTypes(src.replace(/^import .*;\r?$/gm,"").replace(/^export /gm,""));
const id="11111111-1111-4111-8111-111111111111";
async function receipt(value,{owner=true,known=true,error=false}={}){
  let handler;let called=0;
  const state={id,workspace_id:"fixture_workspace",amount_minor:79000,plan:"starter",cycle:"monthly"};
  const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:known?state:null,error:null})};
  const user={auth:{getUser:async()=>({data:{user:{id:"fixture_owner"}},error:null})},rpc:async()=>({data:owner,error:null})};
  const admin={from:()=>query,rpc:async(name,args)=>{
    assert.equal(name,"ceo_stripe_purchase_receipt_v2");assert.equal(args.p_intent,id);called++;
    return {data:value,error:error?{code:"fixture_failure"}:null};
  }};
  runInNewContext(code,{Deno:{env:{get:()=>"fixture"},serve:fn=>handler=fn},
    Response,Request,URL,stripeEnvironmentName,console:{error:()=>{}},uuid:v=>v===id,
    isPlan:v=>v==="starter",isCycle:v=>v==="monthly",configuration:()=>({account:"acct_fixture",livemode:false}),
    createClient:(_url,_key,args)=>args?user:admin});
  const res=await handler(new Request("https://fixture.invalid",{method:"POST",headers:{Authorization:"Bearer fixture"},body:JSON.stringify({action:"purchase_status",intentId:id})}));
  return {code:res.status,body:await res.json(),called};
}
for(const [refund,status] of [[0,"paid"],[10000,"partially_refunded"],[79000,"refunded"]]){
  test("receipt refund "+refund+" -> "+status,async()=>{
    const r=await receipt({amount_minor:79000,refund_minor:refund});
    assert.equal(r.code,200);assert.equal(r.body.status,status);
    assert.equal("transactionId" in r.body,refund===0);
  });
}
test("cross workspace rejected before receipt RPC",async()=>{
  const r=await receipt({amount_minor:79000,refund_minor:0},{owner:false});assert.equal(r.code,404);assert.equal(r.called,0);
});
test("unknown intent rejected before receipt RPC",async()=>{
  const r=await receipt(null,{known:false});assert.equal(r.code,404);assert.equal(r.called,0);
});
test("impossible refund rejected",async()=>{assert.equal((await receipt({amount_minor:79000,refund_minor:79001})).code,503);});
test("ledgers pending do not report payment",async()=>{assert.equal((await receipt(null)).body.status,"pending");});
test("DB failure never reports payment",async()=>{assert.equal((await receipt(null,{error:true})).code,503);});
