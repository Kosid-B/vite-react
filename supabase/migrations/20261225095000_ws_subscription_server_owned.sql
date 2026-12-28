-- =====================================================
-- subscription เป็นของเซิร์ฟเวอร์ — client ที่ถือของเก่าเขียนทับไม่ได้
--
-- 🔴 บั๊กที่ปิด (Codex P1 บน PR #516 · 25 ธ.ค. 2569):
--    webhook การจ่ายเงินเขียน subscription ด้วย service role **โดยไม่ขยับ `data.rev`**
--    · `App.tsx` โหลด state จากคลาวด์ "เฉพาะตอนเปลี่ยน workspace" แล้วเซฟ snapshot ทั้งก้อนผ่าน `wsSave`
--    · `0040` ยอมรับ snapshot ที่ `rev` **เท่ากันหรือมากกว่า**
--    ⇒ แท็บ/เครื่องที่เปิดค้างไว้ตอนลูกค้าจ่ายเงิน พอแก้อะไรก็ตามครั้งถัดไป
--      จะ **ทับ subscription ที่เพิ่งเปิด และลบใบเสร็จทิ้ง** โดยไม่มีใครรู้
--    ⇒ ลูกค้าจ่ายเงินแล้วแพ็กหาย = ความเสียหายที่กู้คืนจากฝั่งเราไม่ได้เลย
--
-- 🔑 ทางแก้: ตัวนับที่ **เซิร์ฟเวอร์เท่านั้นที่เขียน** (`subscription.srvRev`)
--    · เซิร์ฟเวอร์เขียน subscription เมื่อไร → +1 ให้อัตโนมัติ
--    · ฝั่ง client ที่ส่ง srvRev เก่ากว่า → **คง subscription ของเซิร์ฟเวอร์ไว้** (ของอื่นในก้อนยังเซฟปกติ)
--
-- 🔴 ทำไมเป็น "trigger" ไม่ใช่แก้ใน `ws_save_state`:
--    `wsSave` มีทาง fallback `upsert` ตรง ๆ เมื่อ RPC หาย · และมี edge function 10 ตัวที่เขียนตารางนี้
--    ⇒ ด่านที่อยู่ใน RPC อย่างเดียว = มีทางอ้อมอยู่จริง · trigger ครอบทุกทางเขียนในที่เดียว
--    (บทเรียน ledger #36: ด่านที่มีสองที่ = พลาดที่เดียวก็หลุด)
--
-- 🔴 ทำไมไม่ใช้วิธี "ให้ webhook ขยับ rev ให้สูงไว้":
--    `wsSaveOk()` ถือ `'stale'` ว่า **สำเร็จ** และไม่โหลดใหม่ ⇒ งานที่ผู้ใช้เพิ่งพิมพ์จะหายเงียบ
--    ⇒ แย่กว่าบั๊กเดิม
--
-- ⚠️ ข้อจำกัดที่ยอมรับแล้ว (ต้องพูดให้ตรง):
--    แท็บ **อื่น** ที่ถือ srvRev เก่า แล้วแก้ subscription เอง (กดยกเลิก · เลือกแพ็ก) จะถูกคงของเซิร์ฟเวอร์ไว้
--    (แท็บที่เพิ่งจ่ายเงินไม่เข้าข่ายแล้ว — `verify-slip` ตอบ srvRev ที่ฐานเก็บจริงกลับไปให้)
--    ⇒ ผู้ใช้เห็นว่าสำเร็จแต่ไม่ถูกบันทึก · **ไม่ใช่พฤติกรรมใหม่** — วันนี้ `wsSaveOk()` ถือ `'stale'`
--      ว่าสำเร็จอยู่แล้ว ⇒ ทั้งก้อนถูกทิ้งเงียบได้อยู่ก่อนหน้านี้ · ด่านนี้ทิ้งแค่ช่อง subscription
--    🔴 ทางแก้ที่ถูกจริงคือให้ client โหลดใหม่เมื่อ srvRev ไม่ตรง (ต้องแก้ `wsSaveOk` + `App.tsx`)
--      ⇒ แยก PR · **ห้ามพูดว่าเรื่องนี้ปิดครบแล้ว**
--
-- ↩️ ย้อนกลับ: drop trigger trg_guard_ws_subscription on public.workspace_state;
-- =====================================================

create or replace function public.guard_workspace_subscription()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- 🔴 ต้องมี nullif: connection ที่ถูกใช้ซ้ำอาจถือค่า '' (สตริงว่าง) ไม่ใช่ NULL
  --    ⇒ ''::jsonb = error ⇒ การเขียน workspace_state ครั้งนั้นล้มทั้งก้อน
  --    ด่านที่ทำให้เซฟไม่ได้ แย่กว่าบั๊กที่ด่านนี้กัน
  v_role text := coalesce(
    (coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb) ->> 'role', '');
  v_old  bigint := 0;
  v_new  bigint := 0;
  v_txt  text;
begin
  -- อ่านตัวนับสองฝั่งแบบไม่เชื่อค่าที่ client ส่งมา (ส่ง "abc" มาต้องไม่ทำให้ทั้ง transaction ล้ม)
  -- 🔴 จำกัด 15 หลัก ไม่ใช่ "ตัวเลขกี่หลักก็ได้" (Codex P2 บน PR #524):
  --    '9223372036854775808' เป็นตัวเลขล้วน ผ่าน regex แบบเก่า แต่ **ล้น bigint**
  --    ⇒ cast ระเบิด ⇒ เขียน workspace_state ล้มทั้งก้อน · และถ้าเก็บค่าสูงสุดไว้ได้สำเร็จ
  --      ทุกการเขียนของ service_role จะล้มที่ `+1` ตลอดไป = การจ่ายเงินเปิดแพ็กไม่ได้อีกเลย
  --    15 หลัก (สูงสุด 999,999,999,999,999) เหลือที่ให้ +1 อีกมหาศาล · ของจริงขยับทีละ 1
  if tg_op = 'UPDATE' then
    v_txt := old.data -> 'subscription' ->> 'srvRev';
    if v_txt ~ '^[0-9]{1,15}$' then v_old := v_txt::bigint; end if;
  end if;
  v_txt := new.data -> 'subscription' ->> 'srvRev';
  if v_txt ~ '^[0-9]{1,15}$' then v_new := v_txt::bigint; end if;

  if v_role = 'service_role' then
    -- เซิร์ฟเวอร์เขียน subscription → ขยับตัวนับ (client ที่ถือของเก่าจะทับไม่ได้อีก)
    -- 🔴 ขยับเฉพาะตอน subscription "เปลี่ยนจริง" — ไม่ใช่ทุกครั้งที่ service_role เขียนตารางนี้
    --    ไม่งั้น edge function ที่เขียนเรื่องอื่นจะทำให้ตัวนับของทุกแท็บเก่าทันที
    --    ⇒ ผู้ใช้กดยกเลิก/เลือกแพ็กแล้วเห็นว่าสำเร็จ แต่ฐานไม่บันทึก ทั้งที่ไม่เกี่ยวกับการจ่ายเงินเลย
    if new.data ? 'subscription'
       and (tg_op = 'INSERT'
            or (new.data -> 'subscription') is distinct from (old.data -> 'subscription')) then
      new.data := jsonb_set(new.data, '{subscription,srvRev}',
                            to_jsonb(greatest(v_old, v_new) + 1), true);
    end if;
    return new;
  end if;

  -- ไม่ใช่เซิร์ฟเวอร์: ห้ามถอย subscription กลับไปรุ่นเก่า (ของอื่นในก้อนเซฟได้ตามปกติ)
  if tg_op = 'UPDATE' and v_old > v_new then
    new.data := jsonb_set(new.data, '{subscription}',
                          coalesce(old.data -> 'subscription', 'null'::jsonb), true);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_ws_subscription on public.workspace_state;
create trigger trg_guard_ws_subscription
  before insert or update of data on public.workspace_state
  for each row execute function public.guard_workspace_subscription();

-- ⚠️ ต้องเป็น BEFORE และต้องมาก่อน trg_sync_workspace_plan (AFTER) เสมอ
--    ไม่งั้น mirror `workspace_plan` จะถูกตั้งจากค่าที่ยังไม่ผ่านด่าน
