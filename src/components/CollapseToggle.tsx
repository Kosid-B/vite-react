import { collapseLabel, collapseCaret } from '../lib/panelCollapse';

/**
 * ปุ่มยุบ/กางในหัวแผง — ใช้คลาสเดิม `.tool-collapse` ที่หน้า บริษัท AI มีอยู่ก่อนแล้ว
 * (ไม่สร้างหน้าตาปุ่มแบบที่สองในหน้าเดียวกัน)
 */
export function CollapseToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <>
      <button type="button" className="tool-collapse" onClick={onToggle}
        aria-expanded={open} title={open ? 'ยุบแผงนี้' : 'กางแผงนี้'}>
        {collapseCaret(open)}
      </button>
      <button type="button" className="tool-collapse-lbl" onClick={onToggle} aria-hidden="true" tabIndex={-1}>
        {collapseLabel(open)}
      </button>
    </>
  );
}
