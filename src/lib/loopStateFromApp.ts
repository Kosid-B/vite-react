/* loopStateFromApp — สะพาน AppData → LoopState (ADR-0021 · 8 ธ.ค. 2569)
 *
 * 🔴 ทำไมต้องมี: `moatLoop.loopBreak()` เขียนเสร็จเมื่อวานแต่ **ไม่มีใครเรียก**
 *    ⇒ เป็นเอนจินที่ถูกต้องและไม่เคยได้รับข้อมูลของใคร — ความผิดแบบเดียวกับที่
 *      `genomeFromApp` เคยปิดให้ `businessGenome` (ดูหัวไฟล์นั้น)
 *
 * 🔴 สองขั้นแรกของวงจรอยู่ **นอก** AppData (เป็นตารางฝั่งเซิร์ฟเวอร์: `marketing_events` ·
 *    `landing_funnel`) ⇒ ต้องส่งเข้ามา · ไม่ส่ง = `null` = **ตรวจไม่ได้** และวงจรค้างที่ขั้นแรก
 *    (fail-closed โดยตั้งใจ — ห้ามเดาว่าท่อทำงานเพราะแอปมีข้อมูลอื่นครบ)
 *
 * pure ทั้งไฟล์ · อ่านอย่างเดียว · ไม่แตะ schema
 */

import type { AppData } from '../types';
import { genomeStatus } from './businessGenome';
import { genomeFromApp } from './genomeFromApp';
import { outcomeLogSummary } from './outcomeLog';
import { MIN_GENOME_BRANCHES, type LoopState } from './moatLoop';

export interface ServerSideCounts {
  /** เหตุการณ์ที่ไหลเข้าท่อวัดในช่วงที่ดู — `null` = ตรวจไม่ได้ */
  behaviorEvents?: number | null;
  /** แถวหลักฐานมือหนึ่งในฐานของเราเอง (landing_funnel / quickcheck_submissions) */
  firstPartyRows?: number | null;
}

/** จำนวนกิ่งจีโนมที่กรอกครบ — อ่านจากของที่ผู้ใช้กรอกไว้แล้ว (Dynamic PLG: ห้ามถามซ้ำ) */
export function genomeBranchesComplete(d: AppData): number {
  return genomeStatus(genomeFromApp(d)).filter((b) => b.complete).length;
}

/** ผลลัพธ์จาก Outcome Tracker ของ BMC ที่ป้อนค่าจริงแล้ว
 *  ⚠️ นับเป็น "ผลลัพธ์" ได้ แต่ **ไม่นับเป็นบทเรียน** — `note` ไม่มีช่อง "รอบหน้าจะทำต่างจากเดิมอย่างไร"
 *     (เหตุผลเต็มอยู่หัวไฟล์ `outcomeLog.ts`) */
export function bmcOutcomesWithActual(d: AppData): number {
  return (d.businessModel?.outcomes ?? []).filter((o) => o.actual != null).length;
}

export function loopStateFromApp(d: AppData, server: ServerSideCounts = {}): LoopState {
  const branches = genomeBranchesComplete(d);
  const firstPartyRows = server.firstPartyRows ?? null;
  const log = outcomeLogSummary(d.outcomeLog);

  return {
    behaviorEvents: server.behaviorEvents ?? null,
    firstPartyRows,
    genomeBranchesComplete: branches,
    /* วินิจฉัยได้ก็ต่อเมื่อมีวัตถุดิบครบสองอย่าง: จีโนมพอ + หลักฐานมือหนึ่งที่นับได้
     * ⚠️ ไม่ได้ hardcode true — ถ้าต้นทางหายไป ค่านี้ตกเองตามลำดับของวงจร */
    diagnosisAvailable: branches >= MIN_GENOME_BRANCHES && firstPartyRows != null && firstPartyRows > 0,
    /** งานที่ยังไม่ปิด = มีสิ่งที่ลงมือได้ · ปิดหมดแล้ว = ต้องแปลงคอขวดเป็นงานใหม่ก่อน */
    nextActionReady: (d.actions ?? []).some((a) => !a.done),
    humanDecisions: (d.boardRoom?.decisions ?? []).length,
    outcomesRecorded: log.measured + bmcOutcomesWithActual(d),
    learningsWritten: log.learnings,
    rulesChangedByOutcome: log.rulesChanged,
  };
}
