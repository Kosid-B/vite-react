do $qa$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  wa uuid := gen_random_uuid(); wb uuid := gen_random_uuid();
  i public.ceo_stripe_checkout_intents; retry public.ceo_stripe_checkout_intents;
  claim_end timestamptz := now() + interval '1 month';
  res text;
begin
  if has_table_privilege('authenticated', 'public.ceo_stripe_checkout_intents', 'SELECT')
    or has_table_privilege('anon', 'public.ceo_stripe_paid_invoices', 'INSERT')
    or has_function_privilege('authenticated', 'public.ceo_stripe_apply_invoice(uuid,text,text,text,text,bigint,timestamptz)', 'EXECUTE') then
    raise exception 'QA: privilege leak';
  end if;
  begin
    perform set_config('request.jwt.claims','{"role":"service_role"}',true);
    insert into auth.users(id,email) values (a,a::text||'@example.invalid'),(b,b::text||'@example.invalid');
    insert into public.workspaces(id,name,owner_id) values (wa,'stripe sandbox A',a),(wb,'stripe sandbox B',b);
    begin
      perform public.ceo_stripe_reserve_checkout(wb,a,'acct_qa',false,'starter','monthly','price_qa',84530);
      raise exception 'QA: cross tenant allowed';
    exception when raise_exception then
      if sqlerrm <> 'workspace_owner_required' then raise; end if;
    end;
    i := public.ceo_stripe_reserve_checkout(wa,a,'acct_qa',false,'starter','monthly','price_qa',84530);
    retry := public.ceo_stripe_reserve_checkout(wa,a,'acct_qa',false,'starter','monthly','price_qa',84530);
    if i.id <> retry.id then raise exception 'QA: reservation duplicating'; end if;
    update public.ceo_stripe_checkout_intents set session_id='cs_qa_'||i.id where id=i.id;
    begin
      perform public.ceo_stripe_apply_invoice(i.id,'cs_wrong','sub_qa','cus_qa','in_bad',84530,claim_end);
      raise exception 'QA: wrong session accepted';
    exception when raise_exception then
      if sqlerrm <> 'invoice_mapping_mismatch' then raise; end if;
    end;
    begin
      perform public.ceo_stripe_apply_invoice(i.id,'cs_qa_'||i.id,'sub_qa','cus_qa','in_wrong_amount',79000,claim_end);
      raise exception 'QA: wrong amount accepted';
    exception when raise_exception then
      if sqlerrm <> 'invoice_mapping_mismatch' then raise; end if;
    end;
    res := public.ceo_stripe_apply_invoice(i.id,'cs_qa_'||i.id,'sub_qa','cus_qa','in_qa_'||i.id,84530,claim_end);
    if res <> 'applied' then raise exception 'QA: apply failed'; end if;
    res := public.ceo_stripe_apply_invoice(i.id,'cs_qa_'||i.id,'sub_qa','cus_qa','in_qa_'||i.id,84530,claim_end);
    if res <> 'duplicate' then raise exception 'QA: duplicate not rejected'; end if;
    if (select count(*) from public.ceo_stripe_paid_invoices where intent_id=i.id) <> 1 then raise exception 'QA: invoice count'; end if;
    if (select plan from public.workspace_plan where workspace_id=wa) is distinct from 'starter' then raise exception 'QA: entitlement missing'; end if;
    if exists(select 1 from public.workspace_plan where workspace_id=wb and plan <> 'free') then raise exception 'QA: tenant B modified'; end if;
    begin
      perform public.ceo_stripe_cancel_subscription(i.id,'sub_wrong','cus_qa');
      raise exception 'QA: wrong subscription accepted';
    exception when raise_exception then
      if sqlerrm <> 'subscription_mapping_mismatch' then raise; end if;
    end;
    res := public.ceo_stripe_cancel_subscription(i.id,'sub_qa','cus_qa');
    if res <> 'canceled' or (select plan from public.workspace_plan where workspace_id=wa) is distinct from 'free' then
      raise exception 'QA: cancellation failed';
    end if;
    raise sqlstate 'P0002' using message='qa_rollback';
  exception when no_data_found then
    if sqlerrm <> 'qa_rollback' then raise; end if;
  end;
end $qa$;
select 'PASS: private billing registry, owner isolation, persistent retry, invalid session/amount, duplicate invoice, entitlement, scoped cancellation; fixture rolled back' as result;