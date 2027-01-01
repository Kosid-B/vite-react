-- Retire the v1 CEO Stripe entitlement RPCs. They are dead but still armed.
--
-- Nothing calls them any more: the Edge handlers call ceo_stripe_reconcile_invoice_v2 and
-- ceo_stripe_cancel_subscription_v2 only (grep of supabase/functions for .rpc("...") confirms it).
-- But 20261218080000 granted both to service_role and nothing ever revoked or dropped them, so a
-- future caller -- or a mistake -- would reach entitlement logic that still carries every defect the
-- v2 functions were fixed for:
--   * ceo_stripe_cancel_subscription gates the downgrade on
--     v_data->'subscription'->>'stripeSubscriptionId' = p_subscription, which any workspace member
--     can clear through ws_save_state, so cancellation would report success without revoking access.
--   * ceo_stripe_apply_invoice writes entitlement from the member-writable subscription JSON with no
--     trusted-plan restore and no entitlement provenance.
-- Keeping an unused but executable copy of a fixed security defect is how a fix gets undone quietly.
--
-- ceo_stripe_reserve_checkout stays: it is still called, and it reads only workspaces.owner_id and
-- the workspace_plan mirror, never the member-writable JSON.
--
-- Reversible: re-applying 20261218080000 recreates both functions.
drop function if exists public.ceo_stripe_apply_invoice(uuid,text,text,text,text,bigint,timestamptz);
drop function if exists public.ceo_stripe_cancel_subscription(uuid,text,text);
