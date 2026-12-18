-- CEO AI subscription checkout. Only server-side service_role may access billing mappings.
create table public.ceo_stripe_checkout_intents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  owner_id uuid not null,
  account_id text not null,
  livemode boolean not null,
  plan text not null check (plan in ('starter','growth','scale')),
  cycle text not null check (cycle in ('monthly','yearly')),
  price_id text not null,
  amount_minor bigint not null check (amount_minor > 0),
  state text not null default 'pending' check (state in ('pending','active','expired','canceled')),
  created_at timestamptz not null default now(),
  session_id text unique,
  subscription_id text unique,
  customer_id text,
  paid_through timestamptz
);
create unique index ceo_stripe_one_checkout_per_workspace on public.ceo_stripe_checkout_intents(workspace_id)
where state in ('pending','active');
create table public.ceo_stripe_paid_invoices (
  invoice_id text primary key,
  intent_id uuid not null references public.ceo_stripe_checkout_intents(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  paid_through timestamptz not null,
  recorded_at timestamptz not null default now()
);
alter table public.ceo_stripe_checkout_intents enable row level security;
alter table public.ceo_stripe_paid_invoices enable row level security;
revoke all on public.ceo_stripe_checkout_intents, public.ceo_stripe_paid_invoices from public, anon, authenticated;
grant select, insert, update on public.ceo_stripe_checkout_intents, public.ceo_stripe_paid_invoices to service_role;

create function public.ceo_stripe_reserve_checkout(
  p_workspace uuid, p_owner uuid, p_account text, p_live boolean,
  p_plan text, p_cycle text, p_price text, p_amount bigint
) returns public.ceo_stripe_checkout_intents
language plpgsql set search_path = '' as $$
declare v_intent public.ceo_stripe_checkout_intents;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text, 0));
  if not exists (select 1 from public.workspaces where id = p_workspace and owner_id = p_owner) then
    raise exception 'workspace_owner_required';
  end if;
  select * into v_intent from public.ceo_stripe_checkout_intents
    where workspace_id = p_workspace and state in ('pending','active') for update;
  if found then
    if v_intent.state <> 'pending' or v_intent.owner_id <> p_owner
      or v_intent.account_id <> p_account or v_intent.livemode <> p_live
      or v_intent.plan <> p_plan or v_intent.cycle <> p_cycle
      or v_intent.price_id <> p_price or v_intent.amount_minor <> p_amount then
      raise exception 'checkout_already_exists';
    end if;
    return v_intent;
  end if;
  if exists (select 1 from public.workspace_plan where workspace_id = p_workspace and plan <> 'free') then
    raise exception 'existing_paid_plan';
  end if;
  insert into public.ceo_stripe_checkout_intents
    (workspace_id, owner_id, account_id, livemode, plan, cycle, price_id, amount_minor)
    values (p_workspace, p_owner, p_account, p_live, p_plan, p_cycle, p_price, p_amount)
    returning * into v_intent;
  return v_intent;
end $$;

create function public.ceo_stripe_apply_invoice(
  p_intent uuid, p_session text, p_subscription text, p_customer text,
  p_invoice text, p_amount bigint, p_period_end timestamptz
) returns text
language plpgsql set search_path = '' as $$
declare v_intent public.ceo_stripe_checkout_intents;
  v_data jsonb; v_sub jsonb; v_invoices jsonb;
