import { useEffect } from 'react';
import LandingPage from './LandingPage';
import { quickcheckSignupUrl, trackQuickcheckStep } from '../lib/quickcheckSignupFunnel';
import { appendUtm, pickUtm } from '../lib/utmForward';

/* ===== Marketing Landing (หน้าแรก `/` สำหรับผู้ยังไม่ล็อกอิน) =====
 * เรนเดอร์ตรงจาก Root โดย "ไม่ผ่าน App" → ไม่โหลด @supabase/supabase-js (~44KB) และไม่โหลด index.css (~67KB)
 * เพราะ LandingPage ใช้ inline styles ล้วน + ลูก (IsmsBadge/CookieConsent) เป็น self-contained
 * ปุ่ม CTA พาเข้า App ผ่าน query param ?enter= (App อ่านตอน mount → showAuth / guest) */
export default function MarketingLanding({ openQuickcheckSignup }: { openQuickcheckSignup: (url: string) => void }) {
  useEffect(() => { trackQuickcheckStep('landing_view'); }, []);

  return (
    <LandingPage
      onGetStarted={() => { window.location.href = appendUtm('/?enter=auth', pickUtm(window.location.search)); }}
      onQuickcheckSignup={() => openQuickcheckSignup(quickcheckSignupUrl(window.location.search))}
      onTryGuest={() => { window.location.href = appendUtm('/?enter=guest', pickUtm(window.location.search)); }}
    />
  );
}
