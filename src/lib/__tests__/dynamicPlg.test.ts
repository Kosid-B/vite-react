import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CATEGORY_SEG, FALLBACK_SEG, segForCategory, segForSlug, blogCtaHref } from '../ctaContext';
import { START_HEROES, startHeroFor } from '../startHero';
import { HERO_VARIANTS, segmentFor, homeHrefFor } from '../heroVariant';
import { BLOG_POSTS } from '../blogData';
import { blogPostHtml } from '../seoData';

/* ══════════════════════════════════════════════════════════════════════
 * สัญญา Dynamic PLG — "ระบบต้องเปลี่ยนตามคนที่ใช้ ไม่ใช่พูดกับทุกคนเหมือนกัน"
 *
 * เคยพลาดจริง (16 ส.ค. 2569): คนอ่านบทความเรื่องราคาจนจบแล้วกด CTA
 *   → ตกหน้า /start ที่พาดหัวว่า "ไม่มีใครจ้าง" ซึ่งไม่เกี่ยวกับเขาเลย
 *   บริบทที่หามาได้ยากที่สุดถูกทิ้งตรงจุดที่มันมีค่าที่สุด
 *
 * เทสต์ชุดนี้บังคับ "ทั้งสายส่ง" ไม่ใช่แค่ปลายใดปลายหนึ่ง:
 *   บทความ → CTA ต้องพก seg → หน้าปลายทางต้องมีพาดหัวของ seg นั้นจริง
 * ══════════════════════════════════════════════════════════════════════ */

const ORIGIN = 'https://ceoaithailand.org';
const HERO_SEGS = Object.keys(HERO_VARIANTS) as (keyof typeof HERO_VARIANTS)[];

describe('บริบทต้องเดินทางไปกับผู้ใช้ (ไม่ตกหล่นระหว่างหน้า)', () => {
  it('ทุกบทความมี CTA ที่พก seg + from ไปด้วย', () => {
    for (const p of BLOG_POSTS) {
      const html = blogPostHtml(ORIGIN, p.slug)!;
      const cta = (html.match(/class="cta" href="([^"]*)"/) ?? [])[1] ?? '';
      expect(cta, `${p.slug} CTA ไม่มี seg`).toContain('seg=');
      expect(cta, `${p.slug} CTA ไม่มี from`).toContain(`from=blog_${p.slug}`);
    }
  });

  it('seg ที่ CTA ส่งไป ต้องเป็นค่าที่ segmentFor อ่านออกจริง', () => {
    for (const p of BLOG_POSTS) {
      const seg = segForSlug(p.slug);
      expect(segmentFor(`?seg=${seg}`), `${p.slug} → segmentFor อ่าน seg=${seg} ไม่ออก`).toBe(seg);
    }
  });

  it('ทุก seg ที่ส่งไป ปลายทางต้องมีพาดหัวของตัวเอง (ส่งไปแล้วปลายทางไม่ใช้ = เท่ากับไม่ได้ส่ง)', () => {
    const sent = new Set(BLOG_POSTS.map(p => segForSlug(p.slug)));
    for (const seg of sent) {
      expect(startHeroFor(seg), `ส่ง seg=${seg} ไปแต่ /start ไม่มีพาดหัวของ seg นี้`).toBeTruthy();
    }
  });

  it('ทุกหมวดบทความที่มีอยู่จริง ถูกจับคู่ไว้แล้ว (ไม่ตกไป fallback เงียบ ๆ)', () => {
    const unmapped = [...new Set(BLOG_POSTS.map(p => p.category))].filter(c => !CATEGORY_SEG[c]);
    expect(unmapped, `หมวดที่ยังไม่จับคู่ seg: ${unmapped.join(', ')}`).toEqual([]);
    expect(segForCategory('หมวดที่ไม่มีจริง')).toBe(FALLBACK_SEG);
  });

  it('ทุก seg ในตารางเป็น seg ที่ระบบรู้จัก และมีค่าตั้งต้นเสมอ', () => {
    for (const seg of Object.keys(CATEGORY_SEG)) expect(HERO_VARIANTS[CATEGORY_SEG[seg]]).toBeTruthy();
    // เปลี่ยน 16 ส.ค. 2569: 'default' ต้องมีพาดหัวของตัวเอง เพราะคนที่เราไม่รู้ที่มา
    // ต้องเจอข้อความที่ตรงกับผู้ชมส่วนใหญ่จริง (เจ้าของธุรกิจ 35-65) ไม่ใช่ข้อความกลาง ๆ
    expect(startHeroFor('default'), 'ไม่มีพาดหัวค่าตั้งต้น = คนที่ไม่รู้ที่มาจะไม่เห็นอะไรเลย').toBeTruthy();
    expect(startHeroFor('default')!.h1).not.toContain('ไม่มีใครจ้าง');
  });

  it('blogCtaHref เข้ารหัส query ถูกต้อง', () => {
    // บทความที่ยังไปหน้า Landing ตามปกติ
    expect(blogCtaHref(ORIGIN, 'first-customers-no-ads', 'การตลาด'))
      .toBe(`${ORIGIN}/start?seg=seller&from=blog_first-customers-no-ads`);
    // บทความที่ CTA สัญญาว่า "จะได้คำนวณ" → ไปเครื่องมือ (19 ส.ค. 2569)
    // แต่ยังต้องพก seg + from ครบเหมือนเดิม แล้วค่อยต่อ utm
    expect(blogCtaHref(ORIGIN, 'pricing-no-loss', 'การเงิน & ราคา')).toBe(
      `${ORIGIN}/calc?seg=seller&from=blog_pricing-no-loss` +
      `&utm_source=blog&utm_medium=article_cta&utm_campaign=pricing-no-loss`,
    );
  });
});

