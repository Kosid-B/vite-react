import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loopView, unmeasurableSteps, EXPORT_NOTE } from '../valueLoopView';
import { VALUE_LOOP, MIN_GENOME_BRANCHES, type LoopState } from '../moatLoop';
import { GENOME_BRANCHES } from '../businessGenome';

/**
 * ด่านของแผงวงจรคุณค่า — ขั้น ③ ของงาน UX (11 ธ.ค. 2569)
 *
 * 🔴 ปิดช่องที่ CLAUDE.md เขียนไว้เอง: "moatLoop ยังไม่มี UI ⇒ ห้ามพูดว่าระบบวินิจฉัยวงจรให้ผู้ใช้แล้ว"
 *
 * 🔴 ที่วางแผง **ไม่ใช่เรื่องรสนิยม**: `EcosystemFlow` บน Dashboard เป็นรางสถานะ
 *    "ด่านฟีเจอร์ในแอป" ซึ่งคนละแกนกับ "ลำดับที่ข้อมูลไหล" แต่ชื่อคล้ายกันมาก
 *    ⇒ วางสองรางบนจอเดียว = ผู้ใช้แยกไม่ออก + เพิ่มตัวอักษรแทนที่จะลด
 *    ⇒ แผงนี้อยู่ที่ **ห้องบอร์ด** ต่อจาก OutcomeLogPanel (ที่ที่ขั้นท้ายของวงจรเกิดจริง)
 *
 * 🟢 contrast ที่วัดจริงในเบราว์เซอร์ (Chromium · ผสม alpha ตามชั้นจริง · 11 ธ.ค. 2569)
 *    ธีมเข้ม  — seg done 6.08 · stuck 11.53 · unknown 5.71 · pending 5.66 · tile 17.06
 *    ธีมสว่าง — seg done 4.90 · stuck 4.58 · unknown 6.52 · pending 4.51 · tile 16.65
 *    ⇒ ผ่าน 4.5 ทุกค่าในทั้งสองธีม
 *    ⚠️ ตัววัดรอบแรกให้ done = 1.00 เพราะ `getComputedStyle().backgroundColor` คืน rgba
 *       ที่ยังไม่ผสมกับพื้นหลังข้างล่าง ⇒ เทียบสีเขียวกับสีเขียวเอง (ledger #43)
 */

const ROOT = join(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const VIEW_SRC = read('src/lib/valueLoopView.ts');
const PANEL = read('src/components/ValueLoopPanel.tsx');
const CSS = read('src/index.css');
const DASHBOARD = read('src/pages/Dashboard.tsx');
const BOARDROOM = read('src/pages/BoardRoom.tsx');

const codeOnly = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, '``');

const EMPTY: LoopState = {
  behaviorEvents: null, firstPartyRows: null, genomeBranchesComplete: 0,
  diagnosisAvailable: false, nextActionReady: false, humanDecisions: 0,
  outcomesRecorded: 0, learningsWritten: 0, rulesChangedByOutcome: 0,
};

describe('unmeasurableSteps — null ≠ 0', () => {
  it('ไม่ส่งตัวเลขมา = ตรวจไม่ได้', () => {
    expect(unmeasurableSteps(EMPTY)).toEqual(['behavior', 'evidence']);
  });

  it('🔴 ส่ง 0 มา = **วัดแล้วได้ศูนย์** ไม่ใช่ตรวจไม่ได้ (zeroIsNotProof)', () => {
    expect(unmeasurableSteps({ ...EMPTY, behaviorEvents: 0, firstPartyRows: 0 })).toEqual([]);
  });

  it('วัดได้ข้างเดียวก็ต้องแยกออกจากกัน', () => {
    expect(unmeasurableSteps({ ...EMPTY, behaviorEvents: 5 })).toEqual(['evidence']);
  });
});

