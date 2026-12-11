import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  COLLAPSIBLE_PANELS, isPanelOpen, setPanelOpen, panelClass,
  collapseLabel, collapseCaret, type PanelId,
} from '../panelCollapse';

/**
 * ด่านของ "ยุบแผงที่ไม่ใช่งานหลัก" — ขั้น ⑤ ของงาน UX (11 ธ.ค. 2569)
 *
 * วัดก่อนลงมือ: หน้า `บริษัท AI` มือถือ 390×664 สูง **20,850px = 31.4 จอ** ·
 *   `.ai-panel` **18 อัน รวม 18,469px** = 89% ของหน้า ⇒ คอขวดคือทุกแผงกางพร้อมกัน
 * วัดหลังลงมือ: **12,160px = 18.3 จอ (−42%)** · แผงรวม 9,777px ·
 *   ตัวอักษรที่มองเห็นได้จริง **19,349 → 8,146** (−58%)
 * 🟢 กางหมดได้ **20,876px** (ก่อนทำ 20,850 + หัวปุ่ม 26px) ⇒ พิสูจน์ว่าไม่มีอะไรหาย
 * 🟢 จำสถานะข้ามการโหลดหน้าได้จริง — กาง C-Suite แล้วรีโหลด ยังกางอยู่ (13,751px)
 */

const ROOT = join(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const LIB = read('src/lib/panelCollapse.ts');
const TOGGLE = read('src/components/CollapseToggle.tsx');
const HOOK = read('src/components/usePanelCollapse.ts');
const CSS = read('src/index.css');

const WIRED: ReadonlyArray<readonly [string, PanelId, string]> = [
  ['src/components/CSuiteReports.tsx', 'csuite', 'ai-panel csuite'],
  ['src/components/SkillInvestmentPlan.tsx', 'hrdSkills', 'ai-panel sip'],
  ['src/components/PersonalBrand.tsx', 'personalBrand', 'ai-panel pbrand'],
  ['src/pages/AICompany.tsx', 'skillMarket', 'ai-panel skill-market'],
  ['src/components/SkillAdvisor.tsx', 'skillAdvisor', 'ai-panel sadv'],
];

beforeEach(() => { try { localStorage.clear(); } catch { /* ok */ } });
afterEach(() => { vi.restoreAllMocks(); });

describe('สถานะยุบ/กาง', () => {
  it('ยังไม่เคยแตะ ⇒ ใช้ค่าเริ่มต้นของแผงนั้น', () => {
    for (const [id, def] of Object.entries(COLLAPSIBLE_PANELS) as [PanelId, boolean][]) {
      expect(isPanelOpen(id), `${id} ค่าเริ่มต้น`).toBe(def);
    }
  });

  it('กดแล้วจำไว้ และไม่กระทบแผงอื่น', () => {
    setPanelOpen('csuite', true);
    expect(isPanelOpen('csuite')).toBe(true);
    expect(isPanelOpen('personalBrand')).toBe(COLLAPSIBLE_PANELS.personalBrand);
    setPanelOpen('csuite', false);
    expect(isPanelOpen('csuite')).toBe(false);
  });

  it('ค่าที่เก็บไว้เสียหาย ⇒ กลับไปใช้ค่าเริ่มต้น ไม่โยน error', () => {
    localStorage.setItem('ceoai_panel_open', '{ไม่ใช่ json');
    expect(() => isPanelOpen('csuite')).not.toThrow();
    expect(isPanelOpen('csuite')).toBe(COLLAPSIBLE_PANELS.csuite);
    localStorage.setItem('ceoai_panel_open', '"ข้อความเฉย ๆ"');
    expect(isPanelOpen('csuite')).toBe(COLLAPSIBLE_PANELS.csuite);
  });

  it('โหมดส่วนตัว (localStorage โยน error) ต้องไม่พังหน้าจอ', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    expect(isPanelOpen('csuite')).toBe(COLLAPSIBLE_PANELS.csuite);
    expect(() => setPanelOpen('csuite', true)).not.toThrow();
  });

  it('panelClass เติมคลาสยุบเฉพาะเมื่อปิด และไม่ทิ้งคลาสเดิม', () => {
    expect(panelClass('ai-panel csuite', true)).toBe('ai-panel csuite');
    expect(panelClass('ai-panel csuite', false)).toBe('ai-panel csuite is-collapsed');
  });

  it('คำบนปุ่มเป็นคำพูดเดียวกับแผงเครื่องมือที่มีอยู่ก่อน', () => {
    expect(collapseLabel(true)).toBe('ซ่อน');
    expect(collapseLabel(false)).toBe('ขยาย');
    expect(collapseCaret(true)).toBe('▾');
    expect(collapseCaret(false)).toBe('▸');
  });
});

