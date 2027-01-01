// Mock-only owner management tests. No real provider, customer, database or payment calls.
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CEO_STRIPE_QA_PROJECT_URL, verifiedPreviewOrigin } from '../supabase/functions/_shared/ceoStripePreviewOrigin.ts';
import { stripeEnvironmentName } from '../supabase/functions/_shared/ceoStripeGate.ts';
const src = readFileSync(new URL('../supabase/functions/_shared/ceoStripeCheckoutHandler.ts',import.meta.url),'utf8')
  + '\n' + readFileSync(new URL('../supabase/functions/stripe-create-checkout/index.ts',import.meta.url),'utf8');
const code = stripTypeScriptTypes(src.replace(/^import .*;\r?$/gm,'').replace(/^export /gm,''));
const helper = stripTypeScriptTypes(readFileSync(new URL('../src/lib/stripeSubscriptionManagement.ts',import.meta.url),'utf8').replace(/^export /gm,''));
const methods = runInNewContext(helper + '\n;({parseStripeManagement,mayStartStripeCheckout})');
const workspace = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const owner = 'fixture-owner';
const end = Math.floor(Date.now()/1000)+86400*30;
const updated = '2026-12-21T10:00:00+00:00';
const intentBase = {id, workspace_id:workspace, owner_id:owner, account_id:'acct_fixture', livemode:false, plan:'starter',cycle:'monthly',
  price_id:'price_fixture', amount_minor:79000,state:'active',session_id:'cs_fixture',subscription_id:'sub_fixture',customer_id:'cus_fixture',paid_through:new Date(end*1000).toISOString(),entitlement_updated_at:updated};
const metadata = {project:'ceo-ai-thailand',intent_id:id,workspace_id:workspace,plan_id:'starter',cycle:'monthly'};
const providerBase = {id:'sub_fixture',livemode:false,customer:'cus_fixture',metadata,items:{has_more:false,data:[{price:{id:'price_fixture'},quantity:1}]},
  status:'active',current_period_end:end,cancel_at_period_end:false,cancel_at:null};
const sessionBase = {id:'cs_fixture',livemode:false,mode:'subscription',status:'complete',payment_status:'paid',metadata,
  client_reference_id:id,subscription:'sub_fixture',customer:'cus_fixture'};
