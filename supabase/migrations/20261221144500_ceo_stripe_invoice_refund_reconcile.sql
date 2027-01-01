-- BTC-STRIPE-001: one atomic invoice/refund reconciliation boundary.
-- Existing functions remain for rollback; deploy new webhook only with this migration.
-- No Stripe API calls or refunds are initiated by the database.
alter table public.ceo_stripe_paid_invoices add column if not exists charge_id text;
alter table public.ceo_stripe_checkout_intents add column if not exists initial_invoice_id text;
alter table public.ceo_stripe_checkout_intents add column if not exists entitlement_updated_at timestamptz;
create unique index if not exists ceo_stripe_checkout_initial_invoice_unique
  on public.ceo_stripe_checkout_intents(initial_invoice_id) where initial_invoice_id is not null;
create unique index if not exists ceo_stripe_invoice_charge_unique
  on public.ceo_stripe_paid_invoices(charge_id) where charge_id is not null;

create function public.ceo_stripe_reconcile_invoice_v2(
  p_intent uuid, p_account text, p_live boolean, p_session text, p_subscription text,
  p_customer text, p_invoice text, p_charge text, p_amount bigint,
  p_period_end timestamptz, p_refunds jsonb, p_subscription_canceled boolean, p_initial_invoice text
) returns text language plpgsql set search_path = '' as $$
declare
  v_intent public.ceo_stripe_checkout_intents;
  v_invoice public.ceo_stripe_paid_invoices;
  v_existing public.ceo_stripe_refunds;
  v_workspace uuid; v_item jsonb; v_id text; v_amount bigint;
  v_total bigint; v_new boolean := false; v_changed boolean := false;
  v_current boolean; v_full boolean; v_cancel boolean;
  v_data jsonb; v_sub jsonb; v_invoices jsonb; v_invoice_json jsonb;
  v_plan text; v_plan_updated timestamptz; v_expected_updated timestamptz; v_scoped boolean; v_owner uuid;
  v_plan_out text; v_status_out text; v_period_out timestamptz; v_carry_status boolean := false;