describe('loopView — สถานะต่อขั้น', () => {
  it('ครบทุกขั้นตามลำดับของ VALUE_LOOP ไม่ขาดไม่สลับ', () => {
    const v = loopView(EMPTY);
    expect(v.steps.map(s => s.key)).toEqual(VALUE_LOOP.map(s => s.key));
  });

  it('ยังไม่ส่งตัวเลขฝั่งเซิร์ฟเวอร์ ⇒ สองขั้นแรกเป็น unknown ที่เหลือ pending', () => {
    const v = loopView(EMPTY);
    expect(v.steps[0].status).toBe('unknown');
    expect(v.steps[1].status).toBe('unknown');
    expect(v.steps.slice(2).every(s => s.status === 'pending')).toBe(true);
    expect(v.counts).toEqual({ done: 0, stuck: 0, unknown: 2, pending: 7 });
  });

  it('ส่งตัวเลขจริงมาแล้ว แต่จีโนมไม่ถึงเกณฑ์ ⇒ ค้างที่ genome (ไม่ใช่ unknown)', () => {
    const v = loopView({ ...EMPTY, behaviorEvents: 12, firstPartyRows: 40, genomeBranchesComplete: MIN_GENOME_BRANCHES - 1 });
    expect(v.counts.unknown).toBe(0);
    expect(v.verdict.brokenAt).toBe('genome');
    expect(v.steps.find(s => s.key === 'genome')!.status).toBe('stuck');
    expect(v.steps.find(s => s.key === 'behavior')!.status).toBe('done');
  });

  it('วงจรครบ ⇒ ไม่มีขั้นที่ค้าง และ loopCloses', () => {
    const v = loopView({
      behaviorEvents: 50, firstPartyRows: 120, genomeBranchesComplete: GENOME_BRANCHES.length,
      diagnosisAvailable: true, nextActionReady: true, humanDecisions: 3,
      outcomesRecorded: 2, learningsWritten: 2, rulesChangedByOutcome: 1,
    });
    expect(v.verdict.loopCloses).toBe(true);
    expect(v.counts.stuck).toBe(0);
    expect(v.counts.done).toBe(VALUE_LOOP.length);
  });

  it('ทุกสถานะมีไอคอนและคำอ่านของตัวเอง — ห้ามสื่อด้วยสีเพียงอย่างเดียว', () => {
    const all = [loopView(EMPTY), loopView({ ...EMPTY, behaviorEvents: 1, firstPartyRows: 1 })]
      .flatMap(v => v.steps);
    const marks = new Map(all.map(s => [s.status, s.mark]));
    const labels = new Map(all.map(s => [s.status, s.statusLabel]));
    expect(new Set(marks.values()).size).toBe(marks.size);
    for (const [st, lbl] of labels) expect(lbl, `สถานะ ${st} ต้องมีคำอ่าน`).toBeTruthy();
  });
});

describe('ช่องสะสม — ตัวเลขต้องพาไปถึงของจริง', () => {
  const v = loopView(EMPTY);

  it('เพดานของจีโนม derive จาก GENOME_BRANCHES ไม่ใช่เลขตายตัว', () => {
    const g = v.tiles.find(t => t.key === 'genome')!;
    expect(g.of).toBe(GENOME_BRANCHES.length);
    expect(codeOnly(VIEW_SRC)).not.toMatch(/of:\s*8\b/);
  });

  it('🔴 ตัวนับที่ไม่มีเพดานต้องเป็น null — ห้ามแปลงเป็นเปอร์เซ็นต์', () => {
    for (const k of ['outcomes', 'learnings', 'rules'] as const) {
      expect(v.tiles.find(t => t.key === k)!.of).toBeNull();
    }
  });

  it('ทุกช่องมีหน้าปลายทาง', () => {
    for (const t of v.tiles) expect(t.goto).toBeTruthy();
  });

  it('พาข้อมูลออกได้ — lock-in ต้องเป็น "ย้ายแล้วเสียดาย"', () => {
    expect(EXPORT_NOTE).toMatch(/CSV|JSON/);
  });
});

describe('🔴 ห้ามมีคะแนนรวมของวงจร (บทเรียน brandVisibility.MAX_BLIND_RATIO)', () => {
  it('คืนสามจำนวนแยกกัน ไม่ใช่คะแนนเดียว', () => {
    const v = loopView(EMPTY);
    expect(Object.keys(v.counts).sort()).toEqual(['done', 'pending', 'stuck', 'unknown']);
    expect(v).not.toHaveProperty('score');
    expect(v).not.toHaveProperty('pct');
  });

  it('ไม่มีการหารด้วยจำนวนขั้นหรือคูณร้อยในโค้ดของระบบนี้', () => {
    for (const [name, src] of [['valueLoopView.ts', VIEW_SRC], ['ValueLoopPanel.tsx', PANEL]] as const) {
      const code = codeOnly(src);
      expect(code, `${name} ห้ามคิดเปอร์เซ็นต์ของวงจร`).not.toMatch(/\*\s*100/);
      expect(code, `${name} ห้ามหารด้วยจำนวนขั้น`).not.toMatch(/\/\s*VALUE_LOOP\.length/);
    }
  });
});

