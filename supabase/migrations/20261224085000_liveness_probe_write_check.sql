-- ───────────────────────────────────────────────────────────────────────────
-- ด่านเฝ้า "ฐานยังรับเขียนอยู่ไหม" (ledger #126)
--
-- 🔴 ปัญหาที่แก้: 22–24 ธ.ค. 2569 ฐาน production ถูก pause ~33 ชั่วโมง
--    โดยไม่มีใครรู้ · ด่านทุกตัวในรีโปตรวจ "โค้ด" ไม่มีตัวไหนตรวจ
--    "สถานะตอนรันของฐาน" ⇒ เลข 0 กับ ท่อตาย หน้าตาเหมือนกันสนิท
--
-- 🔴 ทำไมต้องมีตารางของตัวเอง ไม่ใช้ rpc ที่มีอยู่:
--    `track_landing` / `track_quickcheck` / `track_client_error` เป็น anon เขียนได้ก็จริง
--    แต่ทุกตัวเขียนลง "ตารางวิเคราะห์" ⇒ การ probe จะใส่แถวปลอมเข้าไปตลอดกาล
--    ซึ่งเป็นความผิดชุดเดียวกับที่เพิ่งแก้ไปวันนี้ (ledger #125 · ตัวเลขตัวอย่างขึ้น DB)
--
-- 🔑 ตารางนี้ **โตไม่ได้** — บังคับ 1 แถวด้วย primary key boolean + CHECK (id)
--    ⇒ probe กี่ครั้งก็ไม่กินพื้นที่ และไม่มีอะไรให้ตีความผิดภายหลัง
-- ───────────────────────────────────────────────────────────────────────────

create table if not exists public.liveness_probe (
  id            boolean primary key default true,
  last_write_at timestamptz not null default now(),
  writes        bigint      not null default 0,
  constraint liveness_probe_single_row check (id)
);

insert into public.liveness_probe (id) values (true) on conflict (id) do nothing;

-- ปิดสนิทเหมือนตาราง tracking ตัวอื่น — เข้าได้ทาง rpc เท่านั้น
alter table public.liveness_probe enable row level security;
revoke all on public.liveness_probe from anon, authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- rpc: เขียนจริงทุกครั้ง แล้วคืนเวลาที่เขียน
--
-- 🔴 **ต้องเขียนจริงทุกครั้ง ห้ามหน่วง** — ถ้าเขียนบ้างไม่เขียนบ้าง
--    ผู้เรียกจะแยกไม่ออกว่า "เขียนสำเร็จ" หรือ "อ่านค่าเก่ามาได้"
--    ซึ่งทำให้ฐานที่อ่านได้แต่เขียนไม่ได้ ถูกรายงานว่าปกติ
--    (ปลอดภัยเพราะตารางมีแถวเดียว · หนักน้อยกว่า track_landing ที่ anon เรียกได้อยู่แล้ว)
-- ───────────────────────────────────────────────────────────────────────────
create or replace function public.probe_db_write()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare v_at timestamptz;
begin
  update public.liveness_probe
     set last_write_at = now(), writes = writes + 1
   where id
   returning last_write_at into v_at;
  return v_at;
end;
$$;

revoke all on function public.probe_db_write() from public;
grant execute on function public.probe_db_write() to anon, authenticated, service_role;

comment on function public.probe_db_write() is
  'ด่านเฝ้าว่าฐานยังรับเขียนอยู่ไหม — เขียน 1 แถวเดิมซ้ำ คืน timestamp ของการเขียนนั้น (ledger #126)';
