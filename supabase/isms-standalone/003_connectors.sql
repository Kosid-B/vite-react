-- 003_connectors.sql — connector ตัวแรก: ตรวจฐานข้อมูลของระบบเอง
-- ---------------------------------------------------------------------------
-- รันหลัง 002_verification.sql
--
-- ‼️ ข้อจำกัดที่ต้องเข้าใจก่อนใช้
--    ฟังก์ชันนี้ตรวจ **ฐานข้อมูลที่มันอยู่** เท่านั้น (dogfooding / self-hosted)
--    ถ้าลูกค้ารันระบบของตัวเองที่อื่น connector ต้องอยู่ฝั่ง server (Edge Function)
--    แล้วใช้ credential ของลูกค้าไปอ่านค่า — แล้วเขียนผลด้วย service_role
--
-- ‼️ ฟังก์ชันนี้ **ไม่รับค่า `passed` จาก client** — มันคำนวณเอง
--    ถ้ารับ ผู้ใช้จะปลอมผลตรวจได้ และระบบทั้งหมดไร้ความหมาย
-- ---------------------------------------------------------------------------

create or replace function public.isms_selfcheck_database(p_org uuid)
returns table (control_code text, passed boolean, detail text)
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_std uuid;
  v_ctl uuid;
  v_tables_no_rls int;
  v_anon_definer int;
  v_mfa_total int;
  v_mfa_verified int;
  v_passed boolean;
  v_observed jsonb;
begin
  -- ต้องเป็นสมาชิกขององค์กรนั้นจริง (กันอ่านข้ามผู้เช่า)
  if not public.is_org_member(p_org) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select id into v_std from public.isms_standards
   where code = 'ISO/IEC 27001' and version = '2022';

  -- ─── control 8.3 · การจำกัดการเข้าถึงข้อมูล: ทุกตารางใน public ต้องเปิด RLS ───
  select count(*) into v_tables_no_rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

  v_passed   := (v_tables_no_rls = 0);
  v_observed := jsonb_build_object('tables_without_rls', v_tables_no_rls);
  select id into v_ctl from public.isms_controls where standard_id = v_std and code = '8.3';
  if v_ctl is not null then
    insert into public.isms_verifications (org_id, control_id, method, source, passed, observed, evidence_ref)
    values (p_org, v_ctl, 'sql:pg_class.relrowsecurity', 'self:postgres', v_passed, v_observed,
            'select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname=''public'' and c.relkind=''r'' and not c.relrowsecurity');
  end if;
  control_code := '8.3'; passed := v_passed;
  detail := format('ตารางที่ยังไม่เปิด RLS: %s', v_tables_no_rls);
  return next;

  -- ─── control 8.2 · สิทธิ์ระดับสูง: anon ต้องเรียก SECURITY DEFINER ไม่ได้ ───
  -- ยกเว้น allowlist ที่ตั้งใจเปิด (เช่น lead_count สำหรับหน้าร้านสาธารณะ)
  select count(*) into v_anon_definer
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosecdef
    and has_function_privilege('anon', p.oid, 'EXECUTE')
    and p.proname <> all (array['lead_count']);

  v_passed   := (v_anon_definer = 0);
  v_observed := jsonb_build_object('anon_executable_security_definer', v_anon_definer);
  select id into v_ctl from public.isms_controls where standard_id = v_std and code = '8.2';
  if v_ctl is not null then
    insert into public.isms_verifications (org_id, control_id, method, source, passed, observed, evidence_ref)
    values (p_org, v_ctl, 'sql:has_function_privilege(anon)', 'self:postgres', v_passed, v_observed,
            'has_function_privilege(''anon'', p.oid, ''EXECUTE'') on prosecdef functions');
  end if;
  control_code := '8.2'; passed := v_passed;
  detail := format('SECURITY DEFINER ที่ anon เรียกได้ (นอก allowlist): %s', v_anon_definer);
  return next;

  -- ─── control 8.5 · การยืนยันตัวตนที่มั่นคง: สมาชิกทุกคนต้องเปิด MFA ───
  select count(*) into v_mfa_total from public.organization_members where org_id = p_org;

  select count(distinct f.user_id) into v_mfa_verified
  from auth.mfa_factors f
  join public.organization_members m on m.user_id = f.user_id and m.org_id = p_org
  where f.status = 'verified';

  v_passed   := (v_mfa_total > 0 and v_mfa_verified = v_mfa_total);
  v_observed := jsonb_build_object('members', v_mfa_total, 'with_verified_mfa', v_mfa_verified);
  select id into v_ctl from public.isms_controls where standard_id = v_std and code = '8.5';
  if v_ctl is not null then
    insert into public.isms_verifications (org_id, control_id, method, source, passed, observed, evidence_ref)
    values (p_org, v_ctl, 'sql:auth.mfa_factors', 'self:supabase_auth', v_passed, v_observed,
            'count(distinct user_id) from auth.mfa_factors where status=''verified''');
  end if;
  control_code := '8.5'; passed := v_passed;
  detail := format('สมาชิกที่เปิด MFA แล้ว: %s/%s', v_mfa_verified, v_mfa_total);
  return next;
end;
$$;

-- เรียกได้เฉพาะผู้ใช้ที่ล็อกอิน (และฟังก์ชันเช็คสมาชิกภาพซ้ำอีกชั้น)
revoke execute on function public.isms_selfcheck_database(uuid) from anon, public;
grant  execute on function public.isms_selfcheck_database(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- connector ภายนอก (GitHub / Cloudflare / Supabase Management API) เขียนผลผ่าน
-- service_role จาก Edge Function เท่านั้น — ไม่มี RPC ให้ client ส่ง `passed` เข้ามา
-- ---------------------------------------------------------------------------
