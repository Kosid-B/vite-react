// Supabase Edge Function: delete-account
// PDPA right-to-erasure — ผู้ใช้ลบ "บัญชีตัวเอง" (auth.users) ด้วย service role
// การลบ auth.users จะ cascade → workspaces, workspace_members, workspace_state, app_state
// (ทุกตารางผูก FK ...references auth.users(id) on delete cascade)
//
// ปลอดภัย: ลบได้เฉพาะบัญชีของผู้เรียกเอง (ระบุจาก JWT) — ลบคนอื่นไม่ได้
//
// Deploy:  supabase functions deploy delete-account   (verify_jwt = ค่า default = true)
// ใช้ env อัตโนมัติของ Edge Function: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !serviceKey) return json({ error: "missing_config" }, 500);

  // 1) ระบุตัวตนผู้เรียกจาก JWT (ลบได้เฉพาะบัญชีตัวเอง)
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: authErr } = await userClient.auth.getUser();
  if (authErr || !user) return json({ error: "unauthorized" }, 401);

  // 2) ลบบัญชีด้วย service role → cascade ลบข้อมูลที่ผูก FK ทั้งหมด
  const admin = createClient(url, serviceKey);
  const { error: delErr } = await admin.auth.admin.deleteUser(user.id);
  if (delErr) return json({ error: "delete_failed", detail: delErr.message }, 500);

  return json({ ok: true, deleted: user.id });
});
