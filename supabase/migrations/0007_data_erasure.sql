-- =====================================================
-- CJ Planner / CEO AI Thailand — สิทธิ์การลบข้อมูล (PDPA right-to-erasure)
-- ISO/IEC 27001:2022 control 8.10 (Information deletion), 7.14, 5.34
-- รันต่อจาก 0001–0006
--
-- ให้ "เจ้าของ" ลบเวิร์กสเปซของตัวเองได้ → cascade ลบ members + state ทั้งหมด
-- (workspace_members / workspace_state มี FK on delete cascade อยู่แล้วใน 0002)
-- ปิด PUBLIC execute ตามแนว 0006 (ตัด anon)
-- idempotent: create or replace + revoke/grant รันซ้ำได้
-- =====================================================

create or replace function public.delete_workspace(p_workspace uuid)
returns text language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  -- เฉพาะเจ้าของเวิร์กสเปซเท่านั้น (สมาชิก/แอดมินระบบ ลบผ่าน RPC นี้ไม่ได้)
  if not exists (
    select 1 from public.workspaces w
    where w.id = p_workspace and w.owner_id = auth.uid()
  ) then
    return 'forbidden';
  end if;

  -- ลบเวิร์กสเปซ → cascade: workspace_members, workspace_state
  delete from public.workspaces where id = p_workspace;
  return 'ok';
end;
$$;

revoke execute on function public.delete_workspace(uuid) from public;
grant  execute on function public.delete_workspace(uuid) to authenticated;

-- หมายเหตุ: การลบ "บัญชีผู้ใช้" (auth.users) ต้องทำด้วย service role (Edge Function/แอดมิน)
-- เพราะ client role แก้ schema auth ไม่ได้ — auth.users on delete cascade จะลบ workspaces/app_state ที่ผูกไว้
-- และประวัติแชท AI (Durable Object) ต้องล้างแยกผ่าน CeoAiAgent.clearHistory()
