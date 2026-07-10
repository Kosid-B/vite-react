-- 0029_isms_schema.sql
-- ---------------------------------------------------------------------------
-- AI ISMS — ยกโมดูล ISO/IEC 27001:2022 จาก AppData blob → ตารางจริง
--
-- ทำไม: blob เดียวไม่มี audit trail ต่อรายการ, แนบไฟล์หลักฐานไม่ได้, และ
-- ผู้ตรวจจาก Certification Body ขอดู "ใครเปลี่ยนสถานะ control นี้ เมื่อไร"
--
-- ⚠️ ลิขสิทธิ์ (ตัดสินใจ 2026-07-10): ตารางนี้ **ห้ามเก็บตัวบทของ ISO**
--    เก็บได้: รหัส control, ชื่อหัวข้อทางการ (สั้น), attributes, guidance ที่เราเขียนเอง
--    เก็บไม่ได้: requirement text / implementation guidance จากตัวเล่ม
--    ใช้ `source_ref` ชี้ให้ผู้ใช้เปิดเล่มจริงแทน
--
-- Tenancy: workspace_id + RLS ผ่าน public.is_member(uuid) (แบบเดียวกับ 0002/0003)
-- ตั้งชื่อ `isms_*` กันชนกับ schema ของ TIS Automate (0016)
-- ---------------------------------------------------------------------------

-- 0) trigger function ของโมดูลนี้เอง — self-contained โดยตั้งใจ
--    ห้ามพึ่ง public.update_updated_at() ซึ่งไม่มี migration ไหนสร้าง (NC-02)
--    `set search_path = ''` กัน search_path hijack (Supabase advisor: function_search_path_mutable)
--    now() อยู่ใน pg_catalog ซึ่ง Postgres ค้นก่อนเสมอ จึงยังทำงานได้
create or replace function public.isms_touch_updated_at()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1) enums
do $$ begin
  create type public.isms_control_type as enum ('preventive','detective','corrective');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.isms_cia as enum ('confidentiality','integrity','availability');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.isms_risk_treatment as enum ('modify','retain','avoid','share');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.isms_risk_status as enum ('open','in_progress','closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.isms_soa_status as enum ('implemented','partial','gap','excluded');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.isms_classification as enum ('public','internal','confidential','restricted');
exception when duplicate_object then null; end $$;

-- 2) แคตตาล็อกมาตรฐาน (ใช้ร่วมทุก workspace · ไม่มี workspace_id)
create table if not exists public.isms_standards (
  id         uuid primary key default gen_random_uuid(),
  code       text not null,                    -- 'ISO/IEC 27001'
  version    text not null,                    -- '2022'
  title      text not null,
  created_at timestamptz not null default now(),
  unique (code, version)
);

create table if not exists public.isms_controls (
  id            uuid primary key default gen_random_uuid(),
  standard_id   uuid not null references public.isms_standards(id) on delete cascade,
  code          text not null,                 -- '8.13'
  title_en      text not null,                 -- ชื่อหัวข้อทางการ (สั้น — ไม่ใช่ตัวบท)
  title_th      text not null,
  category      smallint not null check (category between 5 and 8),
  is_new_2022   boolean not null default false,
  control_types public.isms_control_type[] not null default '{}',
  properties    public.isms_cia[] not null default '{}',
  guidance_th   text,                          -- ⚠ เขียนเอง 100% ห้ามคัดลอกจากเล่ม
  source_ref    text,                          -- 'ISO/IEC 27002:2022 §8.13' → ให้ไปเปิดเล่มจริง
  created_at    timestamptz not null default now(),
  unique (standard_id, code)
);

-- 3) ทรัพย์สินสารสนเทศ (control 5.9)
create table if not exists public.isms_assets (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  name           text not null,
  kind           text not null,                -- database / object / endpoint / backup / removable …
  classification public.isms_classification not null default 'internal',
  contains_pii   boolean not null default false,
  owner_name     text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- 4) ความเสี่ยง (ISO 27005 + ข้อ 6.1.2 / 6.1.3 / 8.3)