begin
  if p_account is null or p_live is null or p_session is null or p_session !~ '^cs_' or
     p_subscription is null or p_subscription !~ '^sub_' or p_customer is null or p_customer !~ '^cus_' or
     p_initial_invoice is null or p_initial_invoice !~ '^in_' or
     p_invoice is null or p_invoice !~ '^in_' or p_charge is null or p_charge !~ '^ch_' or
     p_amount is null or p_amount <= 0 or p_period_end is null or p_subscription_canceled is null or
     p_refunds is null or jsonb_typeof(p_refunds) <> 'array' or jsonb_array_length(p_refunds) > 1000 then
    raise exception 'invalid_reconciliation';
  end if;
  -- Match existing reservation's workspace advisory lock ordering.
  select workspace_id into strict v_workspace from public.ceo_stripe_checkout_intents where id=p_intent;
  perform pg_advisory_xact_lock(hashtextextended(v_workspace::text,0));
  select * into strict v_intent from public.ceo_stripe_checkout_intents where id=p_intent for update;
  if v_intent.workspace_id is distinct from v_workspace or
     v_intent.account_id is distinct from p_account or v_intent.livemode is distinct from p_live or
     v_intent.session_id is distinct from p_session or
     (v_intent.subscription_id is not null and v_intent.subscription_id is distinct from p_subscription) or
     (v_intent.customer_id is not null and v_intent.customer_id is distinct from p_customer) or
     (v_intent.initial_invoice_id is not null and v_intent.initial_invoice_id is distinct from p_initial_invoice) or
     v_intent.amount_minor is distinct from p_amount or v_intent.state not in ('pending','active','canceled') then
    raise exception 'invoice_mapping_mismatch';
  end if;

  select * into v_invoice from public.ceo_stripe_paid_invoices where invoice_id=p_invoice for update;
  if found then
    if v_invoice.intent_id is distinct from p_intent or v_invoice.amount_minor is distinct from p_amount or
       v_invoice.paid_through is distinct from p_period_end or
       (v_invoice.charge_id is not null and v_invoice.charge_id is distinct from p_charge) then
      raise exception 'invoice_mapping_mismatch';
    end if;
    -- Old verified invoices may have no charge_id; bind on first exact provider readback.
    if v_invoice.charge_id is null then
      update public.ceo_stripe_paid_invoices set charge_id=p_charge where invoice_id=p_invoice;
    end if;
  else
    if exists(select 1 from public.ceo_stripe_paid_invoices
      where intent_id=p_intent and paid_through=p_period_end and invoice_id<>p_invoice) then
      raise exception 'invoice_period_conflict';
    end if;
    insert into public.ceo_stripe_paid_invoices(invoice_id,intent_id,amount_minor,paid_through,charge_id)
      values(p_invoice,p_intent,p_amount,p_period_end,p_charge);
    v_new := true;
  end if;
  if exists(select 1 from public.ceo_stripe_refunds where invoice_id=p_invoice and charge_id<>p_charge) then
    raise exception 'refund_charge_mismatch';
  end if;
  for v_item in select value from jsonb_array_elements(p_refunds) loop
    v_id := v_item->>'id';
    if v_id is null or v_id !~ '^re_' or jsonb_typeof(v_item->'amount') is distinct from 'number' or
       (v_item->>'amount') !~ '^[0-9]+$' then raise exception 'invalid_refund'; end if;
    v_amount := (v_item->>'amount')::bigint;
    if v_amount <= 0 or v_amount > p_amount then raise exception 'invalid_refund'; end if;
    select * into v_existing from public.ceo_stripe_refunds where refund_id=v_id;
    if found then
      if v_existing.invoice_id is distinct from p_invoice or v_existing.charge_id is distinct from p_charge or
         v_existing.amount_minor is distinct from v_amount then raise exception 'refund_mapping_mismatch'; end if;
    else
      insert into public.ceo_stripe_refunds(refund_id,invoice_id,charge_id,amount_minor)
        values(v_id,p_invoice,p_charge,v_amount);
      v_changed := true;
    end if;
  end loop;
  -- Never subtract previously reconciled successful refunds on a stale provider snapshot.
  select coalesce(sum(amount_minor),0) into v_total from public.ceo_stripe_refunds where invoice_id=p_invoice;
  if v_total > p_amount then raise exception 'refund_exceeds_paid'; end if;
  v_full := v_total=p_amount;
  v_current := v_intent.paid_through is null or p_period_end>=v_intent.paid_through;
  v_cancel := v_intent.state='canceled' or p_subscription_canceled;

  -- Keep the provider subscription mapped after full refund: refund != cancellation.
  update public.ceo_stripe_checkout_intents set
    subscription_id=p_subscription,customer_id=p_customer,initial_invoice_id=p_initial_invoice,
    state=case when v_cancel then 'canceled' else 'active' end,
    paid_through=greatest(paid_through,p_period_end)
    where id=p_intent;

  -- Do not overwrite a different owner or a newer/unrelated subscription's entitlement.
  select owner_id into v_owner from public.workspaces where id=v_workspace for update;
  if v_owner is distinct from v_intent.owner_id then return 'recorded'; end if;
  insert into public.workspace_state(workspace_id,data) values(v_workspace,'{}'::jsonb)
    on conflict(workspace_id) do nothing;
  select data into v_data from public.workspace_state where workspace_id=v_workspace for update;
  -- Normalize member-controlled JSON by TYPE, not just for SQL NULL. workspace_state is writable by
  -- any member two ways -- rpc ws_save_state (0040) and the `wst_all` row policy (0005_admin.sql),
  -- which allows a direct UPDATE through PostgREST with no shape check at all. A member can store
  -- `[]` or a bare scalar, which survives coalesce; jsonb_set then raises (a path element on a
  -- scalar, or a non-integer index on an array) and the exception rolls the whole transaction back,
  -- so cancellation and full-refund revocation never apply while the webhook keeps returning 500.
  -- Storing a malformed document must not be a way to refuse revocation.
  if jsonb_typeof(v_data) is distinct from 'object' then v_data := '{}'::jsonb; end if;
  select plan,updated_at into v_plan,v_plan_updated from public.workspace_plan where workspace_id=v_workspace for update;
  v_sub := coalesce(v_data->'subscription','{}'::jsonb);
  if jsonb_typeof(v_sub) is distinct from 'object' then v_sub := '{}'::jsonb; end if;
  -- Entitlement ownership comes from the server-side intent, never from workspace_state JSON.
  -- A member can clear or replace subscription.stripeSubscriptionId through ws_save_state
  -- (0040_ws_save_compare_and_set.sql) without touching workspace_plan or its provenance. Reading
  -- ownership from that JSON let a cleared value make this guard return 'recorded', so a full-refund
  -- or cancellation webhook recorded the refund but left the paid entitlement in place -- a member
  -- could veto their own revocation. v_intent is the row as it stood before the update above, and
  -- the mapping guard at the top of this function already rejects a p_subscription that disagrees
  -- with a non-null v_intent.subscription_id, so this equality is trusted: it means a previous
  -- invoice already activated this intent for this subscription.
  v_scoped := v_intent.subscription_id = p_subscription;
  -- Only the first/current new payment may take over a free workspace; never a past canceled intent.
  -- "Held by someone else" is likewise read from the intents table, not from the mutable JSON.
  if not coalesce(v_scoped,false) and not (
     v_new and v_current and not v_cancel and coalesce(v_plan,'free')='free' and
     not exists(
       select 1 from public.ceo_stripe_checkout_intents
       where workspace_id=v_workspace and state='active'
         and id<>p_intent and subscription_id is distinct from p_subscription)
     ) then return 'recorded'; end if;
  if coalesce(v_plan,'free') not in ('free',v_intent.plan) then return 'recorded'; end if;
  -- A same-plan grant from another billing channel must not be overwritten/revoked.
  -- Old v1 apply_invoice used the invoice's transaction timestamp for workspace_plan.updated_at.
  v_expected_updated := v_intent.entitlement_updated_at;
  if v_expected_updated is null and v_intent.paid_through is not null then
    select recorded_at into v_expected_updated from public.ceo_stripe_paid_invoices
      where intent_id=p_intent and paid_through=v_intent.paid_through
      order by recorded_at desc,invoice_id limit 1;
  end if;
  if coalesce(v_scoped,false) and coalesce(v_plan,'free')<>'free' and
     (v_expected_updated is null or v_plan_updated is distinct from v_expected_updated) then
    return 'recorded';
  end if;

  v_invoice_json := jsonb_build_object('id',p_invoice,'xenditId',p_invoice,'date',now(),
    'plan',v_intent.plan,'amount',p_amount/100.0,'refundAmount',v_total/100.0,
    'status',case when v_full then 'refunded' when v_total>0 then 'partially_refunded' else 'paid' end);
  v_invoices := case when jsonb_typeof(v_sub->'invoices')='array' then v_sub->'invoices' else '[]'::jsonb end;
  if exists(select 1 from jsonb_array_elements(v_invoices) x where x->>'id'=p_invoice) then
    select coalesce(jsonb_agg(case when x->>'id'=p_invoice then x || (v_invoice_json - 'date') else x end order by ord),'[]'::jsonb)
      into v_invoices from jsonb_array_elements(v_invoices) with ordinality as e(x,ord);
  else
    v_invoices := jsonb_build_array(v_invoice_json) || v_invoices;
  end if;
  -- Decide the authoritative values first; the document is rebuilt below, not merged onto the
  -- member's JSON.
  if v_cancel or (v_current and v_full) then
    -- Refund removes paid rights immediately; cancellation is distinct and does not imply refund.
    v_plan_out := 'free';
    v_status_out := case when v_cancel then 'cancelled' else 'refunded' end;
    v_period_out := greatest(v_intent.paid_through,p_period_end);
    insert into public.workspace_plan(workspace_id,plan,updated_at) values(v_workspace,'free',now())
      on conflict(workspace_id) do update set plan=excluded.plan,updated_at=excluded.updated_at;
    update public.ceo_stripe_checkout_intents set entitlement_updated_at=now() where id=p_intent;
  elsif v_current and v_new and not v_cancel and p_period_end>now() then
    v_plan_out := v_intent.plan;
    v_status_out := 'active';
    v_period_out := p_period_end;
    insert into public.workspace_plan(workspace_id,plan,updated_at) values(v_workspace,v_intent.plan,now())
      on conflict(workspace_id) do update set plan=excluded.plan,updated_at=excluded.updated_at;
    update public.ceo_stripe_checkout_intents set entitlement_updated_at=now() where id=p_intent;
  else
    -- Invoice-only write: no entitlement changed, so the plan comes from the trusted mirror and the
    -- display fields this function does not own in this path are carried over, type-checked.
    v_plan_out := coalesce(v_plan,'free');
    v_carry_status := true;
  end if;

  -- Rebuild the subscription document from an explicit key list instead of merging onto the
  -- member's JSON. workspace_state is writable by any member two ways -- rpc ws_save_state (0040)
  -- and the `wst_all` row policy (0005_admin.sql), which allows a direct UPDATE through PostgREST
  -- with no shape check -- so merging let member content override billing fields, inject unknown
  -- keys, and (by deleting a key or storing a non-object) abort the transaction that was about to
  -- revoke access. Building from a fixed key list removes all three at once.
  --
  -- Exactly three keys are carried over, each type-checked, and only because this function does not
  -- own them: `invoices` (the history it appends to), `promptpayId` (merchant config the app sets)
  -- and `reminderSentFor` (billing-cron's duplicate-reminder guard -- dropping it would re-send
  -- mail). `plan` is always authoritative, so nothing a member writes can reach workspace_plan
  -- through trg_sync_workspace_plan -- which is how a member used to be granted server-side quota
  -- for a plan that was never paid for. `stripeSubscriptionId` is now written on every path, including
  -- the invoice-only one, which also keeps billing-cron's hasStripeEvidence() fence closed for this
  -- workspace. `autoRenew` is false by design: Stripe renews, the cron must never renew locally.
  v_sub := jsonb_build_object(
    'plan', v_plan_out,
    'status', case when v_carry_status then coalesce(v_sub->>'status','active') else v_status_out end,
    'billingCycle', v_intent.cycle,
    'trialEndDate', null,
    'currentPeriodEnd', case when v_carry_status then v_sub->'currentPeriodEnd'
                             else to_jsonb(v_period_out) end,
    'stripeSubscriptionId', p_subscription,
    'autoRenew', false,
    'invoices', v_invoices,
    'promptpayId', coalesce(v_sub->>'promptpayId',''),
    'reminderSentFor', coalesce(v_sub->'reminderSentFor','null'::jsonb)
  );

  update public.workspace_state set data=jsonb_set(coalesce(v_data,'{}'::jsonb),'{subscription}',v_sub),updated_at=now()
    where workspace_id=v_workspace;
  -- Keep entitlement provenance in step with every write we make here.
  -- trg_sync_workspace_plan (0035) bumps workspace_plan.updated_at on any service_role write to
  -- workspace_state.data, even when the plan itself is unchanged. On a redelivered invoice neither
  -- entitlement branch above runs, so entitlement_updated_at would keep its previous value while
  -- workspace_plan.updated_at moved -- after which the provenance guard above returns 'recorded'
  -- forever: later renewals and refunds silently stop applying and subscription management, which
  -- requires the two timestamps to match, becomes unavailable.
  -- now() is the transaction timestamp, so in the entitlement branches this is already a no-op;
  -- a foreign same-plan grant from another billing channel is still detected, because only writes
  -- made inside this locked transaction are adopted.
  update public.ceo_stripe_checkout_intents c set entitlement_updated_at=wp.updated_at
    from public.workspace_plan wp
    where c.id=p_intent and wp.workspace_id=v_workspace;

  if v_cancel then return 'canceled'; end if;
  if v_full then return 'refunded'; end if;
  if v_new and v_current and p_period_end>now() and v_total=0 then return 'applied'; end if;
  if v_new or v_changed then return 'recorded'; end if;
  return 'duplicate';