describe('พาดหัวที่เปลี่ยนตามคน ต้องไม่แลกความซื่อสัตย์', () => {
  const allText = Object.values(START_HEROES).flatMap(h => [h!.badge, h!.h1, h!.h1hl, ...h!.sub, ...h!.chips]);

  it('ห้ามมีตัวเลขสถิติที่ไม่มีแหล่ง (เลข 3 หลักขึ้นไป หรือเลขคั่นจุลภาค)', () => {
    for (const t of allText) {
      expect(t, `มีตัวเลขที่อ้างไม่ได้: "${t}"`).not.toMatch(/\d{3,}|\d,\d/);
    }
  });

  it('ห้ามสัญญาผลลัพธ์ทางธุรกิจ หรืออ้างค่าเฉลี่ยตลาดที่เราไม่มี', () => {
    const joined = allText.join(' ');
    for (const bad of ['การันตี', 'รับรองว่า', 'ยอดขายเพิ่มแน่นอน', 'ค่าเฉลี่ยอุตสาหกรรม', 'รวยแน่', 'ได้เงินแน่']) {
      expect(joined, `มีคำว่า "${bad}"`).not.toContain(bad);
    }
  });

  it('ทุกพาดหัวเริ่มจากปัญหาของเขา แล้วค่อยเสนอทางออก (h1 ≠ h1hl และมีเนื้อหาพอ)', () => {
    for (const [seg, h] of Object.entries(START_HEROES)) {
      expect(h!.h1, seg).not.toBe(h!.h1hl);
      expect(h!.sub.length, `${seg} คำอธิบายสั้นไป`).toBeGreaterThanOrEqual(2);
      expect(h!.chips.length, `${seg} ไม่มีชิปผลลัพธ์`).toBeGreaterThanOrEqual(3);
    }
  });

  it('ห้ามขึ้นต้นด้วยศัพท์มาตรฐานกับคนเริ่มธุรกิจ (iso-from-day-one)', () => {
    for (const [seg, h] of Object.entries(START_HEROES)) {
      for (const bad of ['ISO', 'ข้อกำหนด', 'มาตรฐานสากล']) {
        expect(h!.h1, `${seg} พาดหัวมีคำว่า ${bad}`).not.toContain(bad);
      }
    }
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * 🔴 hop สุดท้ายที่ไม่มีใครเฝ้า: `/start` → `/`
 *   `/start` ตัดสิน seg ได้ถูกต้องอยู่แล้ว แต่ปุ่มทุกปุ่มเขียนลิงก์ `/` เปล่า ๆ
 *   และ `/` คือ **หน้าเดียวที่บันทึกลง `landing_funnel`** (`/start` ไม่บันทึกเลย)
 *   ⇒ กลุ่มที่รู้แล้วถูกทิ้งที่ปุ่ม · ถูกบันทึกเป็น `default` · เห็นพาดหัวกลาง ๆ (ledger #74)
 * ══════════════════════════════════════════════════════════════════════════ */
describe('ปุ่มบน /start ต้องพากลุ่มไปถึงหน้าแรกด้วย', () => {
  const startRaw = readFileSync(resolve(__dirname, '../../pages/StartLanding.tsx'), 'utf8');
  /**
   * 🔴 **ต้องตัดคอมเมนต์ก่อนสแกน** (24 ธ.ค. 69 · ledger #123)
   *    ด่านนี้เคยอ่านซอร์ส **ดิบ** แล้ว `toContain` สตริงของการเรียกแบบเป๊ะตัวอักษร
   *    ⇒ พิสูจน์แล้วด้วย mutation ว่า **เอา argument ที่สองออกจากโค้ดจริง
   *      แล้วย้ายสตริงไปไว้ในคอมเมนต์ ด่านยังเขียว 13/13**
   *      นั่นคือท่อ attribution ขาด = บั๊กเดียวกับ ledger #73/#74 ที่ด่านนี้ตั้งมาเพื่อกัน
   * ⚠️ และต้อง **ทนการจัดรูป** — จับตัวอักษรเป๊ะทำให้ `prettier` ขึ้นบรรทัดใหม่
   *    หรือเปลี่ยนชื่อตัวแปรท้องถิ่น = แดงทั้งที่พฤติกรรมถูก ⇒ ด่านที่แดงผิดบ่อย คือด่านที่ถูกลบ
   *    (ข้อนี้มาจาก Codex review บน PR #494 — ช่องทางที่ `check-runs` มองไม่เห็น)
   */
  const startSrc = startRaw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  it('🔴 ห้ามมีลิงก์ `/` เปล่า ๆ เหลืออยู่ในหน้า /start', () => {
    expect(startSrc).not.toContain('href="/"');
  });

  it('🔴 ลิงก์กลับหน้าแรกต้องส่ง "ที่มาจริง" ต่อไปด้วย ไม่ใช่แค่ seg', () => {
    // จับการเรียกแบบทนการจัดรูป: ชื่อฟังก์ชัน + วงเล็บ แล้วอ่านรายการ argument ออกมา
    const call = startSrc.match(/homeHrefFor\s*\(([^)]*)\)/);
    expect(call, 'ไม่มีการเรียก homeHrefFor ในโค้ดจริง (คอมเมนต์ไม่นับ)').toBeTruthy();
    const args = call![1].split(',').map((a) => a.trim()).filter(Boolean);
    expect(args.length, `homeHrefFor ต้องรับ 2 argument · เจอ ${args.length}: ${call![1]}`).toBe(2);
    expect(args[0], 'argument แรกต้องเป็นกลุ่มที่รู้แล้ว').toMatch(/seg/);
    // argument ที่สองต้องเป็น **query string ของหน้าจริง** ไม่ใช่ค่าว่าง/ค่าคงที่
    expect(args[1], `argument ที่สองต้องอ้าง location.search · เจอ: ${args[1]}`).toMatch(/location\s*\.\s*search/);
  });

  it('ทุกลิงก์ที่พาไปหน้าแรก ใช้ homeHref ที่คำนวณจาก seg', () => {
    // นับให้ครบ — เหลือปุ่มเดียวที่ลืม ก็ยังทิ้งกลุ่มได้ทั้งกลุ่ม
    expect(startSrc).toContain('fromCalculator ? quickcheckSignupUrl(homeHref.slice(1)) : homeHref');
    expect((startSrc.match(/href=\{ctaHref\}/g) ?? []).length).toBeGreaterThanOrEqual(5);
  });

  it('🔴 ตัวด่านเองตัดคอมเมนต์จริง (ทดสอบด่าน ไม่ใช่เชื่อว่ามันทำงาน)', () => {
    expect(startRaw, 'ไฟล์จริงต้องมีคอมเมนต์ ไม่งั้นเทสต์นี้ไม่ได้ทดสอบอะไร').toMatch(/\/\//);
    const fake = "// homeHrefFor(seg, window.location.search)\nconst x = homeHrefFor(seg);";
    const stripped = fake.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    expect(stripped).not.toContain('window.location.search');
    expect(stripped).toContain('homeHrefFor(seg)');
    // และต้องไม่กินลิงก์ `https://…` ที่มี // อยู่กลางสตริง
    expect('const u = "https://x.test/a";'.replace(/(^|[^:])\/\/.*$/gm, '$1')).toContain('https://x.test/a');
  });

  it('seg ที่รู้แล้วต้องเดินทางต่อ · `default` ต้องไม่ถูกแต่งค่า', () => {
    for (const s of HERO_SEGS) {
      const href = homeHrefFor(s);
      if (s === 'default') expect(href).toBe('/');       // ไม่รู้ = ต้องไม่เขียนว่ารู้
      else expect(segmentFor(href.slice(1))).toBe(s);    // รู้ = ปลายทางต้องอ่านออกจริง
    }
  });
});