begin
  select * into strict v_intent from public.ceo_stripe_checkout_intents where id = p_intent for update;
  if v_intent.session_id is distinct from p_session
    or (v_intent.subscription_id is not null and v_intent.subscription_id <> p_subscription)
    or (v_intent.customer_id is not null and v_intent.customer_id <> p_customer)
    or v_intent.amount_minor <> p_amount then
    raise exception 'invoice_mapping_mismatch';
  end if;
  if exists (select 1 from public.ceo_stripe_paid_invoices where invoice_id = p_invoice and intent_id = p_intent) then
    return 'duplicate';
  end if;
  if v_intent.state not in ('pending','active') then raise exception 'invoice_intent_inactive'; end if;
  if v_intent.paid_through is not null and p_period_end <= v_intent.paid_through then
    raise exception 'invoice_period_not_advanced';
  end if;
  insert into public.ceo_stripe_paid_invoices (invoice_id, intent_id, amount_minor, paid_through)
    values (p_invoice, p_intent, p_amount, p_period_end);
  insert into public.workspace_state (workspace_id, data) values (v_intent.workspace_id, '{}'::jsonb)
    on conflict (workspace_id) do nothing;
  select data into v_data from public.workspace_state where workspace_id = v_intent.workspace_id for update;
  v_sub := coalesce(v_data->'subscription', '{}'::jsonb);
  v_invoices := case when jsonb_typeof(v_sub->'invoices') = 'array' then v_sub->'invoices' else '[]'::jsonb end;
  v_sub := v_sub || jsonb_build_object(
    'plan', v_intent.plan, 'status', 'active', 'billingCycle', v_intent.cycle,
    'trialEndDate', null, 'currentPeriodEnd', p_period_end,
    'stripeSubscriptionId', p_subscription,
    'invoices', jsonb_build_array(jsonb_build_object('id', p_invoice, 'xenditId', p_invoice,
      'date', now(), 'plan', v_intent.plan, 'amount', p_amount / 100.0, 'status', 'paid')) || v_invoices
  );
  update public.workspace_state set data = jsonb_set(coalesce(v_data, '{}'::jsonb), '{subscription}', v_sub),
    updated_at = now() where workspace_id = v_intent.workspace_id;
  insert into public.workspace_plan (workspace_id, plan, updated_at)
    values (v_intent.workspace_id, v_intent.plan, now())
    on conflict (workspace_id) do update set plan = excluded.plan, updated_at = excluded.updated_at;
  update public.ceo_stripe_checkout_intents set state = 'active',
    subscription_id = p_subscription, customer_id = p_customer, paid_through = p_period_end where id = p_intent;
  return 'applied';
end $$;

create function public.ceo_stripe_cancel_subscription(p_intent uuid, p_subscription text, p_customer text)
returns text language plpgsql set search_path = '' as $$
declare v_intent public.ceo_stripe_checkout_intents; v_data jsonb;
begin
  select * into strict v_intent from public.ceo_stripe_checkout_intents where id = p_intent for update;
  if v_intent.state = 'canceled' then return 'duplicate'; end if;
  if v_intent.state <> 'active' or v_intent.subscription_id is distinct from p_subscription
    or v_intent.customer_id is distinct from p_customer then raise exception 'subscription_mapping_mismatch'; end if;
  -- A separate channel may have replaced the paid entitlement. Do not downgrade it.
  select data into v_data from public.workspace_state where workspace_id = v_intent.workspace_id for update;
  if v_data->'subscription'->>'stripeSubscriptionId' = p_subscription
    and exists (select 1 from public.workspace_plan where workspace_id = v_intent.workspace_id and plan = v_intent.plan) then
    update public.workspace_state set data = jsonb_set(v_data, '{subscription}',
      (v_data->'subscription') || jsonb_build_object('plan','free','status','canceled')),
      updated_at = now() where workspace_id = v_intent.workspace_id;
    update public.workspace_plan set plan = 'free', updated_at = now() where workspace_id = v_intent.workspace_id;
  end if;
  update public.ceo_stripe_checkout_intents set state = 'canceled' where id = p_intent;
  return 'canceled';
end $$;

revoke all on function public.ceo_stripe_reserve_checkout(uuid,uuid,text,boolean,text,text,text,bigint),
  public.ceo_stripe_apply_invoice(uuid,text,text,text,text,bigint,timestamptz),
  public.ceo_stripe_cancel_subscription(uuid,text,text) from public, anon, authenticated;
grant execute on function public.ceo_stripe_reserve_checkout(uuid,uuid,text,boolean,text,text,text,bigint),
  public.ceo_stripe_apply_invoice(uuid,text,text,text,text,bigint,timestamptz),
  public.ceo_stripe_cancel_subscription(uuid,text,text) to service_role;
