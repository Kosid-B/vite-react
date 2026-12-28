import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * ล็อกว่า "ด่านที่รันในเครื่อง" = "ด่านที่ CI รันจริง"
 *
 * ที่มา (LESSONS-LEDGER #36): CI แดงติดกัน 54 รอบ 3 วัน (#869→#922)
 * เพราะผมรัน `typecheck` + `vitest` ในเครื่องแล้วบอกผู้ใช้ว่า "เทสต์ผ่าน 2,197 ตัว"
 * แต่ **ไม่เคยรัน `npm run lint` เลยสักครั้ง** ทั้งที่ CI รันเป็นขั้นที่ 2
 * ⇒ ตรงกับ skill `shipped-not-written`: "เครื่องมือที่ตรวจ = ตัวที่ใช้จริงไหม"
 *
 * เทสต์นี้อ่าน ci.yml **ตัวจริง** แล้วบังคับว่า **ทุกคำสั่ง** ที่ CI รัน
 * ต้องอยู่ใน `npm run ci` ของ package.json ด้วย (ไม่ใช่เฉพาะขั้นที่ขึ้นต้นด้วย `npm run`
 * — ข้อจำกัดเดิมที่ทำให้ขั้น `node --test` ของ PR #505 เดินผ่าน · ledger #127)
 * ⇒ ใครเพิ่มขั้นใหม่เข้า CI แล้วไม่ใส่ใน `npm run ci` = เทสต์แดงทันที
 *   (ไม่ใช่ "รอให้ CI แดงแล้วค่อยรู้" ซึ่งเป็นสิ่งที่ทำให้พลาดรอบนี้)
 */

/**
 * ⚠️ **ขอบเขตของด่านนี้ — เขียนไว้เพราะรอบหน้าจะอ่านแล้วเชื่อ (ledger #41)**
 *
 * `runCommandsIn` / `shellCommands` เป็น **ตัวอ่านโดยประมาณ ไม่ใช่ YAML/shell parser จริง**
 * 24 ธ.ค. 2569 Codex ไล่หาเคสขอบบน PR #510 ได้ **8 ข้อติดกัน** และทุกข้อถูก:
 *   ฟ้องเกิน 6 ข้อ (`- run: |` กลืนคีย์พี่น้อง · `>-` folded · อัญประกาศ · คอมเมนต์ YAML/เชลล์ ·
 *   ตัวคั่นในอัญประกาศ · คำสั่งดิบที่มีทั้งสองฝั่ง) · **ปล่อยผ่าน 2 ข้อ** (ยุบช่องว่างในอัญประกาศ · ท่อ/background)
 *
 * 🔴 เส้นที่ถืออยู่: **ของที่ทำให้ด่าน "ปล่อยผ่าน" ต้องแก้เสมอ** (ด่านที่ไม่ทำงาน แย่กว่าไม่มีด่าน)
 *    ส่วนเคสขอบที่ทำให้ "ฟ้องเกิน" แก้เท่าที่เจอ — ถ้าเจอรูปแบบใหม่ ให้แก้ตัวอ่าน **ห้ามแก้ด้วยการ
 *    เติม allowlist หรือปิดเทสต์** และห้ามอ่านด่านนี้ว่า "ครอบคลุมทุกไวยากรณ์ของ YAML/เชลล์"
 */
const root = resolve(__dirname, '../../..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
};
const ciYml = readFileSync(resolve(root, '.github/workflows/ci.yml'), 'utf8');
/** 🔴 workflow ที่ "ขึ้น production จริง" — ต้องถูกเฝ้าด้วย ไม่ใช่แค่ ci.yml
 *  เดิม deploy รันแค่ `npm run build` ⇒ ของที่ lint ไม่ผ่านขึ้น production ได้
 *  ทำให้ CI แดง 54 รอบโดยไม่มีอาการ (ledger #36–37) — เจ้าของสั่งปิดช่อง 22 ส.ค. 2569 */
const deployYml = readFileSync(resolve(root, '.github/workflows/cloudflare-deploy.yml'), 'utf8');
/** 🔴 เพิ่ม 20 พ.ย. 2569 — workflow ที่ deploy Edge Function ขึ้น production เช่นกัน (ledger #87)
 *  ของที่ขึ้น production ทุกเส้นทางต้องผ่านด่านเดียวกัน ไม่ใช่เฉพาะเส้นที่เราจำได้ */
const fnDeployYml = readFileSync(resolve(root, '.github/workflows/supabase-functions-deploy.yml'), 'utf8');

/* ═══════════════════════════════════════════════════════════════════════════
 * ด่าน MAINLINE — ชื่อ branch ถูกเขียนไว้ใน workflow หลายไฟล์ ⇒ ไหลห่างกันได้เงียบ ๆ
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 เกิดจริง 11 ธ.ค. 2569: ย้าย `ci.yml` + `cloudflare-deploy.yml` ไป release branch
 *    เมื่อ 8 ธ.ค. แต่ **ลืมอีก 3 ไฟล์** ⇒ ผลที่วัดได้:
 *      · `supabase-functions-deploy.yml` ไม่ยิงเลยตั้งแต่ 26 พ.ย. ⇒ แก้ edge function
 *        บน release branch แล้ว **ไม่ขึ้น production อย่างเงียบ ๆ**
 *      · `deploy.yml` (GitHub Pages) ยิงจริง **3 ครั้งเมื่อ 8 ธ.ค. จาก `main`**
 *        ⇒ publish ผลิตภัณฑ์อื่นทุกครั้งที่สายนั้น push
 *    ⇒ ราก: **ชื่อ branch เป็นสตริงซ้ำใน 5 ไฟล์ ไม่มีใครเทียบให้** (ตระกูลเดียวกับ ledger #36)
 * ⚠️ ด่านนี้คุมได้แค่ไฟล์ในรีโป — default branch และค่าตั้งใน GitHub อยู่นอกรีโป
 *    (เซสชันคลาวด์แก้ไม่ได้ · PATCH repo settings = 403 ผ่าน proxy)
 */
const MAINLINE = 'release/ceo-action-review-20261204';

/** workflow ที่ "ปล่อยของ" หรือ "เป็นด่าน" ⇒ ต้องชี้ mainline เท่านั้น */
const MAINLINE_WORKFLOWS = [
  'ci.yml',
  'cloudflare-deploy.yml',
  'supabase-functions-deploy.yml',
] as const;

/** ตัดคอมเมนต์ของ YAML ออก — เอกสารพูดถึง `main` ได้ แต่ trigger ห้าม */
const yamlCode = (s: string) => s.replace(/(^|\s)#[^\n]*/g, '$1');

const readWf = (f: string) => readFileSync(resolve(root, '.github/workflows', f), 'utf8');

describe('MAINLINE — ทุก workflow ต้องชี้ branch เดียวกัน', () => {
  it('workflow ที่ปล่อยของ/เป็นด่าน ชี้ mainline จริง', () => {
    for (const f of MAINLINE_WORKFLOWS) {
      const code = yamlCode(readWf(f));
      expect(code, `${f} ต้องมี ${MAINLINE} ใน trigger`).toContain(MAINLINE);
    }
  });

  it('🔴 ห้าม workflow ไหน "ปล่อยของ" จาก `main` — branch นั้นถือผลิตภัณฑ์อื่น', () => {
    const deployers = ['cloudflare-deploy.yml', 'supabase-functions-deploy.yml', 'deploy.yml'] as const;
    for (const f of deployers) {
      const code = yamlCode(readWf(f));
      const push = code.match(/push:\s*\n(?:\s+\w[^\n]*\n)*/)?.[0] ?? '';
      expect(push, `${f} ห้าม deploy จาก main`).not.toMatch(/branches:.*\bmain\b/);
    }
  });

  /** 🔁 **แก้ 24 ธ.ค. 2569 — ข้อนี้เคยบังคับให้มี `main` อยู่ใน trigger** (ledger #127)
   *  เหตุผลเดิม ("สแกนไม่ได้ปล่อยของ ⇒ สแกนมากกว่าดีกว่า") ฟังดูถูก แต่ **วัดแล้วว่าไม่เกิดขึ้นจริง**:
   *  GitHub อ่าน workflow จาก branch ที่เกิดเหตุการณ์ · `main` มี workflow ไฟล์เดียวคือ `deploy.yml`
   *  ⇒ run ล่าสุดของ security-scan บน branch `main` = **1 ธ.ค. 2569** ทั้งที่ main ขยับเมื่อ 15 ธ.ค.
   *  ⇒ บรรทัดนั้นไม่ได้สแกนอะไรเลย มันแค่ทำให้เราคิดว่าสแกนอยู่ — อันตรายกว่าไม่มี
   *  ตอนนี้ข้อนี้บังคับสิ่งที่ **ทำได้จริง**: สแกน mainline ทุก push + สแกนทุก PR */
  it('ด่านความปลอดภัยสแกน mainline ทุก push และสแกนทุก PR', () => {
    const code = yamlCode(readWf('security-scan.yml'));
    expect(code).toMatch(new RegExp(`branches:\\s*\\[${MAINLINE.replace(/\//g, '\\/')}\\]`));
    expect(code).toMatch(/pull_request:/);
  });

  /** 🔴 ผลข้างเคียงที่ต้องพูดให้ตรง ไม่ใช่ซ่อน: PR ที่ยิงเข้า `main` **ไม่ถูกสแกนโดยเรา**
   *  เพราะ merge ref อิง `main` ซึ่งไม่มีไฟล์นี้ (วัดจริงจาก PR #503/#504 ที่มีแต่ GitGuardian)
   *  ⇒ ความคุ้มกันที่เหลือบน `main` = GitHub App เท่านั้น ไม่ใช่ workflow ของเรา */
  it('เอกสารในไฟล์ต้องบอกข้อจำกัดนี้ไว้ (ledger #41 — ประโยคต้องอยู่ในไฟล์ ไม่ใช่แค่ในเทสต์)', () => {
    expect(readWf('security-scan.yml')).toContain('ไฟล์เดียวคือ `deploy.yml`');
  });

  /** 🔁 **ชื่อข้อนี้เคยเป็น "Pages ต้องไม่ auto-deploy" ซึ่งอ่านว่าเป็นจริงทั้งรีโป — ผิด** (ledger #127)
   *  ไฟล์ **ฉบับบน mainline** ไม่ auto-deploy จริง · แต่ `main` ถือสำเนาของตัวเองที่ยังมี
   *  `push: branches: [main]` ⇒ Pages **ยัง publish สายโค้ดอื่น** (รันจริง 15 ธ.ค. 2569 · success)
   *  ⇒ ด่านในรีโปคุมได้แค่ฉบับบน mainline · ฉบับบน `main` อยู่นอกมือเรา (เจ้าของเท่านั้นที่แก้ได้) */
  it('ฉบับบน mainline ของ GitHub Pages (legacy) ต้องไม่ auto-deploy — สั่งเองเท่านั้น', () => {
    const code = yamlCode(readWf('deploy.yml'));
    expect(code).not.toMatch(/push:/);
    expect(code).toMatch(/workflow_dispatch:/);
  });
});

/** ทุกเส้นทางที่ "ขึ้น production จริง" — เพิ่มเส้นใหม่ต้องมาต่อที่นี่ */
const PROD_DEPLOYS: ReadonlyArray<readonly [string, string]> = [
  ['cloudflare-deploy.yml', deployYml],
  ['supabase-functions-deploy.yml', fnDeployYml],
];

/** ตัดคอมเมนต์ YAML ออกก่อนตรวจ — ไม่งั้นคำที่เราเขียน "อธิบาย" ในคอมเมนต์
 *  จะถูกนับเป็นขั้นจริง (เจอจริงตอนเขียนเทสต์นี้: คอมเมนต์พูดถึง `npm run build`
 *  แล้วทำให้การตรวจ "lint มาก่อน build ไหม" อ่านตำแหน่งผิด) */
function stripComments(yml: string): string {
  return yml.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
}

/** ดึง **คำสั่งเชลล์ทุกตัว** ที่ workflow สั่งจริง — ไม่ใช่เฉพาะที่ขึ้นต้นด้วย `npm run`
 *
 * 🔴 ledger #127 — ด่านเดิมอ่านด้วย /npm run (\w+)/ อย่างเดียว ⇒ ขั้นที่สั่ง
 *    `node --test …` · `npx …` · `bash …` · `python …` **เดินผ่านฟรี**
 *    ทั้งที่ `npm run ci` ไม่ได้รันมันเลย ⇒ "เขียวในเครื่อง" ไม่เท่ากับ "เขียวบน CI" อีกต่อไป
 *    ซึ่งคือความผิด #36 ตัวเดิมเป๊ะ แค่เข้ามาทางประตูที่ด่านไม่ได้เฝ้า
 *    พบจริงจาก PR #505 ที่เพิ่ม 7 สคริปต์ `node --test` เข้า ci.yml แล้วด่านยังเขียว 24/24
 *
 * รองรับทั้ง `run: <cmd>` บรรทัดเดียว และ `run: |` ที่เป็นบล็อกหลายบรรทัด
 * (รวมบรรทัดที่ต่อด้วย `\` เข้าด้วยกันก่อน ไม่งั้นอาร์กิวเมนต์จะถูกนับเป็นคำสั่งแยก)
 */
/** คลี่ค่า scalar แบบบรรทัดเดียวให้เป็น "สิ่งที่เชลล์ได้รับจริง"
 *
 *  🔴 Codex จับได้บน PR #510: `run: 'npm run lint'` / `run: "npm run lint"` เป็น YAML ที่ถูกต้อง
 *     และ GitHub ถอดอัญประกาศก่อนรัน แต่ตัวดึงเดิมเก็บอัญประกาศติดมาด้วย
 *     ⇒ แค่ใส่เครื่องหมายคำพูดให้ขั้นที่ครอบอยู่แล้ว ด่านก็แดง ทั้งที่ local กับ CI ไม่ได้ต่างกันเลย
 *  ⚠️ เครือญาติเดียวกันที่ปิดไปพร้อมกัน: คอมเมนต์ท้ายบรรทัดของ plain scalar (` # …`)
 *     ซึ่ง YAML ถือว่าเป็นคอมเมนต์ ไม่ใช่ส่วนของคำสั่ง
 *  ⚠️ ไม่แตะ block scalar (`|` / `>`) — ในนั้นอัญประกาศและ `#` เป็นเนื้อคำสั่งจริง */
function plainScalar(raw: string): string {
  const t = raw.trim();
  if (/^'([\s\S]*)'$/.test(t)) return t.slice(1, -1).replace(/''/g, "'");
  if (/^"([\s\S]*)"$/.test(t)) return t.slice(1, -1).replace(/\\"/g, '"');
  if (/^[|>][-+]?$/.test(t)) return t;
  return t.replace(/\s+#.*$/, '');
}

/** แยกข้อความเชลล์เป็น "คำสั่ง" โดย **รู้จักอัญประกาศ** — และใช้ตัวเดียวกันทั้งสองฝั่ง
 *
 *  🔴 Codex จับได้บน PR #510 สองข้อที่มีรากเดียวกัน:
 *   ① ฝั่ง workflow แยกด้วย `&&|;|\|\|` แต่ฝั่ง `npm run ci` แยกด้วย `&&|;` ⇒ **กติกาคนละชุด**
 *      ⇒ `--test-name-pattern='paid||trial'` ถูกหั่นกลางอาร์กิวเมนต์เฉพาะฝั่งเดียว แล้วจับคู่ไม่ติด
 *   ② คอมเมนต์เชลล์ท้ายคำสั่งในบล็อก `|` ติดมาด้วย ⇒ แค่เขียนอธิบายขั้นที่ครอบอยู่แล้ว ด่านก็แดง
 *  ⇒ เดินทีละตัวอักษร จำสถานะอัญประกาศ · ตัดเฉพาะตัวคั่น/คอมเมนต์ที่ **อยู่นอกอัญประกาศ** */
function shellCommands(text: string): string[] {
  const out: string[] = [];
  let buf = '';
  let quote: "'" | '"' | null = null;
  const push = () => { const t = buf.trim(); if (t) out.push(t); buf = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      buf += c;
      if (c === '\\' && quote === '"') { buf += text[++i] ?? ''; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; buf += c; continue; }
    // 🔴 ต่อบรรทัดด้วย `\` ต้องจัดการ "ในนี้" ไม่ใช่ replace ทั้งก้อนก่อนเดิน
    //    เพราะในบรรทัดที่เป็นคอมเมนต์ bash ไม่สนใจ `\` ⇒ บรรทัดถัดไปเป็นคนละคำสั่ง
    //    ถ้าต่อก่อนอ่านคอมเมนต์ คำสั่งถัดไปจะถูกกลืนหายเข้าไปในคอมเมนต์ (Codex · PR #510)
    if (c === '\\' && text[i + 1] === '\n') {
      i++;
      while (i + 1 < text.length && /[ \t]/.test(text[i + 1])) i++;
      if (buf !== '' && !/\s$/.test(buf)) buf += ' ';
      continue;
    }
    // 🔴 escape ที่อยู่ "นอก" อัญประกาศ ต้องกินตัวถัดไปด้วย — ไม่งั้น `\\"` ถูกอ่านว่าเปิดอัญประกาศ
    //    แล้วบรรทัดถัดไปถูกกลืนเข้ามาเป็นคำสั่งเดียวกัน ⇒ ด่านปล่อยผ่าน (Codex · PR #510)
    if (c === '\\') { buf += c; buf += text[++i] ?? ''; continue; }
    if (c === '\n') { push(); continue; }
    if (c === ';') { push(); continue; }
    if ((c === '&' && text[i + 1] === '&') || (c === '|' && text[i + 1] === '|')) { push(); i++; continue; }
    // 🔴 ท่อเดี่ยว `|` และ background `&` ก็รันคำสั่งเพิ่มอีกตัว — ต้องแยกด้วย
    //    ไม่งั้น `npm run lint | node scripts/x.mjs` ถูกรับทั้งก้อนจากกฎ `^npm run …`
    //    (Codex จับได้บน PR #510 · ชั้นเดียวกับ "ด่านปล่อยผ่าน")
    //    ⚠️ เว้น redirection ที่มี `&` ติดกับ `<`/`>` เช่น `2>&1` และ `&>` — ไม่ใช่ตัวคั่นคำสั่ง
    if (c === '|') { push(); if (text[i + 1] === '&') i++; continue; }
    if (c === '&' && !/[<>]$/.test(buf) && text[i + 1] !== '>') { push(); continue; }
    // คอมเมนต์เชลล์: `#` ที่ขึ้นต้นคำสั่งหรือมีช่องว่างนำหน้า — กินจนจบบรรทัด
    if (c === '#' && (buf === '' || /\s$/.test(buf))) {
      while (i < text.length && text[i] !== '\n') i++;
      push();
      continue;
    }
    buf += c;
  }
  push();
  return out;
}

function runCommandsIn(yml: string): string[] {
  const lines = stripComments(yml).split('\n');
  const cmds: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    // 🔴 จับ "ทุกอย่างก่อนคำว่า run:" เป็นคอลัมน์ของคีย์ — ไม่ใช่แค่ช่องว่างหน้าบรรทัด
    //    เพราะ `- run: |` ทำให้คอลัมน์จริงอยู่หลังขีด ⇒ ถ้าใช้ช่องว่างหน้าบรรทัด
    //    คีย์พี่น้องอย่าง `shell: bash` / `working-directory:` จะถูกกลืนเข้ามาเป็นคำสั่ง
    //    (Codex จับได้บน PR #510: คืน ["npm run lint", "shell: bash"])
    const m = /^(\s*(?:-\s+)?)run:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const keyCol = m[1].length;
    let body = plainScalar(m[2]);
    const scalar = /^([|>])([-+]?)$/.exec(body.trim());
    if (scalar) {
      const folded = scalar[1] === '>';
      const block: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j].trim() === '') { block.push(''); i = j; continue; }
        if ((/^\s*/.exec(lines[j]) as RegExpExecArray)[0].length <= keyCol) break;
        block.push(lines[j].trim());
        i = j;
      }
      // 🔴 `|` = ขึ้นบรรทัดใหม่จริง (คนละคำสั่ง) · `>` = YAML **พับ** บรรทัดเป็นช่องว่าง
      //    (บรรทัดว่างคั่น = ขึ้นย่อหน้าใหม่ = คนละคำสั่ง) — เคยทำเป็น `|` ทั้งคู่ ⇒ ฟ้องผิด
      body = folded
        ? block.join('\n').split(/\n\s*\n/).map((par) => par.split('\n').join(' ')).join('\n')
        : block.join('\n');
    }
    for (const c of shellCommands(body)) cmds.push(c);
  }
  return cmds;
}

/** คำสั่งที่ยอมให้อยู่ใน ci.yml โดยไม่ต้องอยู่ใน `npm run ci` — ต้องมีเหตุผลกำกับทีละตัว
 *  ⚠️ ห้ามเติมด้วยเหตุผลว่า "CI แดง" — แดงคือคำตอบที่ถูกแล้ว ถ้าขั้นนั้นรันในเครื่องไม่ได้ */
const CI_SETUP_ALLOW: ReadonlyArray<readonly [RegExp, string]> = [
  [/^npm (ci|install)\b/, 'ขั้นติดตั้ง dependency — ต้องทำก่อน `npm run ci` อยู่แล้วโดยธรรมชาติ'],
];

/** ยุบช่องว่างซ้ำ **เฉพาะนอกอัญประกาศ** — ขั้นที่ต่อบรรทัดด้วย `\` จะเหลือช่องว่างคู่หลังรวมบรรทัด
 *
 *  🔴 Codex จับได้บน PR #510 (ข้อที่กลับทิศกับข้ออื่น — ข้อนี้คือ **ด่านหลวมเกินไป**):
 *     ยุบช่องว่างในอัญประกาศด้วย ⇒ `--test-name-pattern='paid  trial'` ถูกนับว่าเท่ากับ
 *     `'paid trial'` ทั้งที่ **เลือกเทสต์คนละชุด** ⇒ CI รันชุดที่เครื่องไม่ได้รัน แล้วด่านยังเขียว
 *     ⇒ ฟ้องเกินแค่กวนใจ แต่ปล่อยผ่านคือด่านที่ไม่ทำงาน ⇒ ข้อนี้สำคัญกว่าข้ออื่นทั้งหมดในชุดนี้ */
function normCmd(c: string): string {
  let out = '';
  let quote: "'" | '"' | null = null;
  for (let i = 0; i < c.length; i++) {
    const ch = c[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && quote === '"') { out += c[++i] ?? ''; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; out += ch; continue; }
    if (/\s/.test(ch)) { if (!/\s$/.test(out) && out !== '') out += ' '; continue; }
    out += ch;
  }
  return out.trim();
}

/** คำสั่งใน workflow ที่ `npm run ci` ไม่ได้รัน (คืนรายการ ไม่ใช่ true/false — ให้บอกชื่อได้)
 *
 *  🔴 รอบแรกข้อนี้ยอมรับเฉพาะ `npm run <x>` ⇒ ถ้าใครใส่ **คำสั่งดิบตัวเดียวกัน** ลงทั้ง
 *     `ci.yml` และ script `ci` (ซึ่งทำให้ local = CI จริง ๆ) ด่านก็ยังฟ้องว่าไม่ครอบ
 *     ⇒ ข้อความแจ้งผิดความจริง และบังคับให้ต้องห่อเป็น npm script โดยไม่เคยประกาศไว้
 *     Codex จับได้บน PR #510 เองและทำซ้ำให้ดู ⇒ ตอนนี้ยอมรับทั้งสองทาง
 *  ⚠️ ความเท่ากันที่ตรวจคือ **ข้อความคำสั่ง** หลังยุบช่องว่าง — ไม่ได้ตรวจว่าทำงานเหมือนกัน
 *     (อาร์กิวเมนต์ต่างกันคนละตัวถือว่าเป็นคนละคำสั่ง ซึ่งเป็นฝั่งที่ปลอดภัยกว่า) */
function uncoveredCommands(yml: string, ciScript: string): string[] {
  // 🔴 ต้องแยกด้วย "ตัวเดียวกัน" กับฝั่ง workflow — กติกาคนละชุด = จับคู่ไม่ติดโดยไม่มีเหตุผล
  const ciCmds = new Set(shellCommands(ciScript).map(normCmd));
  return runCommandsIn(yml).filter((c) => {
    if (CI_SETUP_ALLOW.some(([re]) => re.test(c))) return false;
    if (ciCmds.has(normCmd(c))) return false;
    const m = /^npm run ([a-z][\w:-]*)/.exec(c);
    return !(m && ciScript.includes(`npm run ${m[1]}`));
  });
}

/** ดึงชื่อ script ทุกตัวที่ CI สั่งด้วย `npm run <name>` */
function npmRunStepsIn(yml: string): string[] {
  const out: string[] = [];
  for (const m of yml.matchAll(/npm run ([a-z][\w:-]*)/g)) out.push(m[1]);
  return [...new Set(out)];
}

describe('ci gate — เครื่องมือที่ตรวจในเครื่อง ต้องเป็นตัวเดียวกับที่ CI ใช้', () => {
  it('มี script `ci` ใน package.json', () => {
    expect(pkg.scripts.ci, 'ต้องมี `npm run ci` เป็นด่านเดียวที่รันก่อน commit ทุกครั้ง').toBeTruthy();
  });

  it('ทุกขั้นของ ci.yml ถูกครอบด้วย `npm run ci`', () => {
    const ciScript = pkg.scripts.ci ?? '';
    const missing = npmRunStepsIn(stripComments(ciYml)).filter((s) => !ciScript.includes(`npm run ${s}`));
    expect(missing, `ขั้นที่ CI รันแต่ \`npm run ci\` ไม่ได้รัน: ${missing.join(', ')}`).toEqual([]);
  });

  /** 🔴 ด่านตัวจริงของข้อนี้ — ข้างบนดูเฉพาะขั้น `npm run`, ข้อนี้ดู **ทุกคำสั่ง**
   *  ⚠️ ขอบเขตที่พูดให้ตรง: ข้อนี้บังคับ **ci.yml เท่านั้น** (workflow ที่เป็น "ด่าน")
   *     workflow ที่ deploy ยังเฝ้าด้วยกฎ `npm run` เดิม เพราะมันมีคำสั่งที่รันในเครื่องไม่ได้จริง
   *     (`npx wrangler deploy` · `supabase functions deploy`) ⇒ ห้ามอ่านข้อนี้ว่าคุ้มทุก workflow */
  it('🔴 ทุก "คำสั่ง" ที่ ci.yml รัน ต้องอยู่ใน `npm run ci` — ไม่ใช่เฉพาะขั้นที่ขึ้นต้นด้วย npm run', () => {
    const uncovered = uncoveredCommands(ciYml, pkg.scripts.ci ?? '');
    expect(
      uncovered,
      `CI รันคำสั่งที่ \`npm run ci\` ไม่ได้รัน ⇒ เขียวในเครื่องไม่ได้แปลว่าเขียวบน CI: ${uncovered.join(' | ')}`,
    ).toEqual([]);
  });

  /** กันเทสต์ข้างบน "ผ่านเพราะหาคำสั่งไม่เจอ" — ตัวดึงคำสั่งต้องทำงานจริง */
  it('ตัวดึงคำสั่งต้องเห็นขั้นจริงใน ci.yml (กันผ่านเพราะ extract ได้ศูนย์)', () => {
    const cmds = runCommandsIn(ciYml);
    expect(cmds.length, 'ดึงคำสั่งจาก ci.yml ไม่ได้เลย = ด่านนี้ไม่ได้ตรวจอะไร').toBeGreaterThanOrEqual(4);
    expect(cmds).toContain('npm run lint');
    expect(cmds).toContain('npm run test:run');
  });

  /** พิสูจน์ว่าด่านจับของจริงได้ ไม่ใช่แค่เขียวกับไฟล์วันนี้ — ใช้รูปร่างขั้นจาก PR #505 ตัวจริง */
  it('🔴 ขั้นที่ไม่ใช่ npm (node/npx/bash/python) ต้องถูกจับ — ยืนยันด้วยของสังเคราะห์', () => {
    const ciScript = 'npm run lint && npm run build && npm run test:run';
    const withNode = [
      'jobs:',
      '  build-test:',
      '    steps:',
      '      - name: Install dependencies',
      '        run: npm ci',
      '      - name: Lint',
      '        run: npm run lint',
      '      - name: CEO Stripe offline regression',
      '        run: |',
      '          node --test \\',
      '            scripts/verify-ceo-stripe-charge-proof.mjs \\',
      '            scripts/verify-ceo-refund-access.mjs',
      '',
    ].join('\n');
    const found = uncoveredCommands(withNode, ciScript);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('node --test');
    expect(found[0]).toContain('verify-ceo-refund-access.mjs');

    // `npm ci` (ติดตั้ง) ต้องไม่ถูกนับว่าขาด · `npm run lint` ที่ครอบแล้วก็ต้องไม่ถูกนับ
    expect(found.join(' ')).not.toContain('npm ci');
    expect(found.join(' ')).not.toContain('npm run lint');
  });

  /** 🔴 Codex จับได้อีกสองข้อบน PR นี้ — ทั้งคู่เป็น **false positive** ของตัวดึงคำสั่ง
   *  ตัวดึงที่ฟ้องของที่ไม่ผิด อันตรายพอกับตัวที่ปล่อยของผิด: มันสอนให้คนถัดไป
   *  "แก้ให้เขียว" ด้วยการเลี่ยงด่าน แทนที่จะแก้ของจริง */
  it('🔴 escape นอกอัญประกาศต้องไม่เปิดสถานะอัญประกาศ (Codex finding บน PR #510)', () => {
    const yml = ['jobs:', '  build-test:', '    steps:', '      - run: |',
      '          npm run lint -- --label=\\"', '          node scripts/proof.mjs', ''].join('\n');
    expect(runCommandsIn(yml)).toHaveLength(2);
    expect(uncoveredCommands(yml, 'npm run lint -- --label=\\"')).toEqual(['node scripts/proof.mjs']);
    // อัญประกาศจริงยังต้องทำงานเหมือนเดิม
    expect(shellCommands('echo "a; b"; echo c')).toEqual(['echo "a; b"', 'echo c']);
  });

  it('🔴 `\\` ท้ายคอมเมนต์ต้องไม่ต่อบรรทัด — bash ไม่สนใจมันในคอมเมนต์ (Codex finding บน PR #510)', () => {
    const yml = ['jobs:', '  build-test:', '    steps:', '      - run: |',
      '          npm run lint # explanation \\', '          node scripts/proof.mjs', ''].join('\n');
    expect(runCommandsIn(yml)).toEqual(['npm run lint', 'node scripts/proof.mjs']);
    expect(uncoveredCommands(yml, 'npm run lint')).toEqual(['node scripts/proof.mjs']);
  });

  it('🔴 ท่อเดี่ยวและ background ต้องถูกแยก — ไม่งั้นด่านปล่อยผ่าน (Codex finding บน PR #510)', () => {
    const pipe = ['jobs:', '  build-test:', '    steps:',
      '      - run: npm run lint | node scripts/proof.mjs', ''].join('\n');
    expect(uncoveredCommands(pipe, 'npm run lint')).toEqual(['node scripts/proof.mjs']);

    const bg = ['jobs:', '  build-test:', '    steps:',
      '      - run: npm run lint & node scripts/proof.mjs', ''].join('\n');
    expect(uncoveredCommands(bg, 'npm run lint')).toEqual(['node scripts/proof.mjs']);

    // ⚠️ redirection ไม่ใช่ตัวคั่นคำสั่ง — ห้ามหั่น `2>&1` / `&>`
    expect(shellCommands('npm run lint 2>&1')).toEqual(['npm run lint 2>&1']);
    expect(shellCommands('npm run lint &> out.log')).toEqual(['npm run lint &> out.log']);
    // และตัวคั่นที่อยู่ในอัญประกาศยังต้องไม่ถูกหั่นเหมือนเดิม
    expect(shellCommands("node --p='a|b' x.mjs")).toEqual(["node --p='a|b' x.mjs"]);
  });

  /** 🔴 ข้อนี้กลับทิศกับข้ออื่น: ที่ผ่านมาคือ "ฟ้องเกิน" ข้อนี้คือ "ปล่อยผ่าน"
   *  ปล่อยผ่าน = ด่านที่ไม่ทำงาน ⇒ ร้ายแรงกว่า ⇒ ต้องมีเทสต์ล็อกทั้งสองทิศ */
  it('🔴 ช่องว่างในอัญประกาศต้องไม่ถูกยุบ — คนละ pattern = คนละชุดเทสต์ (Codex finding บน PR #510)', () => {
    const ciSide = "node --test --test-name-pattern='paid trial' scripts/proof.mjs";
    const ymlSide = "node --test --test-name-pattern='paid  trial' scripts/proof.mjs";
    const yml = ['jobs:', '  build-test:', '    steps:', '      - run: |', `          ${ymlSide}`, ''].join('\n');
    expect(
      uncoveredCommands(yml, `npm run lint && ${ciSide}`),
      'สอง pattern นี้เลือกเทสต์คนละชุด ⇒ ต้องไม่ถือว่าครอบกัน',
    ).toHaveLength(1);
    // แต่ช่องว่าง "นอก" อัญประกาศ ยังต้องยุบเหมือนเดิม (ของที่ต่อบรรทัดด้วย \\ ต้องจับคู่ได้)
    expect(normCmd("node  --test   --p='a  b'")).toBe("node --test --p='a  b'");
  });

  it('🔴 คอมเมนต์เชลล์ท้ายคำสั่งในบล็อก `|` ต้องไม่ติดมากับคำสั่ง (Codex finding บน PR #510)', () => {
    const raw = 'node --test scripts/proof.mjs';
    const yml = ['jobs:', '  build-test:', '    steps:', '      - run: |',
      `          ${raw} # offline regression`, ''].join('\n');
    expect(runCommandsIn(yml)).toEqual([raw]);
    expect(uncoveredCommands(yml, `npm run lint && ${raw}`)).toEqual([]);
    // แต่ `#` ที่อยู่ในอัญประกาศเป็นเนื้อคำสั่งจริง ห้ามตัด
    const quoted = ['jobs:', '  build-test:', '    steps:', '      - run: |',
      '          echo "a # b"', ''].join('\n');
    expect(runCommandsIn(quoted)).toEqual(['echo "a # b"']);
  });

  it('🔴 ตัวคั่นที่อยู่ในอัญประกาศต้องไม่ถูกหั่น และสองฝั่งต้องแยกด้วยกติกาเดียวกัน', () => {
    const raw = "node --test --test-name-pattern='paid||trial' scripts/proof.mjs";
    const yml = ['jobs:', '  build-test:', '    steps:', `      - run: |`, `          ${raw}`, ''].join('\n');
    expect(runCommandsIn(yml)).toEqual([raw]);
    expect(uncoveredCommands(yml, `npm run lint && ${raw}`)).toEqual([]);
    // ตัวคั่นที่อยู่ "นอก" อัญประกาศ ต้องยังหั่นเหมือนเดิม
    expect(shellCommands('npm run lint && npm run build; npm run test:run')).toEqual([
      'npm run lint', 'npm run build', 'npm run test:run',
    ]);
  });

  it('🔴 ค่าที่ใส่อัญประกาศตามกติกา YAML ต้องถูกถอดก่อนเทียบ (Codex finding บน PR #510)', () => {
    const one = ['jobs:', '  build-test:', '    steps:', "      - run: 'npm run lint'", ''].join('\n');
    const two = ['jobs:', '  build-test:', '    steps:', '      - run: "npm run lint"', ''].join('\n');
    expect(runCommandsIn(one)).toEqual(['npm run lint']);
    expect(runCommandsIn(two)).toEqual(['npm run lint']);
    expect(uncoveredCommands(one, 'npm run lint')).toEqual([]);
    expect(uncoveredCommands(two, 'npm run lint')).toEqual([]);
  });

  it('คอมเมนต์ท้ายบรรทัดของ plain scalar ต้องไม่ติดมากับคำสั่ง', () => {
    const yml = ['jobs:', '  build-test:', '    steps:', '      - run: npm run lint # ด่านที่ถูกลืม', ''].join('\n');
    expect(runCommandsIn(yml)).toEqual(['npm run lint']);
    expect(uncoveredCommands(yml, 'npm run lint')).toEqual([]);
  });

  it('🔴 `- run: |` ต้องไม่กลืนคีย์พี่น้อง (shell / working-directory) มาเป็นคำสั่ง', () => {
    const yml = ['jobs:', '  build-test:', '    steps:',
      '      - run: |', '          npm run lint', '        shell: bash', ''].join('\n');
    expect(runCommandsIn(yml)).toEqual(['npm run lint']);
    expect(uncoveredCommands(yml, 'npm run lint')).toEqual([]);

    const wd = ['jobs:', '  build-test:', '    steps:',
      '      - run: |', '          npm run lint', '        working-directory: ./app', ''].join('\n');
    expect(runCommandsIn(wd)).toEqual(['npm run lint']);
  });

  it('🔴 `run: >-` ต้องพับบรรทัดตามกติกา YAML ไม่ใช่แยกเป็นคนละคำสั่ง', () => {
    const raw = 'node --test scripts/verify-ceo-stripe-charge-proof.mjs';
    const yml = ['jobs:', '  build-test:', '    steps:', '      - name: Billing', '        run: >-',
      '          node --test', '          scripts/verify-ceo-stripe-charge-proof.mjs', ''].join('\n');
    expect(runCommandsIn(yml)).toEqual([raw]);
    expect(uncoveredCommands(yml, `npm run lint && ${raw}`)).toEqual([]);

    // บรรทัดว่างใน folded scalar = ขึ้นย่อหน้าใหม่ = คนละคำสั่ง
    const two = ['jobs:', '  build-test:', '    steps:', '      - run: >-',
      '          npm run lint', '', '          npm run build', ''].join('\n');
    expect(runCommandsIn(two)).toEqual(['npm run lint', 'npm run build']);
  });

  it('`|` ยังต้องแยกบรรทัดเป็นคนละคำสั่งเหมือนเดิม (ไม่ได้พับทุกอย่าง)', () => {
    const yml = ['jobs:', '  build-test:', '    steps:', '      - run: |',
      '          npm run lint', '          npm run build', ''].join('\n');
    expect(runCommandsIn(yml)).toEqual(['npm run lint', 'npm run build']);
  });

  /** 🔴 Codex จับได้บน PR นี้เอง — ทำซ้ำตามที่มันบอกเป๊ะ
   *  ถ้าคำสั่งดิบตัวเดียวกันอยู่ทั้งใน ci.yml และใน script `ci` แปลว่า local = CI จริง
   *  ⇒ ต้องผ่าน · ไม่งั้นด่านบังคับให้ห่อเป็น npm script โดยที่ข้อความแจ้งก็ผิดความจริงด้วย */
  it('🔴 คำสั่งดิบที่ "มีอยู่ทั้งสองฝั่ง" ต้องถือว่าครอบแล้ว (Codex finding บน PR #510)', () => {
    const raw = 'node --test scripts/verify-ceo-stripe-charge-proof.mjs';
    const yml = ['jobs:', '  build-test:', '    steps:', `      - run: ${raw}`, ''].join('\n');
    expect(uncoveredCommands(yml, `npm run lint && ${raw}`)).toEqual([]);
    // ต่อบรรทัดด้วย \\ แล้วเหลือช่องว่างคู่ ก็ยังต้องจับคู่ได้
    const wrapped = ['jobs:', '  build-test:', '    steps:', '      - run: |',
      '          node --test \\', '            scripts/verify-ceo-stripe-charge-proof.mjs', ''].join('\n');
    expect(uncoveredCommands(wrapped, `npm run lint && ${raw}`)).toEqual([]);
    // แต่คนละอาร์กิวเมนต์ = คนละคำสั่ง ต้องยังฟ้อง
    expect(uncoveredCommands(yml, 'npm run lint && node --test scripts/other.mjs')).toHaveLength(1);
  });

  /** 🔴 คอมเมนต์ต้องซื้อด่านนี้ไม่ได้ — เขียนอธิบายว่า "รัน node --test" ไม่ทำให้ผ่านหรือแดง */
  it('คอมเมนต์ที่พูดถึงคำสั่ง ต้องไม่ถูกนับเป็นขั้นจริง', () => {
    const onlyComment = [
      'jobs:',
      '  build-test:',
      '    steps:',
      '      # เคยคิดจะเพิ่ม run: node --test scripts/foo.mjs ตรงนี้',
      '      - name: Lint',
      '        run: npm run lint',
      '',
    ].join('\n');
    expect(uncoveredCommands(onlyComment, 'npm run lint')).toEqual([]);
  });

  /** 🔴 ledger #114 — ต้องมีทางสั่ง CI รันเองกับ head ที่ต้องการ
   *  ไม่งั้นทางออกที่เหลือคือท่าที่ห้ามทั้งคู่ (คอมมิตว่าง / ปิด-เปิด PR ใหม่)
   *  ⚠️ ไม่ใช่กลไกของความผิด #114 เอง — ความผิดนั้นเกิดจาก PR มี merge conflict
   *     (`mergeable_state: dirty`) ⇒ GitHub สร้าง merge ref ไม่ได้ ⇒ ไม่มี run เกิดขึ้นเลย
   *     ซึ่งเทสต์บังคับไม่ได้ เพราะเป็นสถานะฝั่ง GitHub ไม่ใช่ของในรีโป */
  it('🔴 ci.yml ต้องสั่งรันเองได้ (`workflow_dispatch`) — ไม่งั้น head ที่ CI ไม่แตะจะไม่มีทางตรวจ', () => {
    expect(/^\s*workflow_dispatch:/m.test(stripComments(ciYml))).toBe(true);
  });

  it('`npm run ci` ต้องมี lint (ขั้นที่ถูกลืมจนแดง 54 รอบ)', () => {
    expect(pkg.scripts.ci).toContain('npm run lint');
  });

  it('ทุก script ที่ `npm run ci` เรียก ต้องมีอยู่จริงใน package.json', () => {
    const called = npmRunStepsIn(pkg.scripts.ci ?? '');
    const ghost = called.filter((s) => !(s in pkg.scripts));
    expect(ghost, `เรียก script ที่ไม่มีอยู่: ${ghost.join(', ')}`).toEqual([]);
  });

  it('`npm run ci` ต่อด้วย && ไม่ใช่ท่อ — ท่อทำให้ exit code เป็นของคำสั่งท้ายสุด (ledger #33)', () => {
    expect(pkg.scripts.ci).not.toContain('|');
  });
});

/** รายชื่อไฟล์ workflow ทั้งหมด (อ่านจากโฟลเดอร์จริง ไม่ใช่รายการที่เราพิมพ์ไว้) */
const WORKFLOW_DIR = resolve(root, '.github/workflows');
const WORKFLOWS = readdirSync(WORKFLOW_DIR)
  .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
  .map((f) => [f, readFileSync(resolve(WORKFLOW_DIR, f), 'utf8')] as const);

/** ดึง branch ที่ workflow ประกาศใน `branches:` (ตัดคอมเมนต์ก่อน) */
function triggerBranches(yml: string): string[] {
  const out: string[] = [];
  for (const m of stripComments(yml).matchAll(/^\s*branches:\s*\[([^\]]*)\]/gm)) {
    for (const b of m[1].split(',')) {
      const t = b.trim().replace(/^['"]|['"]$/g, '');
      if (t) out.push(t);
    }
  }
  return out;
}

/** 🔴 ledger #127 — ความผิดเชิงกลไกที่แพงที่สุดของรอบนี้
 *
 *  GitHub อ่านไฟล์ workflow **จาก branch ที่เกิดเหตุการณ์** ไม่ใช่จาก default branch
 *  ⇒ แก้ไฟล์ workflow บน release branch **ไม่มีผลกับ `main` เลย** ไม่ว่าจะเขียนอะไรใน trigger
 *  และ `main` ของรีโปนี้ถูกทับด้วยสายโค้ดอื่น ซึ่งถือ workflow **ไฟล์เดียวคือ `deploy.yml`**
 *  (วัด 24 ธ.ค. 2569: `contents/.github/workflows?ref=main` คืนชื่อเดียว)
 *
 *  ที่เกิดจริง 2 เรื่องพร้อมกัน:
 *   ① เขียนใน security-scan.yml ว่า "เพิ่ม `main` ⇒ สแกน `main` ต่อไป" — run ล่าสุดบน main = 1 ธ.ค.
 *   ② เขียนใน deploy.yml ว่า "Pages จะค้างที่ build 8 ธ.ค." — จริง ๆ รันอีกครั้ง 15 ธ.ค. จากสำเนาบน main
 *  ⇒ ด่านนี้ห้ามประกาศ `main` ใน trigger ของรีโปนี้ เพราะมัน **อ่านแล้วเข้าใจผิด ไม่ใช่ทำงาน**
 */
describe('workflow trigger ต้องไม่โฆษณาสิ่งที่ทำไม่ได้ (ledger #127)', () => {
  it('อ่านไฟล์ workflow เจอจริง (กันผ่านเพราะหาโฟลเดอร์ไม่เจอ)', () => {
    expect(WORKFLOWS.length).toBeGreaterThanOrEqual(5);
    expect(WORKFLOWS.map(([n]) => n)).toContain('ci.yml');
    expect(WORKFLOWS.map(([n]) => n)).toContain('security-scan.yml');
  });

  it('🔴 ห้าม workflow ไหนประกาศ branch `main` ใน trigger — ไฟล์ไม่ได้อยู่บน main จึงไม่เคยทำงาน', () => {
    const offenders = WORKFLOWS.filter(([, y]) => triggerBranches(y).includes('main')).map(([n]) => n);
    expect(
      offenders,
      `ประกาศ \`main\` ไว้แต่ไฟล์ไม่ได้อยู่บน \`main\` ⇒ ไม่มีผล แต่ทำให้รอบหน้าเชื่อว่ามีผล: ${offenders.join(', ')}`,
    ).toEqual([]);
  });

  it('ตัวดึง branch ต้องทำงานจริง และคอมเมนต์ต้องซื้อด่านนี้ไม่ได้', () => {
    expect(triggerBranches('on:\n  push:\n    branches: [main, release/x]\n')).toEqual(['main', 'release/x']);
    expect(triggerBranches('  # push:\n  #   branches: [main]\n')).toEqual([]);
    // release branch จริงต้องยังถูกประกาศอยู่ — กันการ "แก้ให้เขียว" ด้วยการลบ trigger ทิ้ง
    const ciBranches = triggerBranches(ciYml);
    expect(ciBranches.some((b) => b.startsWith('release/'))).toBe(true);
  });

  /** ledger #41 — ประโยคที่อธิบายว่า "ทำไมถึงห้าม" ต้องอยู่ในไฟล์ต่อไป
   *  ไม่งั้นรอบหน้าจะเห็นแค่ trigger ที่ไม่มี main แล้วใส่กลับเข้ามาด้วยความหวังดี */
  it('เหตุผลต้องยังอยู่ในไฟล์ ไม่ใช่อยู่แต่ในเทสต์', () => {
    const sec = WORKFLOWS.find(([n]) => n === 'security-scan.yml')?.[1] ?? '';
    expect(sec).toContain('branch ที่เกิดเหตุการณ์');
    expect(sec).toContain('ledger #127');
    const dep = WORKFLOWS.find(([n]) => n === 'deploy.yml')?.[1] ?? '';
    expect(dep).toContain('15 ธ.ค.');
    expect(dep).toContain('สำเนา');
  });
});

describe('deploy ที่ขึ้น production จริง ต้องกั้นด้วยด่านเดียวกับ CI', () => {
  it('cloudflare-deploy.yml ต้องมีขั้น lint', () => {
    expect(stripComments(deployYml), 'ของที่ lint ไม่ผ่านต้องขึ้น production ไม่ได้')
      .toContain('npm run lint');
  });

  it('lint ต้องอยู่ "ก่อน" build — ล้มเร็วก่อนเผาเวลา build', () => {
    const steps = stripComments(deployYml);
    const lintAt = steps.indexOf('npm run lint');
    const buildAt = steps.indexOf('npm run build');
    expect(lintAt).toBeGreaterThan(-1);
    expect(buildAt).toBeGreaterThan(-1);
    expect(lintAt).toBeLessThan(buildAt);
  });

  it('ทุกขั้น npm run ของ deploy ต้องอยู่ใน `npm run ci` ด้วย', () => {
    // ⇒ ถ้ามีคนเพิ่มขั้นใหม่เข้า deploy แล้วเรารันในเครื่องไม่ได้ = รู้ตัวทันที
    const ciScript = pkg.scripts.ci ?? '';
    const missing = npmRunStepsIn(stripComments(deployYml))
      .filter((s) => s !== 'ci')
      .filter((s) => !ciScript.includes(`npm run ${s}`));
    expect(missing, `ขั้นที่ deploy รันแต่ \`npm run ci\` ไม่ได้รัน: ${missing.join(', ')}`).toEqual([]);
  });
});

describe('ทุกเส้นทางที่ขึ้น production ต้องผ่านด่านเดียวกัน', () => {
  it('อ่านเจอครบทุกเส้น (กันเทสต์ผ่านเพราะหาไฟล์ไม่เจอ)', () => {
    expect(PROD_DEPLOYS.length).toBeGreaterThanOrEqual(2);
    for (const [name, yml] of PROD_DEPLOYS) expect(yml.length, name).toBeGreaterThan(200);
  });

  it.each(PROD_DEPLOYS.map(([n]) => n))('%s ต้องมีขั้น lint', (name) => {
    const yml = PROD_DEPLOYS.find(([n]) => n === name)![1];
    expect(stripComments(yml), 'ของที่ lint ไม่ผ่านต้องขึ้น production ไม่ได้').toContain('npm run lint');
  });

  it.each(PROD_DEPLOYS.map(([n]) => n))('ทุกขั้น npm run ของ %s ต้องอยู่ใน `npm run ci`', (name) => {
    const yml = PROD_DEPLOYS.find(([n]) => n === name)![1];
    const ciScript = pkg.scripts.ci ?? '';
    const missing = npmRunStepsIn(stripComments(yml))
      .filter((x) => x !== 'ci')
      .filter((x) => !ciScript.includes(`npm run ${x}`));
    expect(missing, `ขั้นที่ deploy รันแต่ \`npm run ci\` ไม่ได้รัน: ${missing.join(', ')}`).toEqual([]);
  });

  it('🔴 deploy edge function ต้องยิงไป project production ตัวจริงเท่านั้น', () => {
    const yml = stripComments(fnDeployYml);
    expect(yml, 'ต้องระบุ project ref').toContain('waigsnxhrlwtiotspaim');
    expect(yml, 'ห้ามยิงไป project dev/TIS').not.toMatch(/oudykxmtrnjeskglaluh|galtbbkcddugnsfkgyqm|bjozpwdtqbpwcxnqguka/);
    expect(yml, 'ต้องล้มทันทีถ้าไม่มี token แทนที่จะเงียบ').toContain('SUPABASE_ACCESS_TOKEN');
  });
});

/* ══════════════════════════════════════════════════════════════════════
 * ด่าน: workflow deploy edge function **ห้ามยิงรวดเดียวทั้งรีโป** (ledger #104)
 *
 * 26 พ.ย. 2569 — ตั้ง `SUPABASE_ACCESS_TOKEN` สำเร็จ รันจริงครั้งแรก CLI ตอบว่า
 * "Deploy 31 Functions" ⇒ นับสดเทียบ production พบว่า **9 ตัวในรีโปไม่เคยขึ้นเลย**
 * และ 3 ใน 9 เป็น endpoint สาธารณะ (handoff-import · line-login · recurring-webhook)
 * ⇒ เติม `--yes` เฉย ๆ เพื่อให้ CI เขียว = ปล่อยท่อรับเงินที่ค้างมา 3 เดือน
 *   ขึ้น production โดยไม่มีใครสั่ง · "ของที่ยังไม่เคยขึ้น" ต้องเป็นการตัดสินใจ
 * ══════════════════════════════════════════════════════════════════════ */

/** คำสั่ง deploy ที่ **ไม่ได้ระบุชื่อฟังก์ชัน** (ตามด้วย flag ล้วน หรือไม่ตามด้วยอะไรเลย) */
function bulkDeployCommands(yml: string): string[] {
  return [...yml.matchAll(/supabase functions deploy([^\n]*)/g)]
    .map((m) => m[1].trim())
    .filter((rest) => rest === '' || rest.startsWith('-'));
}

describe('🔴 deploy edge function ต้องระบุชื่อเสมอ (ledger #104)', () => {
  const body = stripComments(fnDeployYml);

  it('ไม่มีคำสั่ง deploy ที่ปล่อยให้ CLI เลือกเองทั้งโฟลเดอร์', () => {
    expect(bulkDeployCommands(body), 'เจอ bulk deploy = ของที่ไม่เคยขึ้น production จะขึ้นเอง').toEqual([]);
  });

  it('ด่านนี้จับของผิดได้จริง (ตัวอย่างสังเคราะห์ — กันเทสต์ที่ผ่านเพราะไม่ได้ตรวจอะไร)', () => {
    expect(bulkDeployCommands('run: supabase functions deploy\n')).toHaveLength(1);
    expect(bulkDeployCommands('run: supabase functions deploy --project-ref abc\n')).toHaveLength(1);
    expect(bulkDeployCommands('run: supabase functions deploy --yes\n')).toHaveLength(1);
    expect(bulkDeployCommands('run: supabase functions deploy "$fn" --remote=x --yes\n')).toHaveLength(0);
  });

  it('ต้องสั่งแบบไม่ถามยืนยัน — stdout ของ CI ไม่ใช่ terminal ⇒ ถามแล้วล้ม', () => {
    expect(body).toMatch(/supabase functions deploy[^\n]*--yes/);
  });

  it('ห้ามใช้ --project-ref ที่ถูกประกาศเลิกใช้ (จะถูกถอดใน CLI v4 · เราปัก version: latest)', () => {
    expect(body, 'ปัก latest + ใช้ flag ที่จะถูกถอด = พังเองวันหนึ่งโดยไม่มีใครแตะอะไร')
      .not.toContain('--project-ref');
  });

  it('ต้อง checkout ลึกพอจะเทียบคอมมิตก่อนหน้าได้ (ไม่งั้นหา "อะไรเปลี่ยน" ไม่ได้)', () => {
    expect(body).toMatch(/fetch-depth:\s*0/);
  });
});
