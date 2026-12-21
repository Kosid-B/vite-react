// Offline execution of the actual billing-cron handler. Synthetic adapter only;
// no database calls, authenticated user lookups, emails, or provider requests.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { test } from "node:test";

const source = readFileSync(process.env.CEO_CRON_SOURCE ??
  new URL("../supabase/functions/billing-cron/index.ts", import.meta.url), "utf8");
const code = stripTypeScriptTypes(source.replace(/^import .*;\r?$/gm, ""));
const now = Date.parse("2030-04-10T00:00:00Z");
const days = n => new Date(now + n * 86400000).toISOString();
const oldRevision = days(-30);
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}
const wsA = "11111111-1111-4111-8111-111111111111";
const wsB = "22222222-2222-4222-8222-222222222222";
function row(workspace_id = wsA, sub = {}, updated_at = oldRevision) {
  return { workspace_id, updated_at, data: { subscription: { plan: "growth", status: "active", autoRenew: true,
    currentPeriodEnd: days(-10), invoices: [], ...sub }, unrelated: { keep: "unchanged" } } };
}
function stripeRow(sub = {}, id = wsA) { return row(id, { stripeSubscriptionId: "sub_fixture", ...sub }); }
function mapping(workspace_id, state, subscription_id = null, paid_through = null) {
  return { id: "intent_fixture", workspace_id, state, subscription_id, paid_through };
}
const oldPending = { id:"inv_local_old", date:days(-5), status:"pending", amount:1490 };
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);

function fixture(rows, intents = [], options = {}) {
  const db = new Map(rows.map(r => [r.workspace_id, structuredClone(r)]));
  const f = { db, intents: structuredClone(intents), writes: [], lookup: [], mail: [], users: [], calls: [], handler: null, options };
  const admin = {
    auth: { admin: { getUserById: async id => { f.users.push(id); return { data: { user: { email: "fixture@example.invalid" } } }; } } },
    from(table) {
      if (table === "ceo_stripe_checkout_intents") {
        let id, filter;
        const query = {
          select(columns) { assert.equal(columns,"id"); return query; },
          eq(key,value) { assert.equal(key,"workspace_id"); id=value; return query; },
          or(value) { filter=value; return query; },
          async limit(n) {
            assert.equal(n,1);
            assert.equal(filter,"state.in.(pending,active),subscription_id.not.is.null,paid_through.not.is.null");
            f.lookup.push(id);
            if (options.beforeLookup) options.beforeLookup(f,id);
            if (options.lookupThrow) throw Error("fixture_transport");
            if (options.lookupError) return {data:null,error:{message:"fixture_error"}};
            if (options.badLookupData) return {data:null,error:null};
            return {data:f.intents.filter(i=>i.workspace_id===id &&
              (["pending","active"].includes(i.state) || i.subscription_id!==null || i.paid_through!==null))
              .slice(0,n).map(i=>({id:i.id})),error:null};
          },
        };
        return query;
      }
      assert.equal(table,"workspace_state");
      return {
        async select() { return {data:[...db.values()].map(v=>structuredClone(v)),error:null}; },
        update(payload) {
          const predicates = {};
          const q = {
            eq(key,value) { predicates[key]=value; return q; },
            is(key,value) { assert.equal(key,"updated_at"); assert.equal(value,null); predicates[key]=value; return q; },
            select(columns) { assert.equal(columns,"workspace_id"); return q; },
            async maybeSingle() {
              assert.ok(own(predicates,"workspace_id") && own(predicates,"updated_at"));
              const id=predicates.workspace_id;
              const trace={id,predicates:{...predicates}}; f.calls.push(trace);
              if (options.beforeCAS) options.beforeCAS(f,id);
              if (options.writeThrow) throw Error("fixture_transport");
              if (options.writeError) return {data:null,error:{message:"fixture_write_error"}};
              const current=db.get(id);
              if (!current || current.updated_at!==predicates.updated_at) return {data:null,error:null};
              const next={...current,...structuredClone(payload)}; db.set(id,next); f.writes.push(next);
              return {data:{workspace_id:id},error:null};
            },
          };
          return q;
        },
        // Baseline R04 path accepted here for differential run; it bypasses CAS.
        async upsert(payload) { db.set(payload.workspace_id,structuredClone(payload)); f.writes.push(payload); return {error:null}; },
      };
    },
  };
  runInNewContext(code,{ createClient:()=>admin, Date:FixedDate, Request, Response, URL, Promise,
    Deno:{env:{get:name=>name==="CRON_SECRET"?(own(options,"cronSecret")?options.cronSecret:"fixture-secret"):"fixture"},serve:fn=>{f.handler=fn;}},
    fetch:async (url,req)=>{assert.equal(url,"https://api.resend.com/emails");f.mail.push(JSON.parse(req.body));return new Response("fixture");},
  });
  f.run=async (secret="fixture-secret",querySecret=null)=>{
    const url=new URL("https://fixture.invalid/cron");
    if(querySecret!==null)url.searchParams.set("secret",querySecret);
    const res=await f.handler(new Request(url,{headers:secret===null?{}:{"x-cron-secret":secret}}));
    return {status:res.status,body:res.status===200?await res.json():await res.text()};
  };
  return f;
}
async function untouched(initial, intents=[], options={}) {
  const f=fixture([initial],intents,options), res=await f.run();
  assert.equal(res.status,200); assert.equal(f.writes.length,0); assert.equal(f.mail.length,0); assert.equal(f.users.length,0);
  assert.deepEqual(f.db.get(initial.workspace_id),initial);
  for (const k of ["renewed","past_due","downgraded","failed","reminded_soon"]) assert.equal(res.body[k],0);
  return { f, body:res.body };
}

