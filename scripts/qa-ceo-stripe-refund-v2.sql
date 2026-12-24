-- Run only on dedicated QA after exact migrations and rollback/recovery checks.
-- Synthetic workspaces and accounts; every fixture is rolled back in the exception block.
do $qa$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  wa uuid := gen_random_uuid(); wb uuid := gen_random_uuid(); wc uuid := gen_random_uuid(); i public.ceo_stripe_checkout_intents;
  ib public.ceo_stripe_checkout_intents; ic public.ceo_stripe_checkout_intents;
  csc text:='cs_qa_'||gen_random_uuid(); subc text:='sub_qa_'||gen_random_uuid(); cc text:='cus_qa_'||gen_random_uuid();
  ci1 text:='in_qa_'||gen_random_uuid(); ci2 text:='in_qa_'||gen_random_uuid();
  cch1 text:='ch_qa_'||gen_random_uuid(); cch2 text:='ch_qa_'||gen_random_uuid();
  e1 timestamptz := now()+interval '1 month'; e2 timestamptz := now()+interval '2 months';
  inv1 text := 'in_qa_'||gen_random_uuid(); inv2 text := 'in_qa_'||gen_random_uuid();
  ch1 text := 'ch_qa_'||gen_random_uuid(); ch2 text := 'ch_qa_'||gen_random_uuid();
  re1 text := 're_qa_'||gen_random_uuid(); re2 text := 're_qa_'||gen_random_uuid();
  re3 text := 're_qa_'||gen_random_uuid(); csa text := 'cs_qa_'||gen_random_uuid();
  csb text := 'cs_qa_'||gen_random_uuid(); suba text := 'sub_qa_'||gen_random_uuid();
  subb text := 'sub_qa_'||gen_random_uuid(); ca text := 'cus_qa_'||gen_random_uuid();
  cb text := 'cus_qa_'||gen_random_uuid(); r text; receipt jsonb;
