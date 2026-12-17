import { useState, useMemo, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { BRAND, COMPANY, AUTH } from '../config';
import { track } from '../lib/analytics';
import { completeQuickcheckSignup, rememberQuickcheckSignup, trackQuickcheckStep } from '../lib/quickcheckSignupFunnel';
import LegalLinks from './LegalLinks';
import { pickNudgeVariant, buildNudge } from '../lib/authNudge';
import AuthNudge from './AuthNudge';
import { lineLoginEnabled, startLineLogin } from '../lib/lineLogin';
import { authRedirectOrigin } from '../lib/seo';

type Mode = 'signin' | 'signup';
type Method = 'email' | 'phone';

/** แปล error จาก Supabase auth เป็นไทยที่บอกทางออก — ลด drop-off ตอน onboarding
 *  (คืน null ถ้าไม่มี mapping เฉพาะ → ใช้ข้อความเดิม) */
function thaiAuthError(raw: string): string | null {
  const m = raw.toLowerCase();
  if (m.includes('invalid login credentials'))
    return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง — ลืมรหัส? ใช้ปุ่ม Magic Link ด้านล่างเข้าได้เลย';
  if (m.includes('email not confirmed'))
    return 'ยังไม่ได้ยืนยันอีเมล — เช็กกล่องจดหมาย/Spam หรือกด Magic Link ด้านล่าง';
  if (m.includes('email rate limit') || m.includes('rate limit'))
    return 'ขออีเมลถี่เกินไป รอสักครู่แล้วลองใหม่อีกครั้งครับ';
  if (m.includes('unsupported phone provider') || m.includes('sms'))
    return 'ระบบ SMS ยังไม่พร้อมตอนนี้ — เข้าสู่ระบบด้วยอีเมล (แท็บ ✉️ อีเมล) ได้เลยครับ';
  return null;
}

/** แปลงเบอร์ไทยเป็นรูปแบบสากล E.164 (+66...) — คืน null ถ้ารูปแบบไม่ถูก */
function toE164Thai(raw: string): string | null {
  const d = raw.replace(/[^\d+]/g, '');
  if (/^\+\d{8,15}$/.test(d)) return d;              // ใส่ +รหัสประเทศมาแล้ว
  if (/^0\d{9}$/.test(d)) return '+66' + d.slice(1);  // 0812345678 → +66812345678
  if (/^66\d{9}$/.test(d)) return '+' + d;            // 66812345678 → +66812345678
  return null;
}

export default function Auth({ onBack, quickcheckSignup = false }: { onBack?: () => void; quickcheckSignup?: boolean } = {}) {
  const [mode, setMode] = useState<Mode>(quickcheckSignup ? 'signup' : 'signin');
  const [method, setMethod] = useState<Method>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'err' | 'ok'; text: string } | null>(null);
  // อีเมลที่สมัครแล้วรอยืนยัน (โชว์ปุ่มส่งอีเมลอีกครั้ง + เตือนเช็ก spam) — ลด drop-off จุดตันใหญ่สุดของ onboarding
  const [pendingConfirm, setPendingConfirm] = useState<string | null>(null);

  // Authentic nudge: เลือก "มุมอารมณ์" แบบ deterministic แล้ววัดผลว่ามุมไหนแปลงจริง (GA)
  const variant = useMemo(() => pickNudgeVariant(Math.floor(Date.now() / 86400000)), []);
  const nudge = useMemo(() => buildNudge(variant), [variant]);
  useEffect(() => { track('nudge_shown', { variant }); }, [variant]);

  useEffect(() => {
    if (quickcheckSignup && mode === 'signup' && method === 'email' && !pendingConfirm) {
      trackQuickcheckStep('signup_form_open');
    }
  }, [quickcheckSignup, mode, method, pendingConfirm]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMsg(null);
    try {
      if (mode === 'signup') {
        track('nudge_cta', { variant });   // วัดว่ามุมอารมณ์นี้นำสู่การสมัครจริง
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: authRedirectOrigin() },  // กันลิงก์ยืนยันเด้งไป preview ที่ตาย (404)
        });
        if (error) {
          // อีเมลนี้มีบัญชีแล้ว → พาไปแท็บ "เข้าสู่ระบบ" แทน ไม่ทิ้งลูกค้าค้างที่ error อังกฤษ
          if (/already registered|already been registered|user already exists/i.test(error.message)) {
            setMode('signin');
            track('signup_existing_redirect', {});
            setMsg({ type: 'ok', text: 'อีเมลนี้มีบัญชีอยู่แล้ว — กรอกรหัสผ่านแล้วกด “เข้าสู่ระบบ” ได้เลย (ลืมรหัส? ใช้ปุ่ม Magic Link ด้านล่าง)' });
            return;
          }
          throw error;
        }
        if (quickcheckSignup && data.user && (data.session || data.user.identities?.length)) {
          rememberQuickcheckSignup(data.user.id);
          if (data.session) completeQuickcheckSignup(data.session.user);
        }
        if (data.session) {
          // Confirm email ปิด → ล็อกอินทันที (App จับ session เอง) ไม่ต้องรออีเมล
          track('signup_instant', {});
        } else {
          // ต้องยืนยันอีเมล → โชว์สถานะรอยืนยัน + ปุ่มส่งอีกครั้ง (กันผู้ใช้ค้างเงียบ ๆ)
          setPendingConfirm(email);
          track('signup_pending_confirm', {});
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        // เข้าสู่ระบบสำเร็จ — App จะจับ session เปลี่ยนเอง
      }
    } catch (err) {
      const raw = (err as Error).message || 'เกิดข้อผิดพลาด';
      setMsg({ type: 'err', text: thaiAuthError(raw) ?? raw });
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirm() {
    if (!supabase || !pendingConfirm) return;
    setBusy(true); setMsg(null);
    const { error } = await supabase.auth.resend({
      type: 'signup', email: pendingConfirm,
      options: { emailRedirectTo: authRedirectOrigin() },
    });
    setBusy(false);
    track('signup_resend_confirm', {});
    setMsg(error
      ? { type: 'err', text: thaiAuthError(error.message) ?? error.message ?? 'ส่งอีเมลไม่สำเร็จ' }
      : { type: 'ok', text: 'ส่งอีเมลยืนยันอีกครั้งแล้ว — เช็กกล่องจดหมาย + โฟลเดอร์ Spam/Junk' });
  }

  async function magicLink() {
    if (!supabase || !email) { setMsg({ type: 'err', text: 'กรอกอีเมลก่อน' }); return; }
    setBusy(true); setMsg(null);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: authRedirectOrigin() },  // บังคับเด้งกลับ production ไม่ใช่ preview ที่ตาย
    });
    setBusy(false);
    setMsg(error
      ? { type: 'err', text: thaiAuthError(error.message) ?? error.message }
      : { type: 'ok', text: 'ส่งลิงก์เข้าสู่ระบบไปที่อีเมลแล้ว — เช็กกล่องจดหมาย + โฟลเดอร์ Spam/Junk' });
  }

  // ── เข้าสู่ระบบด้วยเบอร์โทร (OTP ทาง SMS) ── (login และ signup ใช้ flow เดียวกัน)
  async function sendPhoneOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const e164 = toE164Thai(phone);
    if (!e164) { setMsg({ type: 'err', text: 'กรอกเบอร์มือถือให้ถูกต้อง เช่น 0812345678' }); return; }
    setBusy(true); setMsg(null);
    try {
      const { error } = await supabase.auth.signInWithOtp({ phone: e164 });
      if (error) throw error;
      setOtpSent(true);
      track('phone_otp_sent', {});
      setMsg({ type: 'ok', text: `ส่งรหัส OTP ไปที่ ${e164} แล้ว — กรอกรหัส 6 หลักด้านล่าง` });
    } catch (err) {
      setMsg({ type: 'err', text: (err as Error).message || 'ส่ง OTP ไม่สำเร็จ (ระบบ SMS อาจยังไม่พร้อม)' });
    } finally {
      setBusy(false);
    }
  }

  async function verifyPhoneOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const e164 = toE164Thai(phone);
    if (!e164) { setMsg({ type: 'err', text: 'เบอร์ไม่ถูกต้อง' }); return; }
    setBusy(true); setMsg(null);
    try {
      const { error } = await supabase.auth.verifyOtp({ phone: e164, token: otp.trim(), type: 'sms' });
      if (error) throw error;
      track('phone_otp_verified', {});
      // สำเร็จ — App จะจับ session เปลี่ยนเอง
    } catch (err) {
      setMsg({ type: 'err', text: (err as Error).message || 'รหัส OTP ไม่ถูกต้องหรือหมดอายุ' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        {onBack && (
          <button type="button" className="auth-back" onClick={onBack}>← กลับหน้าแรก</button>
        )}
        <div className="auth-brand">{BRAND.product}</div>
        <div className="auth-sub">{BRAND.tagline}</div>

        {pendingConfirm ? (
          <div className="auth-pending">
            <div className="auth-pending-ico">📩</div>
            <div className="auth-pending-title">ยืนยันอีเมลอีก 1 ขั้น</div>
            <div className="auth-pending-text">
              เราส่งลิงก์ยืนยันไปที่ <b>{pendingConfirm}</b><br />
              กดลิงก์ในอีเมลเพื่อเข้าใช้งาน — <b>ถ้าไม่เจอ ลองเช็กโฟลเดอร์ Spam/Junk</b>
            </div>
            {msg && <div className={`auth-msg ${msg.type}`}>{msg.text}</div>}
            <button type="button" className="auth-submit" onClick={resendConfirm} disabled={busy}>
              {busy ? 'กำลังส่ง…' : 'ส่งอีเมลยืนยันอีกครั้ง'}
            </button>
            <button type="button" className="auth-alt" onClick={() => { setPendingConfirm(null); setMsg(null); }}>
              ← ใช้อีเมลอื่น / กลับไปเข้าสู่ระบบ
            </button>
          </div>
        ) : (
        <>
        <AuthNudge nudge={nudge} />

        {/* เข้าสู่ระบบด้วย LINE (ปุ่มเด่น — คนไทยสะดวกสุด) แสดงเมื่อเปิดใช้งาน */}
        {lineLoginEnabled() && (
          <>
            <button type="button" className="auth-line" onClick={() => { track('line_login_click', {}); startLineLogin(); }}>
              <span className="auth-line-ico">LINE</span> เข้าสู่ระบบด้วย LINE
            </button>
            <div className="auth-or"><span>หรือ</span></div>
          </>
        )}

        {/* สลับวิธีเข้าสู่ระบบ: อีเมล / เบอร์โทร (เบอร์โทรโชว์เมื่อ SMS provider พร้อมเท่านั้น) */}
        {AUTH.phoneOtp && (
          <div className="auth-method">
            <button type="button" className={method === 'email' ? 'active' : ''}
              onClick={() => { setMethod('email'); setMsg(null); }}>✉️ อีเมล</button>
            <button type="button" className={method === 'phone' ? 'active' : ''}
              onClick={() => { setMethod('phone'); setMsg(null); setOtpSent(false); }}>📱 เบอร์โทร</button>
          </div>
        )}

        {method === 'email' ? (
          <>
            <div className="auth-tabs">
              <button className={mode === 'signin' ? 'active' : ''} onClick={() => { setMode('signin'); setMsg(null); }}>เข้าสู่ระบบ</button>
              {/* 🔴 เดิมเขียนว่า "เปิดพื้นที่ทำงาน" — ผู้ใช้จริงหาแท็บสมัครไม่เจอ (20 ส.ค. 2569)
                  เจ้าของระบบเองยังกดผิดไปแท็บ "เข้าสู่ระบบ" แล้วเจอ "อีเมลหรือรหัสผ่านไม่ถูกต้อง"
                  ทั้งที่ยังไม่เคยมีบัญชี → เข้าใจว่าระบบจำรหัสผ่านไม่ได้
                  ⇒ ปุ่มต้องใช้คำที่คนคาดหวัง ไม่ใช่คำที่เราคิดว่าเท่ */}
              <button className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setMsg(null); }}>สมัครสมาชิก</button>
            </div>

            {/* บอกก่อนว่าต้องกรอกอะไรบ้าง — คนกดเข้ามาแล้วเจอฟอร์มโดยไม่รู้ว่ายาวแค่ไหน จะกดปิด
                (จุดร่วงที่สองจากผลวัดจริง: กดปุ่มแล้วไม่สมัคร) */}
            {mode === 'signup' && (
              <div className="auth-expect">
                กรอก <b>อีเมลและรหัสผ่าน</b> · หากได้รับอีเมลยืนยัน ให้กดลิงก์เพื่อเริ่มใช้งาน<br />
                ไม่ต้องใช้บัตรเครดิต · ฟรี 15 วัน · ยกเลิกเมื่อไหร่ก็ได้
              </div>
            )}

            <form onSubmit={submit} className="auth-form">
              <label>อีเมล
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" placeholder="you@company.co.th" />
              </label>
              <label>รหัสผ่าน
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder="อย่างน้อย 6 ตัวอักษร" />
              </label>

              {msg && <div className={`auth-msg ${msg.type}`}>{msg.text}</div>}

              <button type="submit" className="auth-submit" disabled={busy}>
                {busy ? 'กำลังดำเนินการ…' : mode === 'signup' ? 'เริ่มใช้งานเลย — ฟรี 15 วัน' : 'เข้าสู่ระบบ'}
              </button>
            </form>

            <button className="auth-magic" onClick={magicLink} disabled={busy}>ส่งลิงก์เข้าสู่ระบบทางอีเมล (Magic Link)</button>
          </>
        ) : (
          <form onSubmit={otpSent ? verifyPhoneOtp : sendPhoneOtp} className="auth-form">
            <label>เบอร์มือถือ
              <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} required autoComplete="tel"
                placeholder="0812345678" disabled={otpSent} inputMode="tel" />
            </label>
            {otpSent && (
              <label>รหัส OTP (6 หลัก)
                <input type="text" value={otp} onChange={e => setOtp(e.target.value)} required
                  autoComplete="one-time-code" inputMode="numeric" maxLength={6} placeholder="______" />
              </label>
            )}

            {msg && <div className={`auth-msg ${msg.type}`}>{msg.text}</div>}

            <button type="submit" className="auth-submit" disabled={busy}>
              {busy ? 'กำลังดำเนินการ…' : otpSent ? 'ยืนยันรหัส OTP' : 'ส่งรหัส OTP ทาง SMS'}
            </button>
            {otpSent && (
              <button type="button" className="auth-magic" onClick={() => { setOtpSent(false); setOtp(''); setMsg(null); }}>
                ← แก้เบอร์ / ส่งรหัสใหม่
              </button>
            )}
            <div className="auth-hint">เข้าสู่ระบบ/สมัครด้วยเบอร์เดียว — ไม่ต้องตั้งรหัสผ่าน</div>
          </form>
        )}
        </>
        )}

        <div className="auth-company">
          ให้บริการโดย {COMPANY.nameTh}<br/>
          <a href={COMPANY.website} target="_blank" rel="noreferrer">{COMPANY.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a> · โทร {COMPANY.tel}<br/>
          <span className="auth-legal-links"><LegalLinks /></span>
        </div>
      </div>
    </div>
  );
}
