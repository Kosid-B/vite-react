import { describe, it, expect } from 'vitest';
import { INNOVATION_AGENT, INNOVATION_RULES, innovationInstruction } from '../innovationAgent';
import {
  INNOVATION_COMPONENTS, INNOVATION_STAGES, INNOVATION_SOURCES, emptyInnovation,
  type InnovationState,
} from '../innovationEngine';
import { DEFAULT_DATA } from '../../data';

const CLEAR: InnovationState = {
  confirmedProblems: 2,
  selectionCriteria: ['ทำได้ใน 14 วัน'],
  changePlan: true,
  ideas: [{
    id: 'i1', title: 'ขายชุดเดิมให้ออฟฟิศรายเดือน', newness: 'firm',
    benefitThb: 12000, benefitBasis: '20 กล่อง × 15 บาท × 20 วัน × 2 ที่',
    source: 'users', pType: 'position', degree: 'incremental', stage: 'launch',
    reason: 'ได้ลูกค้าที่สั่งซ้ำและกำไรคาดการณ์ได้', adopters: 12,
    absorptive: { acquisition: true, assimilation: true, transformation: true, exploitation: true },
  }],
};

describe('INNOVATION_AGENT (CINO)', () => {
  it('เป็น agent ครบ field + ขึ้นตรงต่อ CEO', () => {
    expect(INNOVATION_AGENT.id).toBe('a-cino');
    expect(INNOVATION_AGENT.role).toBe('CINO');
    expect(INNOVATION_AGENT.reportsTo).toBe('a-ceo');
    expect(INNOVATION_AGENT.mandate.length).toBeGreaterThan(0);
  });

  it('ถูกฝังในทีมเริ่มต้นของ data.ts (ไม่ใช่มีไฟล์แต่ไม่มีใครใช้)', () => {
    const ids = DEFAULT_DATA.aiCompany.agents.map((a) => a.id);
    expect(ids).toContain('a-cino');
    expect(new Set(ids).size).toBe(ids.length); // id ห้ามซ้ำกับใคร
  });

  it('mandate เข้ารหัสกฎที่แรงที่สุด — ห้ามเสนอไอเดียเพิ่มเมื่อคอขวดอยู่ขั้นอื่น', () => {
    expect(INNOVATION_AGENT.mandate).toContain('ห้ามเสนอให้คิดไอเดียเพิ่ม');
  });

  it('knowledgeBase derive จาก innovationEngine ที่เดียว (ไม่พิมพ์กฎซ้ำ)', () => {
    const kb = INNOVATION_AGENT.knowledgeBase ?? '';
    for (const c of INNOVATION_COMPONENTS) expect(kb).toContain(c.th);
    for (const s of INNOVATION_STAGES) expect(kb).toContain(s.th);
    expect(kb).toContain(INNOVATION_SOURCES[0].th);
    expect(kb).toContain('Zahra & George');
  });

  it('🔴 ห้ามอ้างว่าโมเดลถูกเทรน/fine-tune ด้วยเอกสาร', () => {
    const all = INNOVATION_AGENT.mandate + (INNOVATION_AGENT.knowledgeBase ?? '') + INNOVATION_RULES.join(' ');
    expect(all).not.toContain('fine-tune');
    expect(all).not.toContain('เทรนโมเดล');
  });
});

describe('innovationInstruction', () => {
  it('ไม่มีสภาพธุรกิจ → ยังพากรอบและกฎเข้า prompt', () => {
    const out = innovationInstruction({ topic: 'อยากทำแอปของร้าน' });
    expect(out).toContain('อยากทำแอปของร้าน');
    expect(out).toContain('CINO');
    expect(out).toContain('ห้ามเสนอให้คิดไอเดียเพิ่ม');
    expect(out).toContain('① คอขวดคือข้อไหน');
  });

  it('🔴 ติดคอขวด → prompt สั่งห้ามเสนอไอเดียใหม่ตรง ๆ', () => {
    const out = innovationInstruction({ topic: 'คิดไอเดียใหม่ 10 ข้อ', state: emptyInnovation() });
    expect(out).toContain('NO_CONFIRMED_PROBLEM');
    expect(out).toContain('ห้ามเสนอไอเดียใหม่ในคำตอบนี้');
  });

  it('ไม่ติดคอขวด → อนุญาตให้คิดเพิ่ม', () => {
    const out = innovationInstruction({ topic: 'หาโอกาสใหม่', state: CLEAR });
    expect(out).toContain('คิดไอเดียเพิ่มช่วยได้ในสถานะนี้');
    expect(out).not.toContain('ห้ามเสนอไอเดียใหม่ในคำตอบนี้');
  });

  it('ระบุประเภทมา → ติดไปใน prompt', () => {
    const out = innovationInstruction({ topic: 'x', pType: 'paradigm', degree: 'radical' });
    expect(out).toContain('paradigm × radical');
  });

  it('สั่งให้ตอบ 4 ส่วน และห้ามแต่งตัวเลข', () => {
    const out = innovationInstruction({ topic: 'x' });
    expect(out).toContain('ห้ามแต่งตัวเลข');
    expect(out).toContain('④ ใครต้องเปลี่ยนพฤติกรรม');
  });
});
