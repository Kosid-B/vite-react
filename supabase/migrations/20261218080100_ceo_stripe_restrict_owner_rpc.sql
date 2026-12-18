-- Limit owner lookup to the authenticated caller; avoid broad table grants.
create function public.ceo_stripe_is_workspace_owner(p_workspace uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.workspaces where id = p_workspace and owner_id = auth.uid());
$$;
revoke all on function public.ceo_stripe_is_workspace_owner(uuid) from public, anon, authenticated;
grant execute on function public.ceo_stripe_is_workspace_owner(uuid) to authenticated;
-- These functions are callable only by service_role; their inputs and mappings remain checked.
alter function public.ceo_stripe_reserve_checkout(uuid,uuid,text,boolean,text,text,text,bigint) security definer;
alter function public.ceo_stripe_apply_invoice(uuid,text,text,text,text,bigint,timestamptz) security definer;
alter function public.ceo_stripe_cancel_subscription(uuid,text,text) security definer;
