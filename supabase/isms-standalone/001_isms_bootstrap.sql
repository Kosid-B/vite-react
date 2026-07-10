-- 001_isms_bootstrap.sql — AI ISMS (ISO/IEC 27001:2022) สำหรับ Supabase project เปล่า
-- ---------------------------------------------------------------------------
-- ⚠️ ไฟล์นี้อยู่นอก supabase/migrations/ โดยตั้งใจ
--    มันสร้าง tenancy ของตัวเอง (organizations) จึง **ห้าม** apply กับแอปหลัก
--    ที่ใช้ workspaces/is_member() อยู่แล้ว (ดู supabase/migrations/0029_isms_schema.sql)
--
-- ⚠️ ลิขสิทธิ์: ห้ามเก็บตัวบท/implementation guidance ของ ISO ในตารางใด ๆ
--    เก็บได้แค่ รหัส + ชื่อหัวข้อทางการ + guidance ที่เราเขียนเอง + source_ref
--
-- หลักออกแบบ: ข้อกำหนดที่ "บังคับ" ในมาตรฐาน ต้องบังคับได้ที่ระดับฐานข้อมูล
--    6.1.3 d  → ไม่ให้เหตุผล = insert ไม่ผ่าน
--    8.3      → ยอมรับความเสี่ยงโดยไม่มี residual = insert ไม่ผ่าน
--    9.1 a–f  → 6 คอลัมน์ NOT NULL
--    10.2 f   → ปิด CAPA โดยไม่พิสูจน์ประสิทธิผล = update ไม่ผ่าน
--    8.11/5.34 → ส่งข้อมูลมี PII ที่ยังไม่ mask ให้ AI = update ไม่ผ่าน
-- ---------------------------------------------------------------------------

-- ═══ 0) helper ═══
create or replace function public.isms_touch_updated_at()
returns trigger language plpgsql
set search_path = ''
as $$ begin new.updated_at = now(); return new; end; $$;

-- ═══ 1) tenancy ═══
create table if not exists public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  owner_id   uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.organization_members (
  org_id  uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role    text not null default 'member' check (role in ('owner','admin','auditor','member')),
  primary key (org_id, user_id)
);

-- SECURITY DEFINER เพื่อให้ policy เรียกได้โดยไม่ชน RLS ของ organization_members เอง
create or replace function public.is_org_member(p_org uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.organization_members m
    where m.org_id = p_org and m.user_id = auth.uid()
  );
$$;

-- ═══ 2) แคตตาล็อกมาตรฐาน (ใช้ร่วมทุก org · ไม่มีตัวบท ISO) ═══
create table if not exists public.isms_standards (
  id uuid primary key default gen_random_uuid(),
  code text not null, version text not null, title text not null,
  created_at timestamptz not null default now(),
  unique (code, version)
);

do $$ begin create type public.isms_control_type as enum ('preventive','detective','corrective');
exception when duplicate_object then null; end $$;
do $$ begin create type public.isms_cia as enum ('confidentiality','integrity','availability');
exception when duplicate_object then null; end $$;

create table if not exists public.isms_controls (
  id uuid primary key default gen_random_uuid(),
  standard_id uuid not null references public.isms_standards(id) on delete cascade,
  code text not null,
  title_en text not null,
  title_th text not null,
  category smallint not null check (category between 5 and 8),
  is_new_2022 boolean not null default false,
  control_types public.isms_control_type[] not null default '{}',
  properties public.isms_cia[] not null default '{}',
  guidance_th text,          -- เขียนเอง 100%
  source_ref text,           -- 'ISO/IEC 27002:2022 §8.13' → ให้ไปเปิดเล่มจริง
  created_at timestamptz not null default now(),
  unique (standard_id, code)
);

-- ═══ 3) ทรัพย์สิน (5.9) ═══
do $$ begin create type public.isms_classification as enum ('public','internal','confidential','restricted');
exception when duplicate_object then null; end $$;

