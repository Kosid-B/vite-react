import { useCallback, useState } from 'react';
import { isPanelOpen, setPanelOpen, type PanelId } from '../lib/panelCollapse';

/** สถานะยุบ/กางของแผง พร้อมจำไว้ข้ามรอบ — อ่านค่าตั้งต้นครั้งเดียวตอน mount
 *  อยู่คนละไฟล์กับ `CollapseToggle.tsx` โดยตั้งใจ: ไฟล์ที่ export ทั้งคอมโพเนนต์และ hook
 *  ทำให้ react-refresh ทำงานไม่ครบ (lint เตือนจริง และเราไม่ทิ้งหนี้ที่ตัวเองสร้าง) */
export function usePanelCollapse(id: PanelId) {
  const [open, setOpen] = useState(() => isPanelOpen(id));
  const toggle = useCallback(() => {
    setOpen(v => { setPanelOpen(id, !v); return !v; });
  }, [id]);
  return { open, toggle };
}