create table if not exists public.isms_risks (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  ref           text not null,                 -- 'R1'
  asset_id      uuid references public.isms_assets(id) on delete set null,
  threat        text not null,
  vulnerability text not null default '',
  affects       public.isms_cia[] not null default '{}',
  likelihood    smallint not null check (likelihood  between 1 and 3),
  consequence   smallint not null check (consequence between 1 and 3),
  -- คำนวณเสมอ — กัน drift ระหว่าง L×C กับค่าที่เก็บไว้
  level         smallint generated always as (likelihood * consequence) stored,
  treatment     public.isms_risk_treatment not null default 'modify',
  owner_name    text not null default '',      -- ข้อ 6.1.3 f — เจ้าของความเสี่ยง
  residual_likelihood  smallint check (residual_likelihood  between 1 and 3),
  residual_consequence smallint check (residual_consequence between 1 and 3),
  accepted_by   uuid references auth.users(id) on delete set null,   -- ข้อ 8.3
  accepted_at   timestamptz,
  status        public.isms_risk_status not null default 'open',
  note          text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, ref),
  -- ยอมรับความเสี่ยงได้ก็ต่อเมื่อบันทึกความเสี่ยงคงเหลือแล้ว (ข้อ 8.3)
  constraint isms_risks_accept_needs_residual check (
    accepted_by is null
    or (residual_likelihood is not null and residual_consequence is not null)
  )
);

-- 5) risk ↔ control เป็น many-to-many (1 ความเสี่ยงใช้ได้หลายมาตรการ และกลับกัน)
create table if not exists public.isms_risk_controls (
  risk_id       uuid not null references public.isms_risks(id)   on delete cascade,
  control_id    uuid not null references public.isms_controls(id) on delete restrict,
  justification text not null default '',      -- ข้อ 6.1.3 d
  primary key (risk_id, control_id)
);

-- 6) Statement of Applicability (ข้อ 6.1.3 d) — เอกสารบังคับ
create table if not exists public.isms_soa (
  workspace_id  uuid not null references public.workspaces(id)   on delete cascade,
  control_id    uuid not null references public.isms_controls(id) on delete restrict,
  applicable    boolean not null default true,
  status        public.isms_soa_status not null default 'gap',
  justification text not null default '',      -- บังคับโดยมาตรฐาน (เหตุผลที่ใช้/ไม่ใช้)
  evidence      text not null default '',
  owner_name    text not null default '',
  -- ค่าที่ระบบ/AI ตัดสินให้ ต้องมีมนุษย์ยืนยันก่อนถือเป็นหลักฐานสมบูรณ์
  ai_generated  boolean not null default false,
  approved_by   uuid references auth.users(id) on delete set null,
  approved_at   timestamptz,
  evidence_refs text[] not null default '{}',  -- query/log ที่ใช้ตัดสิน — ผู้ตรวจตรวจซ้ำได้
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (workspace_id, control_id),
  -- ห้ามทำเครื่องหมาย "ไม่นำไปใช้" โดยไม่ให้เหตุผล (ข้อ 6.1.3 d บังคับ)
  constraint isms_soa_excluded_needs_reason check (
    status <> 'excluded' or length(btrim(justification)) > 0
  )
);

-- 7) indexes
create index if not exists isms_assets_ws_idx on public.isms_assets (workspace_id);
create index if not exists isms_risks_ws_status_idx on public.isms_risks (workspace_id, status);
create index if not exists isms_soa_ws_status_idx on public.isms_soa (workspace_id, status);
create index if not exists isms_controls_standard_idx on public.isms_controls (standard_id, category);
create index if not exists isms_risk_controls_control_idx on public.isms_risk_controls (control_id);

-- 8) triggers
drop trigger if exists isms_assets_touch on public.isms_assets;
create trigger isms_assets_touch before update on public.isms_assets
  for each row execute function public.isms_touch_updated_at();