create table if not exists public.isms_assets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  kind text not null,
  classification public.isms_classification not null default 'internal',
  contains_pii boolean not null default false,
  owner_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ═══ 4) ความเสี่ยง (6.1.2 / 6.1.3 / 8.3 · ISO 27005) ═══
do $$ begin create type public.isms_risk_treatment as enum ('modify','retain','avoid','share');
exception when duplicate_object then null; end $$;
do $$ begin create type public.isms_risk_status as enum ('open','in_progress','closed');
exception when duplicate_object then null; end $$;

create table if not exists public.isms_risks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  ref text not null,
  asset_id uuid references public.isms_assets(id) on delete set null,
  threat text not null,
  vulnerability text not null default '',
  affects public.isms_cia[] not null default '{}',
  likelihood smallint not null check (likelihood between 1 and 3),
  consequence smallint not null check (consequence between 1 and 3),
  level smallint generated always as (likelihood * consequence) stored,
  treatment public.isms_risk_treatment not null default 'modify',
  owner_name text not null default '',                    -- 6.1.3 f
  residual_likelihood smallint check (residual_likelihood between 1 and 3),
  residual_consequence smallint check (residual_consequence between 1 and 3),
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  status public.isms_risk_status not null default 'open',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, ref),
  -- ข้อ 8.3: ยอมรับความเสี่ยงได้ต่อเมื่อบันทึกความเสี่ยงคงเหลือแล้ว
  constraint isms_risks_accept_needs_residual check (
    accepted_by is null or (residual_likelihood is not null and residual_consequence is not null)
  )
);

create table if not exists public.isms_risk_controls (
  risk_id uuid not null references public.isms_risks(id) on delete cascade,
  control_id uuid not null references public.isms_controls(id) on delete restrict,
  justification text not null default '',                 -- 6.1.3 d
  primary key (risk_id, control_id)
);

-- ═══ 5) SoA (6.1.3 d) — แยก "นำไปใช้แล้ว" ออกจาก "ได้ผลจริง" ═══
do $$ begin create type public.isms_soa_status as enum ('implemented','partial','gap','excluded');
exception when duplicate_object then null; end $$;

create table if not exists public.isms_soa (
  org_id uuid not null references public.organizations(id) on delete cascade,
  control_id uuid not null references public.isms_controls(id) on delete restrict,
  applicable boolean not null default true,
  status public.isms_soa_status not null default 'gap',
  justification text not null default '',
  evidence text not null default '',

  -- ── หัวใจของ "ประสิทธิผล" (ข้อ 9.1) ────────────────────────────────
  -- implemented = ติดตั้งแล้ว · effective = พิสูจน์แล้วว่ามันทำงานได้ผล
  -- องค์กรส่วนใหญ่หยุดที่ implemented แล้วคิดว่าจบ — นั่นคือที่มาของ ISMS ที่เป็นกระดาษ
  effective boolean,                                     -- null = ยังไม่เคยวัด
  last_verified_at timestamptz,
  verification_ttl_days smallint not null default 180,   -- หลักฐานหมดอายุแล้วต้องตรวจใหม่

  owner_name text not null default '',
  ai_generated boolean not null default false,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  evidence_refs text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (org_id, control_id),

  -- 6.1.3 d: ไม่นำไปใช้ ต้องมีเหตุผลเสมอ
  constraint isms_soa_excluded_needs_reason check (
    status <> 'excluded' or length(btrim(justification)) > 0
  ),
  -- ประกาศว่า "นำไปใช้แล้ว" โดยไม่มีหลักฐาน = ไม่ยอมรับ (บทเรียน NC-01)
  constraint isms_soa_implemented_needs_evidence check (
    status <> 'implemented' or length(btrim(evidence)) > 0
  ),
  -- บอกว่า effective ได้ ต้องมีวันที่ยืนยัน
  constraint isms_soa_effective_needs_verification check (
    effective is null or last_verified_at is not null
  )
);

-- ‼️ security_invoker = true บังคับให้ view ใช้สิทธิ์ของ "ผู้เรียก" ไม่ใช่เจ้าของ view
--    ถ้าไม่ใส่ view จะ bypass RLS ของ isms_soa แล้วโชว์ข้อมูลขององค์กรอื่นทั้งหมด
--    (Supabase advisor: security_definer_view · ต้องใช้ Postgres 15+)