end $$;
revoke all on function public.ceo_stripe_reconcile_invoice_v2(uuid,text,boolean,text,text,text,text,text,bigint,timestamptz,jsonb,boolean,text)
  from public, anon, authenticated;
grant execute on function public.ceo_stripe_reconcile_invoice_v2(uuid,text,boolean,text,text,text,text,text,bigint,timestamptz,jsonb,boolean,text)
  to service_role;

-- Receipt reads use a single statement/snapshot and exact intent, verified by Edge Function owner RPC.
-- Initial invoice is explicitly bound from Checkout Session.invoice, not event arrival order.
create function public.ceo_stripe_purchase_receipt_v2(p_intent uuid)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('amount_minor',i.amount_minor,'refund_minor',
    (select coalesce(sum(r.amount_minor),0) from public.ceo_stripe_refunds r where r.invoice_id=i.invoice_id))
  from public.ceo_stripe_checkout_intents c
  join public.ceo_stripe_paid_invoices i on i.intent_id=c.id and i.invoice_id=c.initial_invoice_id
  where c.id=p_intent
$$;
revoke all on function public.ceo_stripe_purchase_receipt_v2(uuid) from public,anon,authenticated;
grant execute on function public.ceo_stripe_purchase_receipt_v2(uuid) to service_role;

