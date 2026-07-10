-- 002_verification.sql — ระบบตรวจสอบผู้ใช้ให้สอดคล้องกับ SoA
-- ---------------------------------------------------------------------------
-- รันหลัง 001_isms_bootstrap.sql (project เปล่า)
--
-- หลักการ:
--   1) ระดับหลักฐานตัดสินว่าอ้าง "ได้ผล" ได้แค่ไหน — คำติ๊กเปล่า ๆ อ้างไม่ได้
--   2) ระบบไม่แก้ SoA ของผู้ใช้เอง — มันเปิด finding แล้วให้คนตัดสิน (รักษา audit trail)
--   3) คนสร้างรายการ อนุมัติตัวเองไม่ได้ (5.3 แบ่งแยกหน้าที่ · 9.2.2 c ความเที่ยงธรรม)
-- ---------------------------------------------------------------------------

-- ═══ 1) ระดับความแข็งแรงของหลักฐาน ═══
do $$ begin
  create type public.isms_evidence_level as enum ('self_declared','attested','system_verified');
exception when duplicate_object then null; end $$;

alter table public.isms_soa
  add column if not exists evidence_level public.isms_evidence_level not null default 'self_declared',
  add column if not exists verification_method text not null default '',
  add column if not exists created_by uuid references auth.users(id) on delete set null;

-- ‼️ กฎเหล็ก: อ้างว่า control "ได้ผล" ด้วยคำติ๊กเปล่า ๆ ไม่ได้
--    นี่คือจุดเดียวที่กันไม่ให้ ISMS กลายเป็นกระดาษ
alter table public.isms_soa drop constraint if exists isms_soa_effective_needs_real_evidence;
alter table public.isms_soa add constraint isms_soa_effective_needs_real_evidence check (
  effective is not true or evidence_level <> 'self_declared'
);

-- 5.3 / 9.2.2 c — คนสร้างอนุมัติตัวเองไม่ได้
alter table public.isms_soa drop constraint if exists isms_soa_no_self_approval;
alter table public.isms_soa add constraint isms_soa_no_self_approval check (
  approved_by is null or created_by is null or approved_by <> created_by
);

-- ═══ 2) บันทึกผลตรวจแต่ละครั้ง (หลักฐานที่ผู้ตรวจรันซ้ำได้) ═══
create table if not exists public.isms_verifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  control_id uuid not null references public.isms_controls(id) on delete cascade,
  method text not null,                       -- 'sql:has_function_privilege' / 'github:branch_protection' / 'manual:sampling'
  source text not null,                       -- ระบบ/endpoint ที่อ่านค่า
  passed boolean not null,
  observed jsonb not null default '{}',       -- ค่าที่อ่านได้จริง
  evidence_ref text not null default '',      -- query/log/URL ที่ตรวจซ้ำได้
  verified_at timestamptz not null default now(),
  verified_by uuid references auth.users(id) on delete set null,  -- null = ระบบตรวจเอง
  created_at timestamptz not null default now()
);

create index if not exists isms_verifications_lookup_idx
  on public.isms_verifications (org_id, control_id, verified_at desc);

-- ═══ 3) เครื่องยนต์จับความขัดแย้ง (กฎ ไม่ใช่ LLM) ═══
-- คืน finding เมื่อ "สิ่งที่ผู้ใช้ประกาศ" ขัดกับ "สิ่งที่ระบบเห็น"
create or replace view public.isms_conflicts
with (security_invoker = true) as

-- (1) ประกาศว่านำไปใช้แล้ว แต่ผลตรวจล่าสุดบอกว่าไม่ผ่าน  ← คลาส NC-01
select s.org_id, c.code, c.title_th,
       'false_claim'::text as kind,
       'major'::text as severity,
       'SoA ระบุ implemented แต่ผลตรวจล่าสุดไม่ผ่าน' as detail
from public.isms_soa s
join public.isms_controls c on c.id = s.control_id
join lateral (
  select v.passed from public.isms_verifications v
  where v.org_id = s.org_id and v.control_id = s.control_id
  order by v.verified_at desc limit 1
) latest on true
where s.status = 'implemented' and latest.passed = false

union all