-- หลักฐานหมดอายุ → ถือว่า "ยังไม่ยืนยัน" โดยอัตโนมัติ (ไม่ต้องรอผู้ตรวจมาบอก)
create or replace view public.isms_soa_live
with (security_invoker = true) as
select s.*,
       (s.last_verified_at is null
        or s.last_verified_at < now() - make_interval(days => s.verification_ttl_days)) as evidence_stale,
       case
         when s.last_verified_at is null then 'unverified'
         when s.last_verified_at < now() - make_interval(days => s.verification_ttl_days) then 'expired'
         when s.effective is true  then 'effective'
         when s.effective is false then 'ineffective'
         else 'unmeasured'
       end as effectiveness_state
from public.isms_soa s;

-- control ที่บอกว่า "ใช้" แต่ไม่ผูกกับความเสี่ยงใดเลย = checkbox compliance (6.1.3 b/c)
create or replace view public.isms_soa_unlinked_controls
with (security_invoker = true) as
select s.org_id, s.control_id, c.code, c.title_th
from public.isms_soa s
join public.isms_controls c on c.id = s.control_id
where s.applicable
  and not exists (
    select 1 from public.isms_risk_controls rc
    join public.isms_risks r on r.id = rc.risk_id
    where rc.control_id = s.control_id and r.org_id = s.org_id
  );

-- ═══ 6) การวัดผล (ข้อ 9.1 a–f + ISO/IEC 27004) ═══
-- ทั้ง 6 อย่างที่ข้อ 9.1 บังคับให้ "ระบุ" → เป็นคอลัมน์ NOT NULL ไม่ใช่ช่องว่าง
create table if not exists public.isms_measures (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  ref text not null,                                       -- 'O1'
  what_is_measured text not null,                          -- 9.1 a
  method text not null,                                    -- 9.1 b — ต้องเป็นวิธีที่ได้ผลตรวจซ้ำได้
  measured_when text not null,                             -- 9.1 c (เช่น 'ทุกไตรมาส')
  measured_by text not null,                               -- 9.1 d
  analysed_when text not null,                             -- 9.1 e
  analysed_by text not null,                               -- 9.1 f
  -- ISO 27004: base measure → derived → indicator → เกณฑ์ตัดสิน
  unit text not null default '',
  target_value numeric,
  decision_criteria text not null default '',              -- ค่าเท่าไรถือว่า "ผ่าน"
  control_id uuid references public.isms_controls(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, ref)
);

create table if not exists public.isms_measurements (
  id uuid primary key default gen_random_uuid(),
  measure_id uuid not null references public.isms_measures(id) on delete cascade,
  measured_at timestamptz not null default now(),
  value numeric not null,
  meets_target boolean,
  evidence_ref text not null default '',                   -- query/log/ไฟล์ที่ใช้วัด — ตรวจซ้ำได้
  created_at timestamptz not null default now()
);

-- ═══ 7) NC & CAPA (ข้อ 10.2) ═══
do $$ begin create type public.isms_nc_severity as enum ('major','minor','observation');
exception when duplicate_object then null; end $$;
do $$ begin create type public.isms_capa_status as enum ('open','in_progress','closed');
exception when duplicate_object then null; end $$;

create table if not exists public.isms_capa (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  ref text not null,
  clause_or_control text not null,
  severity public.isms_nc_severity not null default 'minor',
  finding text not null,                                   -- 10.2 a
  correction text not null default '',                     -- 10.2 b — แก้เฉพาะหน้า
  root_cause text not null default '',                     -- 10.2 c
  corrective_action text not null default '',              -- 10.2 d
  due_date date,
  owner_name text not null default '',
  -- 10.2 f: ต้องทบทวนประสิทธิผลของการแก้ไข ก่อนปิด
  effectiveness_verified_at timestamptz,
  effectiveness_evidence text not null default '',
  status public.isms_capa_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, ref),
  -- ปิด CAPA ไม่ได้ ถ้ายังไม่พิสูจน์ว่าการแก้ไขได้ผล — นี่คือจุดที่ ISMS ส่วนใหญ่โกงตัวเอง
  constraint isms_capa_close_needs_effectiveness check (
    status <> 'closed'
    or (effectiveness_verified_at is not null and length(btrim(root_cause)) > 0)
  )
);

