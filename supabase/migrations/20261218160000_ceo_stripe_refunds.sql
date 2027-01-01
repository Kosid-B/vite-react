-- Refunds are provider-confirmed cash reversals, not cancellation commands.
-- Persist each successful refund exactly once; never change an unrelated entitlement.
create table public.ceo_stripe_refunds (
  refund_id text primary key,
  invoice_id text not null references public.ceo_stripe_paid_invoices(invoice_id) on delete restrict,
  charge_id text not null,
  amount_minor bigint not null check (amount_minor > 0),
  recorded_at timestamptz not null default now()
);
alter table public.ceo_stripe_refunds enable row level security;
revoke all on public.ceo_stripe_refunds from public, anon, authenticated;
grant select, insert on public.ceo_stripe_refunds to service_role;

create function public.ceo_stripe_record_refund(
  p_intent uuid, p_invoice text, p_refund text, p_charge text, p_amount bigint
) returns text language plpgsql set search_path = '' as $$
declare v_invoice public.ceo_stripe_paid_invoices;
  v_existing public.ceo_stripe_refunds; v_total bigint;
begin
  -- One lock per invoice serializes partial refunds and duplicates.
  select * into strict v_invoice from public.ceo_stripe_paid_invoices
    where invoice_id = p_invoice and intent_id = p_intent for update;
  if p_amount is null or p_amount <= 0 or p_refund is null or p_refund !~ '^re_' or
    p_charge is null or p_charge !~ '^ch_' then raise exception 'invalid_refund'; end if;
  select * into v_existing from public.ceo_stripe_refunds where refund_id = p_refund;
  if found then
    if v_existing.invoice_id <> p_invoice or v_existing.charge_id <> p_charge or
      v_existing.amount_minor <> p_amount then raise exception 'refund_mapping_mismatch'; end if;
    return 'duplicate';
  end if;
  if exists (select 1 from public.ceo_stripe_refunds where invoice_id = p_invoice and charge_id <> p_charge)
    then raise exception 'refund_charge_mismatch'; end if;
  select coalesce(sum(amount_minor),0) into v_total from public.ceo_stripe_refunds where invoice_id = p_invoice;
  if v_total + p_amount > v_invoice.amount_minor then raise exception 'refund_exceeds_paid'; end if;
  insert into public.ceo_stripe_refunds(refund_id,invoice_id,charge_id,amount_minor)
    values (p_refund,p_invoice,p_charge,p_amount);
  return 'recorded';
end $$;
revoke all on function public.ceo_stripe_record_refund(uuid,text,text,text,bigint) from public, anon, authenticated;
grant execute on function public.ceo_stripe_record_refund(uuid,text,text,text,bigint) to service_role;