describe('🔴 CSS — หัวแผงต้องเหลืออยู่ ไม่งั้นกางกลับไม่ได้', () => {
  const rule = CSS.match(/\.ai-panel\.is-collapsed\s*>\s*\*:not\(([^)]*)\)\s*\{[^}]*\}/);

  it('ยุบลูกทุกตัว ยกเว้นสิ่งที่ติดป้าย `.panel-head`', () => {
    expect(rule, 'ไม่พบกฎยุบแผง').not.toBeNull();
    expect(rule![1].trim()).toBe('.panel-head');
    expect(rule![0]).toMatch(/display:\s*none/);
  });

  /**
   * 🔴 ข้อยกเว้นต้องเป็น **ป้ายตัวเดียว** ไม่ใช่รายชื่อคลาสหัวแผงแต่ละแบบ
   *    รีโปมีหัวแผง 2 ธรรมเนียมที่สไตล์ต่างกันมาก (`.ai-panel-hd` 14px/600 กับ
   *    `.sadv-hd` 16px/800) ⇒ ไล่เพิ่มชื่อในกฎ = เน่าทุกครั้งที่มีหัวแบบใหม่
   *    และพังแบบเงียบที่สุด: ยุบแล้ว **กางกลับไม่ได้ตลอดกาล**
   */
  it('ป้ายไม่มีสไตล์ของตัวเอง — เป็นป้ายล้วน ไม่ใช่คลาสที่เปลี่ยนหน้าตา', () => {
    const decl = CSS.match(/(?:^|\})\s*\.panel-head\s*\{([^}]*)\}/);
    expect(decl, '`.panel-head` ต้องไม่มีกฎสไตล์ของตัวเอง').toBeNull();
  });

  it('🔴 ทุกแผงที่ยุบได้ ติดป้าย `.panel-head` ที่หัวแผงครบ', () => {
    for (const [path] of WIRED) {
      const src = read(path);
      expect(src, `${path} หัวแผงต้องมี panel-head ไม่งั้นยุบแล้วกางกลับไม่ได้`)
        .toMatch(/className=(?:"[^"]*\bpanel-head\b|\{`[^`]*\bpanel-head\b)/);
    }
  });
});

describe('🔴 ต่อสายจริงทุกแผง — ไม่ใช่เขียนกลไกทิ้งไว้', () => {
  for (const [path, id, base] of WIRED) {
    it(`${path} ← ${id}`, () => {
      const src = read(path);
      expect(src, 'ต้องเรียก usePanelCollapse ด้วย id ของตัวเอง').toContain(`usePanelCollapse('${id}')`);
      expect(src, 'ต้องใส่คลาสผ่าน panelClass').toContain(`panelClass("${base}"`);
      expect(src, 'ต้องมีปุ่มยุบในหัวแผง').toMatch(/<CollapseToggle open=\{[^}]+\} onToggle=\{[^}]+\} \/>/);
      expect(src, `ห้ามเหลือ className="${base}" แบบตายตัว`).not.toContain(`className="${base}"`);
    });
  }
});

describe('🔴 ต้องยุบด้วย CSS ไม่ใช่ถอดออกจาก React', () => {
  it('ไม่มีแผงไหนห่อเนื้อด้วย {open && …} — ของที่ถอดออกจะเสีย state และรัน effect ใหม่', () => {
    for (const [path] of WIRED) {
      const src = read(path);
      expect(src, `${path} ห้ามถอดเนื้อแผงออกจาก React`).not.toMatch(/\{\s*open\s*&&/);
    }
  });
});

describe('CollapseToggle — ใช้ของเดิม ไม่สร้างปุ่มแบบที่สอง', () => {
  it('ใช้คลาสเดิมที่หน้า บริษัท AI มีอยู่ก่อนแล้ว', () => {
    expect(TOGGLE).toContain('className="tool-collapse"');
    expect(TOGGLE).toContain('className="tool-collapse-lbl"');
    expect(CSS).toMatch(/\.tool-collapse\s*\{/);
  });

  it('บอกสถานะด้วย aria-expanded และไม่ให้ screen reader อ่านป้ายซ้ำ', () => {
    expect(TOGGLE).toMatch(/aria-expanded=\{open\}/);
    expect(TOGGLE).toMatch(/aria-hidden="true" tabIndex=\{-1\}/);
  });

  it('🔴 hook อยู่คนละไฟล์กับคอมโพเนนต์ — ไฟล์ที่ export ทั้งสองอย่างทำให้ react-refresh เตือน', () => {
    expect(HOOK).toMatch(/export function usePanelCollapse/);
    expect(TOGGLE).not.toMatch(/export function usePanelCollapse/);
    expect(TOGGLE).not.toMatch(/useState|useCallback/);
  });
});

describe('ตัวเลขที่วัดได้ต้องอยู่ในรีโป พร้อมวิธีนับ', () => {
  it('หัวไฟล์บันทึกค่าตั้งต้นที่วัดจริงไว้', () => {
    expect(LIB).toMatch(/20,850px = 31\.4 จอ/);
    expect(LIB).toMatch(/18 อัน รวม 18,469px/);
  });

  it('ทุก id ที่ลงทะเบียนมีไฟล์ต่อสายจริง — ไม่มี id ตาย', () => {
    const wiredIds = WIRED.map(([, id]) => id).sort();
    expect(Object.keys(COLLAPSIBLE_PANELS).sort()).toEqual(wiredIds);
  });

  it('ค่าเริ่มต้นเลือกจากหน้าที่ของแผง และบันทึกเหตุผลไว้', () => {
    expect(LIB).toMatch(/รายงาน\/ร้านค้า\/แผน/);
    expect(Object.values(COLLAPSIBLE_PANELS).every(v => v === false)).toBe(true);
  });
});
