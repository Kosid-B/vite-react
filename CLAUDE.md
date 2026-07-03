# CLAUDE.md — CEO AI Thailand

คู่มือ context สำหรับ Claude Code / นักพัฒนา ที่เข้ามาทำงานต่อในโปรเจกต์นี้

## โปรเจกต์นี้คืออะไร

**CEO AI Thailand** — เว็บแอปแพลตฟอร์มช่วย "สร้างบริษัท AI อัตโนมัติ" สำหรับธุรกิจไทย
ของบริษัท **B. Training Consultant** (ระยอง) เป็นเครื่องมือวางแผนธุรกิจแบบ multi-workspace
ผู้ใช้ล็อกอิน สร้าง/สลับ workspace แล้วกรอกข้อมูลตามโมดูลต่างๆ โดยมี AI ที่ปรึกษาช่วยในแต่ละหน้า

- แบรนด์/บริษัท/ช่องทางชำระเงิน แก้ที่เดียว: [`src/config.ts`](src/config.ts)
- Admin email: `support@b-tctraining.com` (เห็นทุก workspace)

## Tech stack

- **Frontend**: React 18 + TypeScript + Vite 6 (SPA, ไม่มี router lib — สลับหน้าด้วย `activePage` state ใน [`src/App.tsx`](src/App.tsx))
- **Design system**: คอมโพเนนต์เองใน [`src/ds/`](src/ds/) (Button, Card, Chip, Badge, StatCard, PageHeader)
- **Backend / auth / DB**: Supabase (`@supabase/supabase-js`) — auth, workspaces, members, RLS, Edge Functions
- **AI Agent**: Cloudflare Worker + Durable Object (`agents` package) — chat แบบมี state
- **State/persist**: localStorage (key `cjux2`) + sync ขึ้น Supabase แบบ debounce เมื่อล็อกอิน

## สถาปัตยกรรม AI (สำคัญ)

มี AI 2 ทาง ฝั่ง UI ([`src/components/AiAssist.tsx`](src/components/AiAssist.tsx)) จะเรียกแบบ **agent-first + fallback**:

1. **Cloudflare Agent (หลัก)** — `askAgent()` ใน [`src/lib/agentClient.ts`](src/lib/agentClient.ts)
   ต่อ WebSocket ไป `/api/agent/CeoAiAgent/:id` → [`src/server.ts`](src/server.ts) route เข้า Durable Object
   [`src/agent/CeoAiAgent.ts`](src/agent/CeoAiAgent.ts) ซึ่งเรียก Anthropic API
   **ทำงานเฉพาะเมื่อ deploy บน Cloudflare Workers** (WebSocket same-origin)
2. **Supabase Edge Function `ai-assist` (fallback)** — ถ้าต่อ agent ไม่ได้ (เช่นรัน dev/ static host)
   `agentClient` จะจำว่า agent ใช้ไม่ได้ (`isAgentUnavailable()`) แล้ว fail เร็วเพื่อให้ fallback ทันที

ทั้งสองทางคืนรูปแบบเดียวกัน: `{ summary: string, suggestions: string[] }`
โมเดลที่ใช้: `claude-haiku-4-5-20251001`

## โครงสร้างไฟล์หลัก

```
src/
  App.tsx              # root — auth gate, workspace, routing ด้วย activePage, migrate() schema
  config.ts            # แบรนด์ / บริษัท / payment (แก้ที่เดียว)
  types.ts             # AppData + PageId (โมดูลทั้งหมด)
  data.ts              # DEFAULT_DATA
  pages/               # 1 ไฟล์ต่อ 1 โมดูล (Dashboard, JourneyMap, VRIO, ISO9001, ...)
  components/          # AiAssist, Sidebar, Auth, BadgeGenerator, CmdK, ...
  ds/                  # design system
  lib/                 # supabase.ts, workspaces.ts, agentClient.ts
  server.ts            # ⬅️ Cloudflare Worker entry (fetch → agent | assets)
  agent/CeoAiAgent.ts  # ⬅️ Durable Object AI agent
supabase/
  migrations/          # 0001..0005 (init, workspaces, members, billing_cron, admin)
  functions/           # ai-assist, ai-plan, generate-badge, promptpay-webhook, ...
```

