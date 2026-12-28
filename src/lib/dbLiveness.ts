/* ───────────────────────────────────────────────────────────────────────────
 * ฐานยังรับเขียนอยู่ไหม — ตรรกะล้วน ไม่มี I/O (ledger #126)
 *
 * 🔴 ปัญหาที่แก้: 22–24 ธ.ค. 2569 ฐาน production ถูก pause ~33 ชั่วโมงโดยไม่มีใครรู้
 *    `landing_funnel` และ `marketing_events` หยุดที่วินาทีเดียวกัน `2026-12-22 23:07:35`
 *    แต่ไม่มีใครเห็น เพราะด่านทุกตัวในรีโปตรวจ **โค้ดตอน build** ไม่มีตัวไหนตรวจ
 *    **สถานะตอนรันของฐาน**
 *
 * 🔴 ทำไมดู "แถวล่าสุด" แทนไม่ได้: ผู้เข้าชมจริง ~6 คน/วัน ⇒ การไม่มีแถวหลายชั่วโมง
 *    เป็นเรื่องปกติ ⇒ สัญญาณนั้นแยก "ไม่มีคนมา" ออกจาก "ท่อตาย" ไม่ได้เลย
 *    ซึ่งคือเหตุผลที่ 33 ชั่วโมงนั้นผ่านไปเงียบ ๆ
 *
 * ⚠️ `probe_db_write()` คืน `now()` ซึ่งเป็น **เวลาเริ่มทรานแซกชัน** ไม่ใช่เวลานาฬิกา
 *    ⇒ เรียกซ้ำใน statement เดียวได้ค่าเท่าเดิม (แต่ละ rpc ผ่าน HTTP = คนละทรานแซกชัน จึงไม่กระทบของจริง)
 *    🔴 บทเรียนตอนตรวจ: ผมเอา probe 2 ครั้งกับการอ่านตัวนับไว้ใน statement เดียว
 *       แล้วได้ `writes = 0` กับ timestamp ซ้ำ **ทั้งที่เขียนสำเร็จทั้งคู่** — เกือบสรุปว่า rpc พัง
 *
 * 🔑 หลักที่ทั้งไฟล์ยืนอยู่บน: **ตรวจไม่ได้ ≠ ปกติ** — `unknown` ต้องไม่ถูกนับเป็นเขียว
 *    (กฎเดียวกับ `receiving: null` ใน growthPdca และ `zeroIsNotProof` ใน decisionRules)
 * ─────────────────────────────────────────────────────────────────────────── */

/** probe ชนิดไหนที่ได้ผลมา — คำกล่าวอ้างคนละน้ำหนักกัน ห้ามปนกัน */
export type ProbeKind =
  /** เขียนจริงผ่าน rpc `probe_db_write()` — พิสูจน์ว่า "เขียนได้" */
  | 'write'
  /** อ่านอย่างเดียว — พิสูจน์แค่ว่า "ฐานตอบ" 🔴 ไม่ได้พิสูจน์ว่าเขียนได้ */
  | 'read'
  /** ยิงไม่ได้เลย (ไม่มี URL/คีย์) — ตรวจไม่ได้ */
  | 'none';

export type Verdict =
  /** 🟢 พิสูจน์แล้วว่าเขียนได้ */
  | 'writing'
  /** 🟡 ฐานตอบ แต่ยังไม่ได้พิสูจน์เรื่องการเขียน */
  | 'answering'
  /** 🔴 ยิงถึงแล้วแต่ฐานปฏิเสธ/ไม่ตอบ */
  | 'down'
  /** 🔴 ตรวจไม่ได้ — ห้ามอ่านว่าปกติ */
  | 'unknown';

export interface ProbeResult {
  kind: ProbeKind;
  /** true = probe สำเร็จ · false = ล้ม · null = ไม่ได้ยิง */
  ok: boolean | null;
  /** ข้อความจากปลายทาง (ถ้ามี) — ไว้บอกว่าทำไมล้ม */
  detail?: string;
  /** สถานะ HTTP ที่ได้ (ถ้ายิงถึง) */
  status?: number;
  /** เวลาที่ฐานบอกว่าเขียนสำเร็จ (จาก rpc) — ใช้แทน lastOkAt ได้ */
  at?: string;
}

export interface LivenessInput {
  probe: ProbeResult;
  /** เวลาที่ probe สำเร็จครั้งล่าสุดเท่าที่จำได้ (นอกฐาน) — null = ไม่เคยจำ */
  lastOkAt?: string | null;
  /** เวลาปัจจุบัน (ISO) */
  now: string;
}

export interface Liveness {
  verdict: Verdict;
  kind: ProbeKind;
  /** 🟢/🟡/🔴 สำหรับอ่านด้วยตา */
  light: '🟢' | '🟡' | '🔴';
  /** นานแค่ไหนแล้วตั้งแต่ probe สำเร็จครั้งล่าสุด (วินาที) · null = ไม่รู้ */
  staleSeconds: number | null;
  /** ประโยคเดียวที่พูดได้จริง — ห้ามพูดเกินหลักฐาน */
  says: string;
  /** สิ่งที่ผลนี้ **ไม่ได้** พิสูจน์ — กันการอ่านเกิน */
  doesNotProve: string[];
}