drop trigger if exists isms_risks_touch on public.isms_risks;
create trigger isms_risks_touch before update on public.isms_risks
  for each row execute function public.isms_touch_updated_at();

drop trigger if exists isms_soa_touch on public.isms_soa;
create trigger isms_soa_touch before update on public.isms_soa
  for each row execute function public.isms_touch_updated_at();

-- 9) RLS — เปิดทุกตาราง ไม่มีข้อยกเว้น
alter table public.isms_standards     enable row level security;
alter table public.isms_controls      enable row level security;
alter table public.isms_assets        enable row level security;
alter table public.isms_risks         enable row level security;
alter table public.isms_risk_controls enable row level security;
alter table public.isms_soa           enable row level security;

-- แคตตาล็อก: authenticated อ่านได้อย่างเดียว · เขียนผ่าน service_role เท่านั้น (ไม่มี policy เขียน)
drop policy if exists isms_standards_read on public.isms_standards;
create policy isms_standards_read on public.isms_standards
  for select to authenticated using (true);

drop policy if exists isms_controls_read on public.isms_controls;
create policy isms_controls_read on public.isms_controls
  for select to authenticated using (true);

-- ข้อมูลของผู้เช่า: เห็นเฉพาะ workspace ที่ตนเป็นสมาชิก
drop policy if exists isms_assets_member on public.isms_assets;
create policy isms_assets_member on public.isms_assets
  for all to authenticated
  using (public.is_member(workspace_id)) with check (public.is_member(workspace_id));

drop policy if exists isms_risks_member on public.isms_risks;
create policy isms_risks_member on public.isms_risks
  for all to authenticated
  using (public.is_member(workspace_id)) with check (public.is_member(workspace_id));

drop policy if exists isms_soa_member on public.isms_soa;
create policy isms_soa_member on public.isms_soa
  for all to authenticated
  using (public.is_member(workspace_id)) with check (public.is_member(workspace_id));

-- risk_controls ไม่มี workspace_id โดยตั้งใจ — คุมผ่าน risk แม่
-- (ถ้าไม่มี policy นี้ ตารางจะถูกล็อกทั้งใบ และแอปใช้งานไม่ได้)
drop policy if exists isms_risk_controls_member on public.isms_risk_controls;
create policy isms_risk_controls_member on public.isms_risk_controls
  for all to authenticated
  using (
    exists (select 1 from public.isms_risks r
            where r.id = risk_id and public.is_member(r.workspace_id))
  )
  with check (
    exists (select 1 from public.isms_risks r
            where r.id = risk_id and public.is_member(r.workspace_id))
  );

-- 10) สิทธิ์ระดับตาราง
--     บทเรียน R13: revoke จาก public อย่างเดียวไม่พอ ต้อง revoke จาก anon ตรง ๆ ด้วย
revoke all on public.isms_standards, public.isms_controls, public.isms_assets,
              public.isms_risks, public.isms_risk_controls, public.isms_soa
       from anon, public;

-- ‼️ Supabase ตั้ง `alter default privileges ... grant all on tables to authenticated` ไว้
--    ถ้าไม่ revoke ตรง ๆ role `authenticated` จะ INSERT/UPDATE/DELETE แคตตาล็อกได้ที่ชั้น
--    table privilege (RLS ยังกันอยู่เพราะไม่มี policy เขียน — แต่เราไม่พึ่ง control ชั้นเดียว)
revoke insert, update, delete, truncate
  on public.isms_standards, public.isms_controls
  from authenticated;

grant select on public.isms_standards, public.isms_controls to authenticated;
grant select, insert, update, delete
  on public.isms_assets, public.isms_risks, public.isms_risk_controls, public.isms_soa
  to authenticated;

-- trigger function ไม่ควรถูกเรียกตรงจาก client
revoke execute on function public.isms_touch_updated_at() from anon, authenticated, public;
