// delete-account — ลบบัญชีผู้ใช้ (auth.users) ถาวรด้วย service role
// verify_jwt = true: ผู้ใช้ลบได้เฉพาะบัญชีตัวเอง (อ่าน user จาก JWT เท่านั้น)
// ขั้นตอน: **หยุดการตัดเงินที่ Stripe ก่อน** → ลบ workspaces ที่เป็น owner (FK cascade) → ลบ auth.users
//
// 🔴 ทำไมต้องหยุดที่ Stripe ก่อน (Codex P1 · 25 ธ.ค. 2569):
//    `stripe-create-checkout` สร้างเซสชัน `mode:"subscription"` ⇒ Stripe ตัดเงินเองทุกงวด
//    ลบ workspace ทิ้ง = `providerSubscriptionId` หายไปพร้อมกัน และเจ้าของล็อกอินไม่ได้อีก
//    ⇒ **เงินถูกตัดต่อไปโดยไม่มีใครยกเลิกได้** — ความเสียหายที่ย้อนกลับเองไม่ได้
// 🔒 fail-closed: ยกเลิกที่ Stripe ไม่สำเร็จ = **ไม่ลบบัญชี** แล้วบอกตรง ๆ
//    (ลบไปก่อนแล้วค่อยแก้ทีหลัง = ไม่มี "ทีหลัง")
// ⚠️ ที่นี่ยกเลิก **ทันที** ไม่ใช่สิ้นรอบ ต่างจากปุ่ม "ยกเลิกแพ็ก" — เพราะบัญชีกำลังจะหายไป
//    การเก็บเงินต่อจนสิ้นรอบทั้งที่เข้าใช้ไม่ได้แล้ว = เก็บเงินค่าของที่ไม่ได้ส่งมอบ
import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...cors },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
  const admin = createClient(url, serviceKey);

  // ระบุตัวตนจาก JWT ของผู้เรียกเท่านั้น — ห้ามรับ user id จาก body
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData, error: authErr } = await admin.auth.getUser(jwt);
  if (authErr || !userData?.user) return json({ error: "unauthorized" }, 401);
  const uid = userData.user.id;

  // 0) หยุดการตัดเงินของทุก workspace ที่ user เป็นเจ้าของ ก่อนแตะข้อมูลใด ๆ
  const owned = await admin.from("workspaces").select("id").eq("owner_id", uid);
  if (owned.error) return json({ error: "workspace_read_failed: " + owned.error.message }, 500);
  const ids = (owned.data ?? []).map((w: { id: string }) => w.id);
  if (ids.length) {
    const states = await admin.from("workspace_state").select("workspace_id, data").in("workspace_id", ids);
    if (states.error) return json({ error: "state_read_failed: " + states.error.message }, 500);
    for (const row of states.data ?? []) {
      const sub = (((row.data ?? {}) as Record<string, unknown>).subscription ?? {}) as Record<string, unknown>;
      const subId = typeof sub.providerSubscriptionId === "string" ? sub.providerSubscriptionId : "";
      if (!subId) continue;
      if (!STRIPE_SECRET_KEY) return json({ error: "stripe_not_configured" }, 503);
      const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: "2025-02-24.acacia" });
      try {
        // 🔴 ค่านี้อยู่ใน workspace_state ที่สมาชิกเขียนเองได้ (ledger #134)
        //    ⇒ ต้องพิสูจน์ว่า subscription นั้นเป็นของ workspace นี้จริง ก่อนสั่งยกเลิก
        const live = await stripe.subscriptions.retrieve(subId);
        const owner = ((live.metadata ?? {}) as Record<string, string>).workspace_id ?? "";
        if (owner !== row.workspace_id) return json({ error: "subscription_owner_mismatch" }, 403);
        await stripe.subscriptions.cancel(subId);
      } catch (e) {
        const msg = String((e as Error).message ?? "");
        // หาไม่เจอ/ยกเลิกไปแล้ว = ไม่มีอะไรให้หยุด ⇒ ไปต่อได้
        if (!/No such subscription|resource_missing|already canceled/i.test(msg)) {
          return json({ error: "stripe_cancel_failed", detail: msg.slice(0, 300) }, 502);
        }
      }
    }
  }

  // 1) ลบ workspaces ที่ user เป็นเจ้าของ — cascade ลบ state/members/storefront/rfqs/orders
  const { error: wsErr } = await admin.from("workspaces").delete().eq("owner_id", uid);
  if (wsErr) return json({ error: "workspace_delete_failed: " + wsErr.message }, 500);

  // 2) ลบ membership ที่เหลือ (workspace ของคนอื่น)
  await admin.from("workspace_members").delete().eq("user_id", uid);

  // 3) ลบข้อมูล legacy per-user
  await admin.from("app_state").delete().eq("user_id", uid);

  // 4) ลบบัญชี auth.users
  const { error: delErr } = await admin.auth.admin.deleteUser(uid);
  if (delErr) return json({ error: "account_delete_failed: " + delErr.message }, 500);

  return json({ ok: true });
});