การเพิ่มหน้าใหม่: เพิ่มค่าใน `PageId` ([types.ts](src/types.ts)) → สร้าง `pages/Xxx.tsx` → import + render ใน [App.tsx](src/App.tsx) → เพิ่มเมนูใน `Sidebar` และ context ใน `PAGE_INFO` ของ [AiAssist.tsx](src/components/AiAssist.tsx)

## คำสั่ง

```bash
npm run dev      # dev server (Vite) — AI จะใช้ Supabase fallback (ไม่มี Worker)
npm run build    # tsc -b && vite build  → dist/
npm run lint     # eslint
npx wrangler dev # รัน Worker+agent ในเครื่อง (ทดสอบ Cloudflare Agent จริง)
```

## Build / TypeScript — จุดที่ต้องระวัง

- **โค้ด Worker แยก tsconfig**: [`tsconfig.worker.json`](tsconfig.worker.json) (ใช้ `@cloudflare/workers-types`)
  ครอบ `src/server.ts` + `src/agent/` ส่วน [`tsconfig.app.json`](tsconfig.app.json) **exclude** ไฟล์พวกนี้
  (frontend กับ worker มี global types คนละชุด — ห้ามรวมกัน)
- **peer dependency**: `agents` ต้องการ `react@^19` แต่โปรเจกต์ใช้ react 18
  → `npm install` ต้องใส่ **`--legacy-peer-deps`** เสมอ (เราไม่ได้ใช้ React hooks ของ `agents`)
- **base path**: Vite `base` = `process.env.BASE_PATH || '/'` — บน Cloudflare Workers ใช้ `/`

## Deploy

Deploy บน **Cloudflare Workers** (Worker ตัวเดียวเสิร์ฟ static `dist/` + รัน agent ที่ `/api/agent/*`)
รายละเอียดครบใน [`DEPLOY.md`](DEPLOY.md). สรุป:

- Push `main` → GitHub Action [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) build + `wrangler deploy`
- GitHub secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- Worker secret (ตั้งครั้งเดียว): `npx wrangler secret put ANTHROPIC_API_KEY` — **อย่าใส่ใน `wrangler.jsonc` vars**
- Custom domain: `ceoaithailand.com` ผูกที่ Cloudflare dashboard → Workers → Custom Domain

## ความลับ (secrets)

- ไฟล์คีย์จริงถูกย้ายออกนอก repo แล้วไปที่ `C:\Users\Kosid\Documents\CEO-Ai-Thailand-secrets\`
  (ไม่เคยขึ้น git) — คีย์ยังไม่ได้ rotate
- `.gitignore` กันไฟล์คีย์ไว้แล้ว (`*key*.txt`, `RECOVERY-CODES*`, `*.pem`, `*.key`, `secrets*`, ฯลฯ)
- runtime keys อยู่ใน `.env` (gitignore แล้ว) — ดู `.env.example`

## สถานะปัจจุบัน (อัปเดต 2026-07-01)

- ✅ 18 โมดูลครบ, auth + workspaces + members + billing + admin, ISO 9001, Badge, Landing, CmdK
- ✅ Cloudflare AI Agent ต่อเข้า UI แล้ว (agent-first + Supabase fallback) — build + wrangler dry-run ผ่าน
- ✅ Deploy รวมเป็น Cloudflare Workers (ลบ workflow/vercel เก่าที่ซ้ำซ้อนออกแล้ว)
- ⚠️ ต้องตั้ง GitHub secrets + Cloudflare custom domain ก่อน deploy จริงครั้งแรก
- ⏳ `config.ts`: `taxId` ยังว่าง, เลขบัญชีมีหมายเหตุ "โปรดยืนยัน"
- ไฟล์รกใน root (โฟลเดอร์สกิล, SQL ซ้ำ, screenshots) ยังไม่ได้จัดระเบียบ
- ทำงานบน branch `claude/youtube-video-review-8147sf` (ยังไม่ merge เข้า main)