-- ═══ 8) ข้อมูลที่ผู้ใช้นำเข้า + ผลวิเคราะห์ของ AI ═══
create table if not exists public.isms_imports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  filename text not null,
  kind text not null,                                      -- policy / asset_list / log_export / soa / evidence
  storage_path text not null default '',
  sha256 text not null default '',                         -- พิสูจน์ว่าไฟล์ไม่ถูกแก้หลังนำเข้า
  contains_pii boolean not null default false,
  masked boolean not null default false,
  ai_consent boolean not null default false,               -- ผู้ใช้ยินยอมให้ส่งให้ผู้ประมวลผลภายนอก
  sent_to_ai_at timestamptz,
  ai_provider text,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  -- 8.11 + 5.34: ห้ามส่งข้อมูลที่มี PII ยังไม่ mask / ไม่มีความยินยอม ออกไปให้ AI ภายนอก
  constraint isms_imports_no_raw_pii_to_ai check (
    sent_to_ai_at is null
    or (ai_consent and (not contains_pii or masked))
  )
);

-- ผลวิเคราะห์ของ AI = ข้อเสนอ ไม่ใช่ข้อสรุป · ต้องมีคนอนุมัติจึงนับเป็นหลักฐาน
create table if not exists public.isms_import_findings (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.isms_imports(id) on delete cascade,
  control_id uuid references public.isms_controls(id) on delete set null,
  suggestion text not null,
  confidence numeric check (confidence between 0 and 1),
  model text not null default '',
  ai_generated boolean not null default true,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  rejected boolean not null default false,
  created_at timestamptz not null default now()
);

-- ═══ 9) triggers ═══
drop trigger if exists isms_assets_touch on public.isms_assets;
create trigger isms_assets_touch before update on public.isms_assets
  for each row execute function public.isms_touch_updated_at();
drop trigger if exists isms_risks_touch on public.isms_risks;
create trigger isms_risks_touch before update on public.isms_risks
  for each row execute function public.isms_touch_updated_at();
drop trigger if exists isms_soa_touch on public.isms_soa;
create trigger isms_soa_touch before update on public.isms_soa
  for each row execute function public.isms_touch_updated_at();
drop trigger if exists isms_measures_touch on public.isms_measures;
create trigger isms_measures_touch before update on public.isms_measures
  for each row execute function public.isms_touch_updated_at();
drop trigger if exists isms_capa_touch on public.isms_capa;
create trigger isms_capa_touch before update on public.isms_capa
  for each row execute function public.isms_touch_updated_at();

-- ═══ 10) indexes ═══
create index if not exists isms_assets_org_idx on public.isms_assets (org_id);
create index if not exists isms_risks_org_status_idx on public.isms_risks (org_id, status);
create index if not exists isms_soa_org_status_idx on public.isms_soa (org_id, status);
create index if not exists isms_capa_org_status_idx on public.isms_capa (org_id, status);
create index if not exists isms_measurements_measure_idx on public.isms_measurements (measure_id, measured_at desc);
create index if not exists isms_import_findings_import_idx on public.isms_import_findings (import_id);
create index if not exists isms_controls_standard_idx on public.isms_controls (standard_id, category);

-- ═══ 11) RLS ═══
alter table public.organizations        enable row level security;
alter table public.organization_members enable row level security;
alter table public.isms_standards       enable row level security;
alter table public.isms_controls        enable row level security;
alter table public.isms_assets          enable row level security;
alter table public.isms_risks           enable row level security;
alter table public.isms_risk_controls   enable row level security;
alter table public.isms_soa             enable row level security;
alter table public.isms_measures        enable row level security;
alter table public.isms_measurements    enable row level security;
alter table public.isms_capa            enable row level security;
alter table public.isms_imports         enable row level security;
alter table public.isms_import_findings enable row level security;