const MS = 1000;

function ageSeconds(from: string | null | undefined, now: string): number | null {
  if (!from) return null;
  const a = Date.parse(from);
  const b = Date.parse(now);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / MS));
}

/**
 * ตัดสินสถานะจากผล probe
 * 🔴 fail-closed: ไม่มีหลักฐาน = `unknown` ไม่ใช่ `writing`
 */
export function liveness(input: LivenessInput): Liveness {
  const { probe, now } = input;
  const stale = ageSeconds(input.lastOkAt ?? null, now);

  if (probe.ok === null || probe.kind === 'none') {
    return {
      verdict: 'unknown', kind: 'none', light: '🔴', staleSeconds: stale,
      says: 'ตรวจไม่ได้ — ยิง probe ไม่ได้เลย (ไม่มีปลายทางหรือคีย์)',
      doesNotProve: ['ไม่ได้แปลว่าฐานปกติ', 'ไม่ได้แปลว่าฐานล่ม'],
    };
  }

  if (probe.ok === false) {
    const why = probe.detail ? ` — ${probe.detail}` : '';
    return {
      verdict: 'down', kind: probe.kind, light: '🔴', staleSeconds: stale,
      says: `ฐานไม่รับคำสั่ง${why}`,
      doesNotProve: ['ยังไม่ได้บอกว่าเพราะอะไร (pause · โควตา · เครือข่าย) — ต้องเปิดดู'],
    };
  }

  if (probe.kind === 'write') {
    return {
      verdict: 'writing', kind: 'write', light: '🟢', staleSeconds: 0,
      says: 'เขียนลงฐานได้จริง ณ วินาทีนี้',
      doesNotProve: ['ไม่ได้บอกว่าช่วงที่ผ่านมาเขียนได้ตลอด', 'ไม่ได้บอกว่าแอปฝั่งผู้ใช้เขียนสำเร็จ'],
    };
  }

  return {
    verdict: 'answering', kind: 'read', light: '🟡', staleSeconds: 0,
    says: 'ฐานตอบการอ่านได้ — ยังไม่ได้พิสูจน์ว่าเขียนได้',
    doesNotProve: [
      '🔴 ไม่ได้พิสูจน์ว่าเขียนได้ — ฐานที่อ่านได้แต่เขียนไม่ได้จะผ่านด่านนี้',
      'ต้องมี rpc probe_db_write() ถึงจะยกเป็น write probe',
    ],
  };
}

/** นับเป็นเขียวได้เฉพาะ `writing` — `answering`/`unknown` ยังไม่ใช่ (fail-closed) */
export function isProven(l: Liveness): boolean {
  return l.verdict === 'writing';
}

/**
 * สถานะ HTTP ที่ด่านต้องตอบ — **200 เฉพาะเมื่อพิสูจน์แล้วว่าเขียนได้**
 *
 * 🔴 เหตุที่ต้องเป็นฟังก์ชันที่เทสต์ได้ ไม่ใช่เงื่อนไขฝังใน server.ts:
 *    รอบแรกผมเขียน `verdict === 'writing' || verdict === 'answering' ? 200 : 503`
 *    ⇒ ถ้า rpc `probe_db_write` หายไป (ถูกลบ/migration ถูกถอย) ท่อจะ **ถอยไปอ่านเงียบ ๆ**
 *      แล้วตอบ 200 ⇒ เครื่องมือเฝ้าที่ดูสถานะ HTTP อ่านว่าเขียว
 *      ทั้งที่ **ความสามารถในการเขียนไม่ได้ถูกตรวจอีกต่อไปแล้ว**
 *    = ความผิดชุดเดียวกับที่ PR นี้ตั้งใจฆ่า (ledger #118 `neutral` ≠ `success`)
 *    และเทสต์รอบแรกปล่อยผ่าน เพราะมันตรวจ **รูปร่างสตริงในไฟล์** ไม่ใช่ **พฤติกรรม**
 *
 * ⇒ ผูกกับ `isProven()` ที่เดียว: เพิ่มสถานะใหม่เมื่อไร ก็ยังปิดเองโดยปริยาย
 */
export function httpStatusFor(l: Liveness): 200 | 503 {
  return isProven(l) ? 200 : 503;
}

/** เกินเท่านี้ถือว่า "เงียบนานผิดปกติ" — ตั้งจากของจริง: ครั้งที่แล้วเงียบ 33 ชม. โดยไม่มีใครรู้ */
export const STALE_ALARM_SECONDS = 3 * 60 * 60;

/** `lastOkAt` เก่าเกินเกณฑ์ไหม · null = ไม่รู้ ⇒ ถือว่าเข้าข่ายเตือน (fail-closed) */
export function isStale(l: Liveness, limit = STALE_ALARM_SECONDS): boolean {
  if (l.staleSeconds === null) return true;
  return l.staleSeconds > limit;
}