begin
  if has_function_privilege('authenticated','public.ceo_stripe_reconcile_invoice_v2(uuid,text,boolean,text,text,text,text,text,bigint,timestamptz,jsonb,boolean,text)','EXECUTE') or
     has_function_privilege('anon','public.ceo_stripe_purchase_receipt_v2(uuid)','EXECUTE') or
     has_function_privilege('authenticated','public.ceo_stripe_cancel_subscription_v2(uuid,text,boolean,text,text,text)','EXECUTE') then
    raise exception 'QA: privilege leak';
  end if;
  begin
    perform set_config('request.jwt.claims','{"role":"service_role"}',true);
    insert into auth.users(id,email) values(a,a::text||'@example.invalid'),(b,b::text||'@example.invalid'),(c,c::text||'@example.invalid');
    insert into public.workspaces(id,name,owner_id) values(wa,'CEO refund QA A',a),(wb,'CEO refund QA B',b),(wc,'CEO refund QA C',c);
    i := public.ceo_stripe_reserve_checkout(wa,a,'acct_qa',false,'starter','monthly','price_qa',79000);
    ib := public.ceo_stripe_reserve_checkout(wb,b,'acct_qa',false,'growth','monthly','price_qa_b',149000);
    update public.ceo_stripe_checkout_intents set session_id=csa where id=i.id;
    update public.ceo_stripe_checkout_intents set session_id=csb where id=ib.id;
    -- Refund precedes invoice.paid. Store both gross and reversal, never grant.
    r := public.ceo_stripe_reconcile_invoice_v2(i.id,'acct_qa',false,csa,suba,ca,inv1,ch1,79000,e1,
      jsonb_build_array(jsonb_build_object('id',re1,'amount',79000)),false,inv1);
    if r <> 'refunded' or (select plan from public.workspace_plan where workspace_id=wa) is distinct from 'free' or
      (select data->'subscription'->>'status' from public.workspace_state where workspace_id=wa) is distinct from 'refunded'
      then raise exception 'QA: early full refund granted access'; end if;
    -- Stale paid event + refund retry cannot resurrect.
    r := public.ceo_stripe_reconcile_invoice_v2(i.id,'acct_qa',false,csa,suba,ca,inv1,ch1,79000,e1,'[]',false,inv1);
    if r <> 'refunded' or (select plan from public.workspace_plan where workspace_id=wa) <> 'free'
      then raise exception 'QA: stale invoice resurrected'; end if;
    perform public.ceo_stripe_reconcile_invoice_v2(i.id,'acct_qa',false,csa,suba,ca,inv1,ch1,79000,e1,
      jsonb_build_array(jsonb_build_object('id',re1,'amount',79000)),false,inv1);
    if (select count(*) from public.ceo_stripe_refunds where invoice_id=inv1) <> 1 then raise exception 'QA: duplicate refund'; end if;
    receipt:=public.ceo_stripe_purchase_receipt_v2(i.id);
    if (receipt->>'refund_minor')::bigint<>79000 then raise exception 'QA: refund receipt missing'; end if;
    -- Legitimate newer paid renewal can restore same subscription.
    r:=public.ceo_stripe_reconcile_invoice_v2(i.id,'acct_qa',false,csa,suba,ca,inv2,ch2,79000,e2,'[]',false,inv1);
    if r<>'applied' or (select plan from public.workspace_plan where workspace_id=wa)<>'starter'
      then raise exception 'QA: renewal did not restore'; end if;
    perform public.ceo_stripe_reconcile_invoice_v2(i.id,'acct_qa',false,csa,suba,ca,inv1,ch1,79000,e1,'[]',false,inv1);
    if (select plan from public.workspace_plan where workspace_id=wa)<>'starter' then raise exception 'QA: old refund revoked newer period'; end if;
    -- Partial then cumulative full refund, same billing period.
    r:=public.ceo_stripe_reconcile_invoice_v2(i.id,'acct_qa',false,csa,suba,ca,inv2,ch2,79000,e2,
      jsonb_build_array(jsonb_build_object('id',re2,'amount',10000)),false,inv1);
    if r<>'recorded' or (select plan from public.workspace_plan where workspace_id=wa)<>'starter' then raise exception 'QA: partial revoked'; end if;
    begin
      perform public.ceo_stripe_reconcile_invoice_v2(i.id,'acct_qa',false,csa,suba,ca,inv2,ch2,79000,e2,
        jsonb_build_array(jsonb_build_object('id',re3,'amount',70000)),false,inv1);
      raise exception 'QA: over-refund accepted';
    exception when raise_exception then if sqlerrm<>'refund_exceeds_paid' then raise; end if; end;
    if exists(select 1 from public.ceo_stripe_refunds where refund_id=re3) then raise exception 'QA: failed RPC not atomic'; end if;
    r:=public.ceo_stripe_reconcile_invoice_v2(i.id,'acct_qa',false,csa,suba,ca,inv2,ch2,79000,e2,
      jsonb_build_array(jsonb_build_object('id',re3,'amount',69000)),false,inv1);
    if r<>'refunded' or (select plan from public.workspace_plan where workspace_id=wa)<>'free' then raise exception 'QA: full refund not revoked'; end if;
    -- Wrong merchant/mode and cross-intent invoice must fail without writing.
    begin
      perform public.ceo_stripe_reconcile_invoice_v2(i.id,'acct_wrong',true,csa,suba,ca,inv2,ch2,79000,e2,'[]',false,inv1);
      raise exception 'QA: wrong merchant accepted';
    exception when raise_exception then if sqlerrm<>'invoice_mapping_mismatch' then raise; end if; end;
    begin
      perform public.ceo_stripe_reconcile_invoice_v2(ib.id,'acct_qa',false,csb,subb,cb,inv2,ch2,149000,e2,'[]',false,'in_initial_b');
      raise exception 'QA: cross intent accepted';
    exception when raise_exception then if sqlerrm<>'invoice_mapping_mismatch' then raise; end if; end;
    -- Cancellation before the initial payment event must prevent regrant.
    r:=public.ceo_stripe_cancel_subscription_v2(ib.id,'acct_qa',false,csb,subb,cb);
    if r<>'canceled' then raise exception 'QA: pre-invoice cancellation failed'; end if;
    r:=public.ceo_stripe_reconcile_invoice_v2(ib.id,'acct_qa',false,csb,subb,cb,'in_late_'||ib.id,'ch_late_'||ib.id,149000,e1,'[]',false,'in_late_'||ib.id);
    if exists(select 1 from public.workspace_plan where workspace_id=wb and plan<>'free') then raise exception 'QA: canceled tenant gained paid plan'; end if;
    if exists(select 1 from public.ceo_stripe_checkout_intents where id=ib.id and state<>'canceled') then raise exception 'QA: canceled intent restored'; end if;
    -- Renewal arrives before first invoice: do not emit initial purchase receipt.
    ic:=public.ceo_stripe_reserve_checkout(wc,c,'acct_qa',false,'starter','monthly','price_qa_c',79000);
    update public.ceo_stripe_checkout_intents set session_id=csc where id=ic.id;
    perform public.ceo_stripe_reconcile_invoice_v2(ic.id,'acct_qa',false,csc,subc,cc,ci2,cch2,79000,e2,'[]',false,ci1);
    if public.ceo_stripe_purchase_receipt_v2(ic.id) is not null then raise exception 'QA: renewal counted as first invoice'; end if;
    perform public.ceo_stripe_reconcile_invoice_v2(ic.id,'acct_qa',false,csc,subc,cc,ci1,cch1,79000,e1,
      jsonb_build_array(jsonb_build_object('id','re_initial_'||ic.id,'amount',79000)),false,ci1);
    receipt:=public.ceo_stripe_purchase_receipt_v2(ic.id);
    if (receipt->>'refund_minor')::bigint is distinct from 79000 or
      (select plan from public.workspace_plan where workspace_id=wc) is distinct from 'starter' then
      raise exception 'QA: out-of-order initial receipt or prior-period revocation';
    end if;
    -- Simulate same-plan replacement by an independently server-verified payment channel.
    update public.workspace_plan set updated_at=clock_timestamp()+interval '1 second' where workspace_id=wc;
    perform public.ceo_stripe_reconcile_invoice_v2(ic.id,'acct_qa',false,csc,subc,cc,ci2,cch2,79000,e2,
      jsonb_build_array(jsonb_build_object('id','re_replaced_'||ic.id,'amount',79000)),false,ci1);
    if (select plan from public.workspace_plan where workspace_id=wc) is distinct from 'starter' then
      raise exception 'QA: unrelated same-plan grant revoked';
    end if;
    raise sqlstate 'P0002' using message='qa_rollback';
  exception when no_data_found then if sqlerrm<>'qa_rollback' then raise; end if; end;
end $qa$;
select 'PASS: Refund v2 atomicity, reverse event order, dedup, partial/full, old period, renewal, tenant/mode, scoped cancellation and receipt; fixture rolled back' as result;