-- Cancellation must also work before invoice.paid is delivered; no Stripe cancellation API call.
create function public.ceo_stripe_cancel_subscription_v2(p_intent uuid,p_account text,p_live boolean,
  p_session text,p_subscription text,p_customer text)
returns text language plpgsql set search_path='' as $$
declare v_intent public.ceo_stripe_checkout_intents; v_workspace uuid; v_state jsonb; v_owner uuid; v_plan text; v_plan_updated timestamptz; v_expected_updated timestamptz;
  v_sub jsonb;
begin
  if p_account is null or p_live is null or p_session is null or p_subscription is null or
     p_customer is null or p_session !~ '^cs_' or p_subscription !~ '^sub_' or p_customer !~ '^cus_' then
    raise exception 'invalid_cancellation';
  end if;
  select workspace_id into strict v_workspace from public.ceo_stripe_checkout_intents where id=p_intent;
  perform pg_advisory_xact_lock(hashtextextended(v_workspace::text,0));
  select * into strict v_intent from public.ceo_stripe_checkout_intents where id=p_intent for update;
  if v_intent.workspace_id is distinct from v_workspace or v_intent.account_id is distinct from p_account or
     v_intent.livemode is distinct from p_live or v_intent.session_id is distinct from p_session or
     (v_intent.subscription_id is not null and v_intent.subscription_id is distinct from p_subscription) or
     (v_intent.customer_id is not null and v_intent.customer_id is distinct from p_customer) or
     v_intent.state not in ('pending','active','canceled') then
    raise exception 'subscription_mapping_mismatch';
  end if;
  if v_intent.state='canceled' then return 'duplicate'; end if;
  update public.ceo_stripe_checkout_intents set state='canceled',subscription_id=p_subscription,customer_id=p_customer
    where id=p_intent;
  select owner_id into v_owner from public.workspaces where id=v_workspace for update;
  if v_owner is distinct from v_intent.owner_id then return 'canceled'; end if;
  select data into v_state from public.workspace_state where workspace_id=v_workspace for update;
  -- Same normalization as the reconciler: see the note there for why TYPE, not just NULL.
  if jsonb_typeof(v_state) is distinct from 'object' then v_state := '{}'::jsonb; end if;
  v_sub := case when jsonb_typeof(v_state->'subscription')='object' then v_state->'subscription' else '{}'::jsonb end;
  select plan,updated_at into v_plan,v_plan_updated from public.workspace_plan where workspace_id=v_workspace for update;
  v_expected_updated := v_intent.entitlement_updated_at;
  if v_expected_updated is null and v_intent.paid_through is not null then
    select recorded_at into v_expected_updated from public.ceo_stripe_paid_invoices
      where intent_id=p_intent and paid_through=v_intent.paid_through
      order by recorded_at desc,invoice_id limit 1;
  end if;
  -- Same rule as the reconciler: ownership comes from the intent, not from member-writable JSON.
  -- Gating the downgrade on v_state->'subscription'->>'stripeSubscriptionId' let a member clear that
  -- field through ws_save_state and keep a paid plan while this function still returned 'canceled'.
  if v_intent.subscription_id = p_subscription and coalesce(v_plan,'free') in ('free',v_intent.plan)
    and (coalesce(v_plan,'free')='free' or (v_expected_updated is not null and v_plan_updated=v_expected_updated)) then
    -- Normalize member-controlled JSON before merging: a member can delete the whole `subscription`
    -- key through ws_save_state, not just change a value. jsonb concatenation and jsonb_set are
    -- strict, so a missing key made this write evaluate to NULL, workspace_state.data is NOT NULL
    -- (0002_workspaces.sql), and the resulting exception rolled the whole cancellation back: the
    -- webhook returned 500 forever and the paid entitlement stayed. Removing the key must not be a
    -- way to refuse revocation, so both the document and the object default to '{}'.
    -- Rebuilt from an explicit key list, like the reconciler: see the note there. Cancellation owns
    -- plan/status/autoRenew/stripeSubscriptionId/billingCycle; the rest is carried, type-checked,
    -- because this function does not own it (history, the period Stripe already paid for, the
    -- merchant id the app sets, and billing-cron's duplicate-reminder guard).
    update public.workspace_state set data=jsonb_set(v_state,'{subscription}',jsonb_build_object(
        'plan','free',
        'status','cancelled',
        'autoRenew',false,
        'stripeSubscriptionId',p_subscription,
        'billingCycle',v_intent.cycle,
        'trialEndDate',null,
        'currentPeriodEnd',v_sub->'currentPeriodEnd',
        'invoices',case when jsonb_typeof(v_sub->'invoices')='array' then v_sub->'invoices' else '[]'::jsonb end,
        'promptpayId',coalesce(v_sub->>'promptpayId',''),
        'reminderSentFor',coalesce(v_sub->'reminderSentFor','null'::jsonb)
      )),updated_at=now()
      where workspace_id=v_workspace;
    update public.workspace_plan set plan='free',updated_at=now() where workspace_id=v_workspace;
    update public.ceo_stripe_checkout_intents set entitlement_updated_at=now() where id=p_intent;
  end if;
  return 'canceled';
end $$;
revoke all on function public.ceo_stripe_cancel_subscription_v2(uuid,text,boolean,text,text,text) from public,anon,authenticated;
grant execute on function public.ceo_stripe_cancel_subscription_v2(uuid,text,boolean,text,text,text) to service_role;