describe('ValueLoopPanel.tsx — ของที่พังเงียบได้', () => {
  it('ทุกชิ้นบนแถบมีคำอ่านสำหรับ screen reader และ tooltip', () => {
    expect(PANEL).toMatch(/aria-label=\{`\$\{s\.th\} — \$\{s\.statusLabel\}`\}/);
    expect(PANEL).toMatch(/title=\{`\$\{s\.th\} — \$\{s\.statusLabel\}`\}/);
  });

  it('มีมุมมองตาราง (รายชื่อขั้น + คำอ่านสถานะ) ไม่ใช่มีแต่แถบสี', () => {
    expect(PANEL).toMatch(/<ol className="vl-list">/);
    expect(PANEL).toMatch(/vl-li-st/);
  });

  it('ไอคอนบนแถบเป็น aria-hidden (คำอ่านอยู่ที่ชิ้นแม่แล้ว ไม่อ่านซ้ำ)', () => {
    expect(PANEL).toMatch(/className="vl-seg-mark" aria-hidden="true"/);
  });

  it('ไม่ส่ง server เข้ามาได้ และต้องแปลเป็น "ตรวจไม่ได้" ไม่ใช่ศูนย์', () => {
    expect(PANEL).toMatch(/server\?\s*:\s*ServerSideCounts/);
    expect(PANEL).toMatch(/server\s*\?\?\s*\{\}/);
  });
});

describe('🔴 ที่วางแผง — ห้ามไปอยู่ข้าง EcosystemFlow', () => {
  it('อยู่ที่ห้องบอร์ด ต่อจาก OutcomeLogPanel', () => {
    expect(BOARDROOM).toMatch(/import ValueLoopPanel/);
    expect(BOARDROOM).toMatch(/<OutcomeLogPanel[\s\S]{0,900}<ValueLoopPanel/);
  });

  it('ต้องไม่อยู่บน Dashboard (ที่ EcosystemFlow อยู่)', () => {
    expect(DASHBOARD).toMatch(/EcosystemFlow/);
    expect(DASHBOARD).not.toMatch(/ValueLoopPanel/);
  });
});

describe('CSS ของแผง — ธีมสว่าง/เข้มต้องอ่านออกทั้งคู่', () => {
  const block = CSS.slice(CSS.indexOf('.vl-wrap'), CSS.indexOf('.vl-foot') + 120);

  it('มีคลาสของทั้ง 4 สถานะบนแถบ', () => {
    for (const st of ['done', 'stuck', 'unknown', 'pending']) {
      expect(block, `ขาด .vl-seg.st-${st}`).toMatch(new RegExp(`\\.vl-seg\\.st-${st}\\s*\\{`));
    }
  });

  it('🔴 ห้ามเขียนสีตายตัวในแผงนี้เลย — ต้องเป็นโทเคนทั้งหมด (GOTCHA #4b)', () => {
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(block).not.toMatch(/rgba?\(\s*\d/);
  });

  it('ใช้คู่ `-text` สำหรับตัวหนังสือสถานะ ไม่ใช่สีแบรนด์ที่ไม่พลิกตามธีม', () => {
    expect(block).toMatch(/var\(--green-text\)/);
    expect(block).toMatch(/var\(--amber-text\)/);
  });

  it('ช่องว่าง 2px ระหว่างชิ้นที่ติดกัน และปลายแถบมน (mark spec)', () => {
    expect(block).toMatch(/\.vl-track\s*\{[^}]*gap:\s*2px/);
    expect(block).toMatch(/:first-child\s*\{\s*border-radius:/);
    expect(block).toMatch(/:last-child\s*\{\s*border-radius:/);
  });
});
