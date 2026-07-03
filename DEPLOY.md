# Deploy ขึ้น Production

แอปนี้ deploy บน **Cloudflare Workers** — Worker ตัวเดียวทำ 2 หน้าที่:

1. เสิร์ฟเว็บ Vite (static assets จาก `dist/`) — ตั้งค่าใน [`wrangler.jsonc`](wrangler.jsonc) (`assets.directory`)
2. รัน **AI Agent** (`CeoAiAgent` — Durable Object) ที่ `/api/agent/*` ผ่าน WebSocket ([`src/server.ts`](src/server.ts))

> ทำไมต้อง Cloudflare Workers: AI Agent ใช้ Durable Object + WebSocket จึงต้องรันบน Worker
> ไม่ใช่ static host ธรรมดา (GitHub Pages/Netlify รันไม่ได้)
> ฝั่ง UI ([`src/components/AiAssist.tsx`](src/components/AiAssist.tsx)) จะลอง Cloudflare Agent ก่อน
> ถ้าเชื่อมไม่ได้จะ **fallback ไป Supabase Edge Function `ai-assist`** อัตโนมัติ

## Deploy อัตโนมัติ (แนะนำ)

Push เข้า branch `main` → GitHub Action ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)) จะ build + `wrangler deploy` ให้

**ตั้ง secrets ครั้งเดียว** ที่ repo → **Settings → Secrets and variables → Actions**:

| Secret | ค่า |
|---|---|
| `CLOUDFLARE_API_TOKEN` | API token ที่มีสิทธิ์ Edit Workers |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID จาก Cloudflare dashboard |
| `VITE_SUPABASE_URL` | `https://xxxx.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | `eyJhbGci...` (public anon key — ปลอดภัยที่จะฝังใน frontend, ความปลอดภัยจริงอยู่ที่ RLS) |

## Deploy เอง (จากเครื่อง)

```bash
npm run build                          # Vite → dist/
npx wrangler secret put ANTHROPIC_API_KEY   # ใส่ sk-ant-... (ตั้งครั้งเดียว, เก็บเป็น secret ไม่ใช่ var)
npx wrangler deploy                    # deploy Worker + assets
```

> `ANTHROPIC_API_KEY` ตั้งเป็น **Worker secret** เท่านั้น — อย่าใส่ใน `wrangler.jsonc` (`vars`) เพราะจะกลายเป็น plaintext ใน repo

## Custom domain (ceoaithailand.com)

ที่ Cloudflare dashboard → **Workers & Pages → (worker นี้) → Settings → Domains & Routes → Add Custom Domain**
ใส่ `ceoaithailand.com` (โดเมนต้องอยู่ใน Cloudflare zone เดียวกัน)

## Backend (Supabase) — auth, ฐานข้อมูล, fallback AI

Supabase ยังใช้อยู่สำหรับ **auth + workspaces + ฐานข้อมูล** และเป็น **fallback ของ AI**:

1. รัน SQL ทั้งหมดใน [`supabase/migrations/`](supabase/migrations/) (0001 → 0005) ตามลำดับ
2. Deploy Edge Functions:
   ```bash
   supabase functions deploy ai-assist
   supabase functions deploy ai-plan
   supabase functions deploy promptpay-webhook --no-verify-jwt
   supabase secrets set ANTHROPIC_API_KEY=sk-ant-... WEBHOOK_SECRET=...
   ```
3. ที่ **Authentication → URL Configuration** เพิ่ม `https://ceoaithailand.com`
   เข้า Site URL / Redirect URLs (จำเป็นสำหรับ Magic Link / ยืนยันอีเมล)
