import type { AppData, PageId } from '../types';
import { loopStateFromApp, type ServerSideCounts } from '../lib/loopStateFromApp';
import { loopView, EXPORT_NOTE } from '../lib/valueLoopView';

/**
 * "วงจรของคุณหมุนถึงไหน · สะสมอะไรไว้แล้ว" — แผงภาพของ `moatLoop.VALUE_LOOP` 9 ขั้น
 *
 * 🔴 สถานะสื่อด้วย **ไอคอน + คำอ่าน** ไม่ใช่สีเพียงอย่างเดียว (คนตาบอดสี/พิมพ์ขาวดำต้องอ่านได้)
 * 🔴 **ไม่มีคะแนนรวม** — คืนสามจำนวนแยกกัน (ครบ/ค้าง/ตรวจไม่ได้)
 *    คะแนนที่เฉลี่ยช่องว่างเข้าไปคือตัวเลขที่อันตรายที่สุด (`brandVisibility.MAX_BLIND_RATIO`)
 * 🔴 สองขั้นแรกอยู่ฝั่งเซิร์ฟเวอร์ ⇒ ไม่ส่ง `server` เข้ามา = **ตรวจไม่ได้** ไม่ใช่ศูนย์
 * 🔴 ตัวเลขทุกช่องกดไปถึงหน้าที่ข้อมูลอยู่จริงได้ — ไม่ใช่ตัวเลขลอยที่พาไปไหนไม่ได้
 */
export default function ValueLoopPanel({
  data, onNavigate, server,
}: { data: AppData; onNavigate: (p: PageId) => void; server?: ServerSideCounts }) {
  const v = loopView(loopStateFromApp(data, server ?? {}));

  return (
    <section className="vl-wrap">
      <div className="vl-title">
        วงจรของคุณหมุนถึงไหน
        <span className="vl-counts">
          <span className="vl-c done">✓ ครบ {v.counts.done}</span>
          <span className="vl-c stuck">! ค้าง {v.counts.stuck}</span>
          {v.counts.unknown > 0 && <span className="vl-c unknown">? ตรวจไม่ได้ {v.counts.unknown}</span>}
        </span>
      </div>

      {/* แถบ 9 ขั้น — ช่องว่าง 2px ระหว่างชิ้นที่ติดกัน · ปลายแถบมน */}
      <div className="vl-track" role="list" aria-label="ขั้นของวงจรคุณค่า">
        {v.steps.map(s => (
          <div key={s.key} role="listitem" className={`vl-seg st-${s.status}`}
            title={`${s.th} — ${s.statusLabel}`} aria-label={`${s.th} — ${s.statusLabel}`}>
            <span className="vl-seg-mark" aria-hidden="true">{s.mark}</span>
          </div>
        ))}
      </div>

      {/* มุมมองตาราง: ชื่อขั้นเรียงตามลำดับ พร้อมคำอ่านสถานะ (ไม่พึ่งสี) */}
      <ol className="vl-list">
        {v.steps.map(s => (
          <li key={s.key} className={`vl-li st-${s.status}`}>
            <span className="vl-li-mark" aria-hidden="true">{s.mark}</span>
            <span className="vl-li-th">{s.th}</span>
            <span className="vl-li-st">{s.statusLabel}</span>
          </li>
        ))}
      </ol>

      {v.verdict.brokenAt ? (
        <div className="vl-next">
          <b>ขั้นต่อไป:</b> {v.verdict.nextBestAction}
          <div className="vl-must">⚠️ {v.verdict.mustNotConclude}</div>
        </div>
      ) : (
        <div className="vl-next"><b>วงจรหมุนครบรอบแล้ว</b> — ของที่สะสมไว้เริ่มกลายเป็นสินทรัพย์</div>
      )}

      <div className="vl-tiles">
        {v.tiles.map(t => (
          <button key={t.key} type="button" className="vl-tile" onClick={() => onNavigate(t.goto)}>
            <span className="vl-tile-num">
              {t.value}{t.of != null && <span className="vl-tile-of">/{t.of}</span>}
            </span>
            <span className="vl-tile-th">{t.th}</span>
          </button>
        ))}
      </div>

      <div className="vl-foot">{EXPORT_NOTE}</div>
    </section>
  );
}
