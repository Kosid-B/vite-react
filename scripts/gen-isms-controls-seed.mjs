/**
 * สร้าง seed SQL ของ Annex A 93 controls จาก src/lib/iso27001-catalog.ts
 * เพื่อให้ catalog มี "แหล่งความจริงเดียว" ไม่แตกกันระหว่าง frontend กับฐานข้อมูล
 *
 * ⚠️ seed นี้เก็บเฉพาะ รหัส + ชื่อหัวข้อทางการ (สั้น) + ชื่อไทย + หมวด
 *    ไม่มีตัวบท/implementation guidance ของ ISO (ลิขสิทธิ์)
 *
 *   node scripts/gen-isms-controls-seed.mjs > supabase/migrations/0030_seed_iso27001_controls.sql
 */
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/lib/iso27001-catalog.ts', import.meta.url), 'utf8');

const block = src.match(/export const ANNEX_A_CONTROLS[^=]*=\s*\[([\s\S]*?)\n\];/);
if (!block) throw new Error('ไม่พบ ANNEX_A_CONTROLS ใน catalog');

const rowRe = /\{\s*id:\s*'([^']+)'\s*,\s*category:\s*(\d)\s*,\s*title:\s*'([^']*)'\s*,\s*titleTh:\s*'([^']*)'\s*(?:,\s*isNew:\s*(true|false)\s*)?\}/g;

const rows = [];
let m;
while ((m = rowRe.exec(block[1])) !== null) {
  rows.push({ id: m[1], category: Number(m[2]), en: m[3], th: m[4], isNew: m[5] === 'true' });
}

if (rows.length !== 93) {
  throw new Error(`คาดหวัง 93 controls แต่ parse ได้ ${rows.length} — ตรวจรูปแบบใน catalog`);
}
const counts = rows.reduce((a, r) => ((a[r.category] = (a[r.category] || 0) + 1), a), {});
const expect = { 5: 37, 6: 8, 7: 14, 8: 34 };
for (const [cat, n] of Object.entries(expect)) {
  if (counts[cat] !== n) throw new Error(`หมวด ${cat} ควรมี ${n} controls แต่ได้ ${counts[cat]}`);
}

// ISO/IEC 27001:2022 เพิ่ม control ใหม่ 11 ข้อพอดี (5.7, 5.23, 5.30, 7.4, 8.9–8.12, 8.16, 8.23, 8.28)
const newOnes = rows.filter(r => r.isNew).map(r => r.id);
if (newOnes.length !== 11) {
  throw new Error(`control ใหม่ต้องมี 11 ข้อ แต่ได้ ${newOnes.length}: ${newOnes.join(', ')}`);
}

const q = s => `'${String(s).replace(/'/g, "''")}'`;
const values = rows
  .map(r => `    (${q(r.id)}, ${q(r.en)}, ${q(r.th)}, ${r.category}::smallint, ${r.isNew})`)
  .join(',\n');

process.stdout.write(`-- 0030_seed_iso27001_controls.sql
-- ---------------------------------------------------------------------------
-- ⚠️ ไฟล์นี้ถูก GENERATE — อย่าแก้ด้วยมือ
--    แหล่งความจริง: src/lib/iso27001-catalog.ts
--    สร้างใหม่ด้วย: node scripts/gen-isms-controls-seed.mjs > supabase/migrations/0030_seed_iso27001_controls.sql
--
-- เก็บเฉพาะ รหัส + ชื่อหัวข้อทางการ + ชื่อไทย + หมวด (${rows.length} controls)
-- ไม่มีตัวบท/implementation guidance ของ ISO — ดู source_ref แล้วเปิดเล่มจริง
-- guidance_th เว้นว่างไว้ ให้เราเขียนเองภายหลัง
-- ---------------------------------------------------------------------------

insert into public.isms_standards (code, version, title)
values ('ISO/IEC 27001', '2022', 'Information security management systems — Requirements')
on conflict (code, version) do nothing;

insert into public.isms_controls (standard_id, code, title_en, title_th, category, is_new_2022, source_ref)
select s.id, v.code, v.title_en, v.title_th, v.category, v.is_new,
       'ISO/IEC 27002:2022 §' || v.code
from public.isms_standards s
cross join (values
${values}
) as v(code, title_en, title_th, category, is_new)
where s.code = 'ISO/IEC 27001' and s.version = '2022'
on conflict (standard_id, code) do update
set title_en    = excluded.title_en,
    title_th    = excluded.title_th,
    category    = excluded.category,
    is_new_2022 = excluded.is_new_2022,
    source_ref  = excluded.source_ref;
`);
