-- workspace_plan.updated_at must mean "when the plan last changed", not "when workspace_state was
-- last written by any service-role job".
--
-- Why: ceo_stripe_reconcile_invoice_v2 guards against another billing channel granting the same plan
-- by comparing workspace_plan.updated_at with the entitlement provenance it recorded. But
-- trg_sync_workspace_plan (0035) advanced updated_at on EVERY service-role write to
-- workspace_state.data, including writes that have nothing to do with billing. The daily report job
-- (supabase/functions/daily-ceo-report/index.ts, which updates workspace_state with the service-role
-- client) therefore moved the timestamp on any paid workspace with aiCompany data, after which the
-- provenance comparison rejected legitimate renewals and refunds, and owners could no longer schedule
-- a cancellation because subscription management requires the two timestamps to match.
--
-- Syncing provenance inside the reconciliation transaction cannot fix this: those writes happen in
-- unrelated transactions, at any time.
--
-- Fix at the source: keep mirroring the plan value on every sync (unchanged behaviour), but only move
-- updated_at when the plan actually changes. A genuine same-plan grant from another billing channel
-- still writes workspace_plan directly with updated_at = now(), so the guard keeps detecting it.
--
-- Safe to narrow: no application code reads workspace_plan.updated_at. The only reader is the
-- provenance comparison above (ceoStripeWebhookHandler/ceoStripeCheckoutHandler read `plan` only).
create or replace function public.sync_workspace_plan()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce((current_setting('request.jwt.claims', true))::jsonb ->> 'role', '');
  v_plan text;
begin
  if v_role = 'service_role' then
    v_plan := new.data -> 'subscription' ->> 'plan';
    if v_plan in ('free','starter','growth','scale') then
      insert into public.workspace_plan (workspace_id, plan, updated_at)
        values (new.workspace_id, v_plan, now())
        on conflict (workspace_id) do update
          set plan = excluded.plan,
              updated_at = case
                when workspace_plan.plan is distinct from excluded.plan then excluded.updated_at
                else workspace_plan.updated_at
              end;
    end if;
  end if;
  return new;
end;
$$;
