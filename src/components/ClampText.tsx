import { useEffect, useRef, useState, useCallback } from 'react';
import { isOverflowing, clampToggleLabel } from '../lib/clampText';

/**
 * ข้อความที่ย่อไว้ N บรรทัด แล้วกางได้ด้วยการแตะ — "ซ่อน ไม่ใช่ตัด"
 *
 * 🔴 ปุ่มขึ้นเฉพาะเมื่อ **เบราว์เซอร์ยืนยันว่าล้นจริง** (scrollHeight > clientHeight)
 *    ไม่ใช่เมื่อข้อความยาวเกินจำนวนอักขระที่เราเดา — เหตุผลเต็มอยู่ใน `lib/clampText.ts`
 * 🔴 วัดใหม่ทุกครั้งที่ความกว้างเปลี่ยน (หมุนจอ · ย่อหน้าต่าง · sidebar ยุบ/กาง)
 *    ด้วย ResizeObserver — ความกว้างต่างกัน จำนวนบรรทัดต่างกัน คำตอบจึงเปลี่ยนได้
 */
export function ClampText({ text, className = '' }: { text: string; className?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    // ต้องวัดตอน "ย่ออยู่" เท่านั้น — ตอนกางแล้ว scrollHeight = clientHeight เสมอ
    if (el.dataset.expanded === '1') return;
    setOverflow(isOverflowing({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
  }, []);

  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, text]);

  return (
    <>
      <div
        ref={ref}
        data-expanded={expanded ? '1' : '0'}
        className={`clamp-text${expanded ? ' is-open' : ''} ${className}`.trim()}
      >
        {text}
      </div>
      {overflow && (
        <button
          type="button"
          className="clamp-more"
          aria-expanded={expanded}
          onClick={() => setExpanded(v => !v)}
        >
          {clampToggleLabel(expanded)}
        </button>
      )}
    </>
  );
}