drop policy if exists org_select on public.organizations;
create policy org_select on public.organizations for select to authenticated
  using (public.is_org_member(id) or owner_id = auth.uid());
drop policy if exists org_insert on public.organizations;
create policy org_insert on public.organizations for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists orgmem_select on public.organization_members;
create policy orgmem_select on public.organization_members for select to authenticated
  using (public.is_org_member(org_id));

drop policy if exists isms_standards_read on public.isms_standards;
create policy isms_standards_read on public.isms_standards for select to authenticated using (true);
drop policy if exists isms_controls_read on public.isms_controls;
create policy isms_controls_read on public.isms_controls for select to authenticated using (true);

drop policy if exists isms_assets_member on public.isms_assets;
create policy isms_assets_member on public.isms_assets for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));
drop policy if exists isms_risks_member on public.isms_risks;
create policy isms_risks_member on public.isms_risks for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));
drop policy if exists isms_soa_member on public.isms_soa;
create policy isms_soa_member on public.isms_soa for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));
drop policy if exists isms_measures_member on public.isms_measures;
create policy isms_measures_member on public.isms_measures for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));
drop policy if exists isms_capa_member on public.isms_capa;
create policy isms_capa_member on public.isms_capa for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));
drop policy if exists isms_imports_member on public.isms_imports;
create policy isms_imports_member on public.isms_imports for all to authenticated
  using (public.is_org_member(org_id)) with check (public.is_org_member(org_id));

-- ตารางลูก: คุมผ่านแม่ (ถ้าไม่มี policy จะถูกล็อกทั้งใบ แล้วแอปพัง)
drop policy if exists isms_risk_controls_member on public.isms_risk_controls;
create policy isms_risk_controls_member on public.isms_risk_controls for all to authenticated
  using (exists (select 1 from public.isms_risks r where r.id = risk_id and public.is_org_member(r.org_id)))
  with check (exists (select 1 from public.isms_risks r where r.id = risk_id and public.is_org_member(r.org_id)));

drop policy if exists isms_measurements_member on public.isms_measurements;
create policy isms_measurements_member on public.isms_measurements for all to authenticated
  using (exists (select 1 from public.isms_measures m where m.id = measure_id and public.is_org_member(m.org_id)))
  with check (exists (select 1 from public.isms_measures m where m.id = measure_id and public.is_org_member(m.org_id)));

drop policy if exists isms_import_findings_member on public.isms_import_findings;
create policy isms_import_findings_member on public.isms_import_findings for all to authenticated
  using (exists (select 1 from public.isms_imports i where i.id = import_id and public.is_org_member(i.org_id)))
  with check (exists (select 1 from public.isms_imports i where i.id = import_id and public.is_org_member(i.org_id)));

-- ═══ 12) สิทธิ์ระดับตาราง ═══
-- บทเรียน R13: revoke จาก public ไม่ลบ grant ตรงของ anon · และ Supabase ตั้ง
-- `alter default privileges ... grant all to authenticated` ไว้ ต้อง revoke เองด้วย
revoke all on all tables in schema public from anon, public;

revoke insert, update, delete, truncate
  on public.isms_standards, public.isms_controls from authenticated;
grant select on public.isms_standards, public.isms_controls to authenticated;
grant select on public.isms_soa_live, public.isms_soa_unlinked_controls to authenticated;

grant select, insert, update, delete on
  public.organizations, public.organization_members,
  public.isms_assets, public.isms_risks, public.isms_risk_controls, public.isms_soa,
  public.isms_measures, public.isms_measurements, public.isms_capa,
  public.isms_imports, public.isms_import_findings
  to authenticated;

revoke execute on function public.isms_touch_updated_at() from anon, authenticated, public;
revoke execute on function public.is_org_member(uuid) from anon, public;
grant  execute on function public.is_org_member(uuid) to authenticated;