for (const [label, sub] of [
  ["expired paid autoRenew",{status:"active",autoRenew:true}],
  ["failed renewal autoRenew remains true",{status:"active",autoRenew:true,invoices:[oldPending]}],
  ["failed renewal dunning",{status:"past_due",autoRenew:false,invoices:[oldPending]}],
  ["inside prior paid coverage with no local reminder",{currentPeriodEnd:days(1),autoRenew:false}],
  ["historical partial refund after later paid renewal",{invoices:[{id:"in_historic",status:"partially_refunded",date:days(-50)},{id:"in_latest",status:"paid",date:days(-20)}]}],
  ["full refund with stale paid plan",{status:"refunded",invoices:[{id:"in_full",status:"refunded",date:days(-40)}]}],
  ["correct refunded Free",{status:"refunded",plan:"free"}],
  ["correct cancelled Free",{status:"cancelled",plan:"free",autoRenew:false}],
  ["cancelled stale paid plan",{status:"cancelled",autoRenew:false}],
  ["legacy canceled spelling",{status:"canceled",autoRenew:true}],
]) test("Stripe cache: "+label+" stays unchanged, no messages",async()=>{
  const {body}=await untouched(stripeRow(sub)); assert.equal(body.stripe_skipped,1); assert.equal(body.ok,true);
});
for (const value of [null,"","not_a_subscription",42,false,{unexpected:true}]) {
  test(`malformed Stripe marker (${JSON.stringify(value)}) cannot opt into local billing`,async()=>{
    const {body}=await untouched(stripeRow({stripeSubscriptionId:value}));assert.equal(body.stripe_skipped,1);
  });
}
for (const inv of [{id:"in_historical"},{id:"legacy",xenditId:"in_historical"}]) {
  test(`history proves Stripe even without marker (${JSON.stringify(inv)})`,async()=>{
    const {body}=await untouched(row(wsA,{invoices:[inv]}));assert.equal(body.stripe_skipped,1);
  });
}
for (const i of [mapping(wsA,"pending"),mapping(wsA,"active","sub_fixture",days(10)),mapping(wsA,"active"),
  mapping(wsA,"canceled","sub_fixture",days(-10)),mapping(wsA,"canceled","malformed"),mapping(wsA,"canceled",null,days(-10))]) {
  test(`server Stripe mapping fences missing marker: ${i.state}/${i.subscription_id}/${i.paid_through}`,async()=>{
    const {body,f}=await untouched(row(),[i]);assert.equal(body.stripe_skipped,1);assert.deepEqual(f.lookup,[wsA]);
  });
}
for (const options of [{lookupThrow:true},{lookupError:true},{badLookupData:true}]) {
  test(`unsafe mapping read fails closed (${JSON.stringify(options)})`,async()=>{
    const {body}=await untouched(row(),[],options);assert.equal(body.provenance_blocked,1);assert.equal(body.ok,false);
  });
}
test("unmapped Checkout expiration/cancel history retains non-Stripe renewal behavior",async()=>{
  const f=fixture([row()],[mapping(wsA,"expired"),mapping(wsA,"canceled"),mapping(wsB,"active","sub_other")]);
  const {body}=await f.run();assert.equal(body.renewed,1);assert.equal(body.ok,true);assert.equal(f.writes.length,1);
  const sub=f.db.get(wsA).data.subscription;assert.equal(sub.status,"active");assert.notEqual(sub.currentPeriodEnd,days(-10));
  assert.equal(sub.invoices[0].status,"pending");assert.equal(f.mail.length,2);assert.deepEqual(f.lookup,[wsA,wsA]);
  assert.deepEqual(f.calls[0].predicates,{workspace_id:wsA,updated_at:oldRevision});
});
test("legacy unaffected, mixed A Stripe/B local workspaces are isolated",async()=>{
  const a=stripeRow({invoices:[oldPending]}), b=row(wsB,{autoRenew:false,currentPeriodEnd:days(2)});
  const f=fixture([a,b]);const {body}=await f.run();assert.equal(body.stripe_skipped,1);assert.equal(body.reminded_soon,1);
  assert.equal(f.mail.length,1);assert.deepEqual(f.users,[wsB]);assert.deepEqual(f.db.get(wsA),a);
  assert.equal(f.db.get(wsB).data.subscription.reminderSentFor,days(2));
  assert.equal(f.db.get(wsB).data.unrelated.keep,"unchanged");
});
for (const [label,sub,metric,expected,mailCount] of [
  ["dunning",{currentPeriodEnd:days(20),invoices:[oldPending]},"failed","active",2],
  ["past due",{autoRenew:false,currentPeriodEnd:days(-1)},"past_due","past_due",2],
  ["downgrade",{autoRenew:false,currentPeriodEnd:days(-10)},"downgraded","cancelled",2],
  ["advance reminder",{autoRenew:false,currentPeriodEnd:days(2)},"reminded_soon","active",1],
]) test(`legacy ${label} still works`,async()=>{
  const f=fixture([row(wsA,sub)]),{body}=await f.run();assert.equal(body[metric],1);assert.equal(f.writes.length,1);
  const saved=f.db.get(wsA).data.subscription;assert.equal(saved.status,expected);assert.equal(f.mail.length,mailCount);
  if(metric==="failed")assert.equal(saved.invoices[0].status,"failed");
  if(metric==="downgraded")assert.equal(saved.plan,"free");
  if(metric==="reminded_soon")assert.equal(saved.reminderSentFor,days(2));
});
test("legacy row with explicit null revision uses null CAS",async()=>{
  const f=fixture([row(wsA,{},null)]),{body}=await f.run();assert.equal(body.renewed,1);assert.equal(f.calls[0].predicates.updated_at,null);
});
test("missing revision blocks writes and email",async()=>{
  const a=row();delete a.updated_at;
  const {body}=await untouched(a);assert.equal(body.write_blocked,1);assert.equal(body.ok,false);
});
test("Stripe mapping appears between initial check and write, zero writes/mail",async()=>{
  const {body}=await untouched(row(),[],{beforeLookup(f,id){if(f.lookup.length===2)f.intents.push(mapping(id,"pending"));}});
  assert.equal(body.stripe_skipped,1);
});
test("Stripe webhook advances workspace between scan and write; stale CAS cannot overwrite or send email",async()=>{
  const expected=stripeRow({currentPeriodEnd:days(31),invoices:[{id:"in_paid",status:"paid"}]});expected.updated_at=days(0);
  const f=fixture([row()],[],{beforeCAS(f,id){f.db.set(id,structuredClone(expected));f.intents.push(mapping(id,"active","sub_fixture",days(31)));}});
  const {body}=await f.run();assert.equal(body.write_blocked,1);assert.equal(body.renewed,0);assert.equal(body.ok,false);
  assert.equal(f.writes.length,0);assert.equal(f.mail.length,0);assert.equal(f.users.length,0);assert.deepEqual(f.db.get(wsA),expected);
});
test("CAS null race cannot overwrite newly established Stripe revision",async()=>{
  const expected=stripeRow({currentPeriodEnd:days(31)});expected.updated_at=days(0);
  const f=fixture([row(wsA,{},null)],[],{beforeCAS(f,id){f.db.set(id,structuredClone(expected));}});
  const {body}=await f.run();assert.equal(body.write_blocked,1);assert.equal(f.mail.length,0);assert.deepEqual(f.db.get(wsA),expected);
});
for (const options of [{writeError:true},{writeThrow:true}]) test(`DB write failure suppresses staged mails/counters ${JSON.stringify(options)}`,async()=>{
  const {body}=await untouched(row(),[],options);assert.equal(body.ok,false);assert.equal(body.write_blocked,1);
});
test("invalid cron secret performs no lookup or mail",async()=>{
  const f=fixture([row()]);assert.equal((await f.run("wrong")).status,403);assert.equal(f.writes.length,0);assert.equal(f.lookup.length,0);assert.equal(f.mail.length,0);
});
for (const cronSecret of [undefined,"","   "]) test(`missing/blank configured cron secret (${JSON.stringify(cronSecret)}) is forbidden`,async()=>{
  const f=fixture([row()],[],{cronSecret});assert.equal((await f.run(null)).status,403);
  assert.equal(f.lookup.length,0);assert.equal(f.writes.length,0);assert.equal(f.mail.length,0);
});
test("existing authorized query-secret caller is accepted, wrong query secret denied",async()=>{
  const f=fixture([row()]);assert.equal((await f.run(null,"wrong")).status,403);assert.equal(f.lookup.length,0);
  const res=await f.run(null,"fixture-secret");assert.equal(res.status,200);assert.equal(res.body.renewed,1);
});