-- (2) ประกาศว่าไม่นำไปใช้เพราะไม่มี PII แต่ทะเบียนทรัพย์สินมี PII
select s.org_id, c.code, c.title_th, 'contradiction', 'major',
       'SoA ตัด 5.34 ออก แต่มีทรัพย์สินที่ระบุว่ามีข้อมูลส่วนบุคคล'
from public.isms_soa s
join public.isms_controls c on c.id = s.control_id
where c.code = '5.34' and s.status = 'excluded'
  and exists (select 1 from public.isms_assets a where a.org_id = s.org_id and a.contains_pii)

union all

-- (3) ประกาศว่าไม่มีอุปกรณ์ปลายทาง (ตัด 8.7) แต่ทะเบียนมี endpoint
select s.org_id, c.code, c.title_th, 'contradiction', 'minor',
       'SoA ตัด 8.7 ออก แต่ทะเบียนทรัพย์สินมีอุปกรณ์ปลายทาง'
from public.isms_soa s
join public.isms_controls c on c.id = s.control_id
where c.code = '8.7' and s.status = 'excluded'
  and exists (select 1 from public.isms_assets a where a.org_id = s.org_id and a.kind = 'endpoint')

union all

-- (4) control ที่บอกว่าใช้ แต่ไม่ผูกกับความเสี่ยงใดเลย = checkbox compliance (6.1.3 b/c)
select s.org_id, c.code, c.title_th, 'unlinked_control', 'minor',
       'มาตรการถูกเลือกโดยไม่ผูกกับความเสี่ยงใด'
from public.isms_soa s
join public.isms_controls c on c.id = s.control_id
where s.applicable
  and not exists (
    select 1 from public.isms_risk_controls rc
    join public.isms_risks r on r.id = rc.risk_id
    where rc.control_id = s.control_id and r.org_id = s.org_id
  )

union all

-- (5) อ้างว่าได้ผล แต่หลักฐานหมดอายุแล้ว
select s.org_id, c.code, c.title_th, 'stale_evidence', 'minor',
       'อ้างว่าได้ผล แต่หลักฐานเกินอายุที่กำหนด'
from public.isms_soa s
join public.isms_controls c on c.id = s.control_id
where s.effective is true
  and (s.last_verified_at is null
       or s.last_verified_at < now() - make_interval(days => s.verification_ttl_days))

union all

-- (6) ค่าที่ AI ร่างให้ ยังไม่มีมนุษย์ยืนยัน → ใช้เป็นหลักฐานไม่ได้
select s.org_id, c.code, c.title_th, 'unapproved_ai', 'minor',
       'รายการที่ระบบ/AI ตัดสินให้ ยังไม่มีผู้อนุมัติ'
from public.isms_soa s
join public.isms_controls c on c.id = s.control_id
where s.ai_generated and s.approved_by is null;

-- ═══ 4) RLS + สิทธิ์ ═══
alter table public.isms_verifications enable row level security;

-- role 'auditor' ยืนยันได้ แต่แก้ SoA ไม่ได้ → เขียน verification ได้เท่านั้น
drop policy if exists isms_verifications_member on public.isms_verifications;
create policy isms_verifications_member on public.isms_verifications for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));

revoke all on public.isms_verifications from anon, public;

-- ‼️ ผู้ใช้ต้อง "อ่าน" ผลตรวจได้เท่านั้น — เขียนไม่ได้เด็ดขาด
--    ถ้าให้ client insert เองได้ ผู้ใช้จะปลอมผลตรวจว่า "ผ่าน" ซึ่งทำลายเหตุผลทั้งหมดของระบบนี้
--    ผลตรวจเขียนได้จาก 2 ทางเท่านั้น:
--      1) ฟังก์ชัน selfcheck ที่ "คำนวณผลเอง" (ไม่รับค่า passed จาก client) — ดู 003
--      2) connector ฝั่ง server ที่ใช้ service_role (ข้าม RLS โดยตั้งใจ)
--    และเป็นบันทึกที่ต้องคงสภาพ (5.33) — แก้/ลบไม่ได้
grant select on public.isms_verifications to authenticated;
revoke insert, update, delete on public.isms_verifications from authenticated;

grant select on public.isms_conflicts to authenticated;