async function call(opts={}) {
  const {action='subscription_status',confirm=true,ownerCheck=true,secondOwner=true,auth=true,gate=true,intent=intentBase,
    configAvailable=true,planProof={plan:'starter',updated_at:updated},receipt={amount_minor:79000,refund_minor:0},
    session=sessionBase,provider=providerBase,readback=true,updateError=false,workspaceId=workspace} = opts;
  let handler, queries=0, owners=0, reads=0, accountReads=0, updates=[], row=structuredClone(provider);
  const client={auth:{getUser:async()=>auth?{data:{user:{id:owner}}}:{data:{user:null},error:{code:'bad_auth'}}},
    rpc:async(name,args)=>{assert.equal(name,'ceo_stripe_is_workspace_owner');assert.equal(args.p_workspace,workspace);owners++;
      return {data:owners===1?ownerCheck:secondOwner,error:null};}};
  const admin={from:(table)=>{queries++;const query={select:()=>query,eq:(key,value)=>{assert.equal(key,'workspace_id');assert.equal(value,workspace);return query;},
      in:(key,states)=>{assert.equal(key,'state');assert.deepEqual([...states],['pending','active']);return query;},
      maybeSingle:async()=>({data:table==='workspace_plan'?planProof:intent,error:null})}; return query;},
    rpc:async(name,args)=>{assert.equal(name,'ceo_stripe_purchase_receipt_v2');assert.equal(args.p_intent,id);return {data:receipt,error:null};}};
  const config={account:'acct_fixture',livemode:false,stripe:{checkout:{sessions:{retrieve:async(s)=>{assert.equal(s,'cs_fixture');return session;}}},
    subscriptions:{retrieve:async(s)=>{assert.equal(s,'sub_fixture');reads++;return structuredClone(row);},
      update:async(s,args,options)=>{updates.push([s,JSON.parse(JSON.stringify(args)),JSON.parse(JSON.stringify(options))]);
        if(updateError)throw new Error('mock provider refusal');if(readback)row={...row,cancel_at_period_end:true};return row;}}}};
  runInNewContext(code,{Deno:{env:{get:(key)=>key==='CEO_STRIPE_OWNER_CANCELLATION_ENABLED'?(gate?'true':'false'):key==='CEO_STRIPE_MODE'?'test':key==='SUPABASE_URL'?CEO_STRIPE_QA_PROJECT_URL:key==='CEO_STRIPE_PREVIEW_ORIGIN'?'https://fixture-r04.vercel.app':'fixture'},serve:fn=>handler=fn},
    Request,Response,URL,Date,CEO_STRIPE_QA_PROJECT_URL,verifiedPreviewOrigin,stripeEnvironmentName,console:{error:()=>{}},uuid:v=>v===workspace,isPlan:v=>v==='starter',isCycle:v=>v==='monthly',
    objectId:v=>typeof v==='string'?v:v?.id??'',PROJECT:'ceo-ai-thailand',configuration:()=>configAvailable?config:null,
    assertAccount:async(_config,purpose)=>{assert.equal(purpose,'webhook');accountReads++;},createClient:(_url,_key,args)=>args?client:admin});
  const headers=auth?{Authorization:'Bearer fixture'}:{};
  const response=await handler(new Request('https://fixture.invalid',{method:'POST',headers,body:JSON.stringify({action,workspaceId,confirm})}));
  return {status:response.status,body:await response.json(),queries,owners,reads,accountReads,updates};
}
const cancel={action:'cancel_at_period_end'};
test('authenticated owner only; unauthenticated/cross-workspace do not read data',async()=>{
  for(const spec of [{auth:false},{ownerCheck:false},{workspaceId:'wrong'}]){const result=await call(spec);assert.equal(result.status,spec.auth===false?401:spec.ownerCheck===false?403:400);assert.equal(result.queries,0);assert.equal(result.updates.length,0);}
});
test('unmapped workspace is none; unknown cancel 404; pending may resume same checkout only',async()=>{
  assert.equal((await call({intent:null})).body.status,'none');assert.equal((await call({...cancel,intent:null})).status,404);
  const p={...intentBase,state:'pending'};const r=await call({intent:p});assert.equal(r.body.status,'pending');assert.equal(r.reads,0);
  assert.equal((await call({...cancel,intent:p})).status,409);
});
test('fail closed on wrong account, wrong mode, absent config, owner drift, unverified receipt/plan',async()=>{
  for(const spec of [{intent:{...intentBase,account_id:'acct_other'}},{intent:{...intentBase,livemode:true}},
    {configAvailable:false},{intent:{...intentBase,owner_id:'other'}},{planProof:{plan:'starter',updated_at:'old'}},{receipt:null},
    {receipt:{amount_minor:79000,refund_minor:79001}}]){
    const r=await call({...cancel,...spec});assert.equal(r.status,503);assert.equal(r.reads,0);assert.equal(r.updates.length,0);
  }
});
test('exact server provider/receipt readback is visible; no local writes/provider mutations',async()=>{
  const r=await call();assert.equal(r.status,200);assert.equal(r.body.status,'stripe');assert.equal(r.body.canCancel,true);
  assert.equal(r.body.cancelAtPeriodEnd,false);assert.equal(r.body.entitlementPlan,'starter');assert.equal(r.body.paidThrough,intentBase.paid_through);assert.equal(r.reads,1);assert.equal(r.updates.length,0);
});
test('full refund with Free plan still shows a mapped Stripe subscription; refund is not cancellation',async()=>{
  const r=await call({planProof:{plan:'free',updated_at:updated},receipt:{amount_minor:79000,refund_minor:79000}});
  assert.equal(r.status,200);assert.equal(r.body.status,'stripe');assert.equal(r.body.canCancel,true);assert.equal(r.body.entitlementPlan,'free');assert.equal(r.body.paidThrough,null);
});
test('wrong session metadata or provider price/customer/metadata rejected before mutation',async()=>{
  for(const spec of [{session:{...sessionBase,customer:'cus_other'}},{session:{...sessionBase,metadata:{...metadata,workspace_id:'other'}}},
    {provider:{...providerBase,customer:'cus_other'}},{provider:{...providerBase,items:{has_more:false,data:[{price:{id:'price_other'},quantity:1}]}}}]){
    const r=await call({...cancel,...spec});assert.equal(r.status,503);assert.equal(r.updates.length,0);
  }
});
test('explicit affirmative confirmation and independently enabled cancellation gate required',async()=>{
  assert.equal((await call({...cancel,confirm:false})).status,400);
  const disabled=await call({...cancel,gate:false});assert.equal(disabled.status,503);assert.equal(disabled.updates.length,0);
  assert.equal((await call({gate:false})).body.canCancel,false);
});
test('exact owner request schedules period-end cancellation only, then verifies readback',async()=>{
  const r=await call(cancel);assert.equal(r.status,200);assert.equal(r.body.cancelAtPeriodEnd,true);assert.equal(r.body.canCancel,false);
  assert.equal(r.owners,2);assert.equal(r.reads,2);assert.deepEqual(r.updates,[['sub_fixture',{cancel_at_period_end:true,proration_behavior:'none'},{idempotencyKey:`ceo-cancel-period-${id}-${end}`}]]);
});
test('already scheduled, repeated, or already canceled request makes no provider mutation',async()=>{
  for(const provider of [{...providerBase,cancel_at_period_end:true},{...providerBase,status:'canceled'}]){
    const r=await call({...cancel,provider});assert.equal(r.status,200);assert.equal(r.updates.length,0);
  }
});
test('custom scheduled cancellation, expired period, ownership drift, or unconfirmed provider are not success',async()=>{
  for(const [spec,status] of [[{provider:{...providerBase,cancel_at:end-100}},409],[{provider:{...providerBase,current_period_end:1}},409],
    [{secondOwner:false},403],[{readback:false},503],[{updateError:true},503]]){
    const r=await call({...cancel,...spec});assert.equal(r.status,status);assert.equal(r.body.cancelAtPeriodEnd,undefined);
  }
});
test('UI parser fails closed and never makes pending, active, or unknown checkout eligible except exact resume',()=>{
  const {parseStripeManagement,mayStartStripeCheckout}=methods;
  assert.equal(parseStripeManagement({status:'stripe'}).status,'unavailable');
  assert.equal(mayStartStripeCheckout(parseStripeManagement(null),'starter','monthly'),false);
  assert.equal(mayStartStripeCheckout(parseStripeManagement({status:'none'}),'starter','monthly'),true);
  const pending=parseStripeManagement({status:'pending',plan:'starter',cycle:'monthly'});
  assert.equal(mayStartStripeCheckout(pending,'starter','monthly'),true);assert.equal(mayStartStripeCheckout(pending,'growth','monthly'),false);
  const active=parseStripeManagement({status:'stripe',providerStatus:'active',cycle:'monthly',periodEnd:new Date().toISOString(),entitlementPlan:'starter',paidThrough:new Date().toISOString(),cancelAtPeriodEnd:true,customCancellationScheduled:false,canCancel:true});
  assert.equal(active.canCancel,false);assert.equal(mayStartStripeCheckout(active,'starter','monthly'),false);
});
test('Billing offline demo mutations are guarded and provider cancel does not modify subscription state',async()=>{
  const bill=readFileSync(new URL('../src/pages/Billing.tsx',import.meta.url),'utf8');
  // Execute the actual Billing actions with isolated dependencies. Online actions
  // may request checkout but cannot manufacture a receipt or change a workspace.
  const actionFor = name => {
    const start = bill.indexOf('async function ' + name + '() {');
    assert.ok(start >= 0);
    const end = bill.indexOf('\n  }', start);
    assert.ok(end > start);
    return stripTypeScriptTypes(bill.slice(start,end + 4));
  };
  const calls = [];
  const sub = { plan:'growth', status:'active', billingCycle:'monthly', invoices:[] };
  const env = {
    sub, data:{subscription:sub}, wsId:'A', isSupabaseEnabled:true,
    stripeCheckoutEnabled:true, management:{status:'none'}, legacyCancellationEnabled:false,
    window:{confirm:()=>true}, setRenewMsg:()=>{}, setCancelBusy:()=>{}, setCancelErr:()=>{},
    track:()=>{}, cancelReasonText:()=>'', PLANS:[{id:'growth',price:1490}], addMonths:()=> 'later',
    payWithStripe:async (plan,cycle)=>calls.push([plan,cycle]),
    onUpdate:value=>calls.push(value), cancelStripeSubscription:async()=>({ok:false}),
    onServerSubscription:()=>{throw new Error('unexpected installation')},
  };
  const invoke = (name,overrides={}) => runInNewContext('('+actionFor(name)+')()', {...env,...overrides}, {timeout:1000});
  await invoke('renewNow');
  assert.deepEqual(calls.splice(0),[['growth','monthly']]);
  await invoke('renewNow',{stripeCheckoutEnabled:false});
  for(const status of ['stripe','pending','unverified']) await invoke('renewNow',{management:{status}});
  const rejectProvider = async()=>{throw new Error('unauthorized provider call')};
  await invoke('cancelSub',{cancelStripeSubscription:rejectProvider});
  await invoke('cancelSub',{wsId:null,legacyCancellationEnabled:true,cancelStripeSubscription:rejectProvider});
  await invoke('cancelSub',{legacyCancellationEnabled:true});
  await invoke('cancelSub',{legacyCancellationEnabled:true,cancelStripeSubscription:async()=>({ok:true})});
  let checked = false;
  const confirmed = {...sub,cancelAtPeriodEnd:true};
  await invoke('cancelSub',{legacyCancellationEnabled:true,cancelStripeSubscription:async()=>({ok:true,subscription:confirmed}),
    onServerSubscription:(ws,value)=>{assert.equal(ws,'A');assert.equal(value,confirmed);checked=true;return false;}});
  assert.equal(checked,true);
  const other = {workspace:'B',result:{status:'none'}};
  let readback = other;
  await invoke('cancelStripeAtPeriodEnd',{
    stripeCheckoutEndpoint:'stripe-create-checkout',management:{status:'stripe',canCancel:true},managementBusy:false,
    setManagementBusy:()=>{},setManagementError:value=>assert.equal(value,null),
    supabase:{functions:{invoke:async (_,request)=>{
      assert.equal(request.body.workspaceId,'A');
      return {data:{status:'stripe',cancelAtPeriodEnd:true}};
    }}},parseStripeManagement:value=>value,setManagementRead:update=>{readback=update(other);},
  });
  assert.equal(readback,other);
  assert.deepEqual(calls,[]);
  assert.equal(sub.invoices.length,0);
  await invoke('renewNow',{isSupabaseEnabled:false});
  assert.equal(calls.shift().subscription.invoices[0].status,'paid');
  await invoke('cancelSub',{isSupabaseEnabled:false});
  assert.equal(calls.shift().subscription.cancelAtPeriodEnd,true);
  assert.match(bill,/function confirmPaid\(\) \{\s*if \(isSupabaseEnabled\) return/);
  const action=bill.slice(bill.indexOf('async function cancelStripeAtPeriodEnd'),bill.indexOf('  const [cycle, setCycle]'));
  assert.equal(action.includes('onUpdate('),false);assert.equal(action.includes("action: 'cancel_at_period_end'"),true);
  assert.match(bill,/\{!billingSelectionBlocked && isSupabaseEnabled && stripeCheckoutEnabled && needPayment/);
  const stripeOnly=bill.slice(bill.indexOf('/* Stripe-enabled Checkout'),bill.indexOf('/* Legacy Payment Panel'));
  assert.match(stripeOnly,/payWithStripe\(\)/);
  assert.doesNotMatch(stripeOnly,/payWithStripeLink|uploadSlip|confirmPaid|promptPayQrUrl|bankName/);
  assert.match(bill,/\{!billingSelectionBlocked && \(!isSupabaseEnabled \|\| !stripeCheckoutEnabled\) && needPayment/);
  assert.match(bill,/if \(!base \|\| billingSelectionBlocked \|\| \(isSupabaseEnabled && stripeCheckoutEnabled\)\) return/);
});
