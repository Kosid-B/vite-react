import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface Law {
  name: string;
  desc: string;
}

interface Props {
  laws: Law[];
}

/**
 * Laws of UX reference, collapsed into one small "i" button.
 * Keeps the page clean (Miller's Law / Aesthetic-Usability) while the
 * explanation stays one click away for anyone who wants it.
 */
export default function LawsHint({ laws }: Props) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  // Keep the popover inside the viewport: the hint button can sit far to the
  // right of the meta row, which would push a left-anchored popover off screen.
  useLayoutEffect(() => {
    if (!open) { setShift(0); return; }
    function place() {
      const pop = popRef.current;
      if (!pop) return;
      const margin = 12;
      const prev = pop.style.transform;
      pop.style.transform = 'none';
      const rect = pop.getBoundingClientRect();
      pop.style.transform = prev;
      let next = 0;
      if (rect.right > window.innerWidth - margin) next = window.innerWidth - margin - rect.right;
      if (rect.left + next < margin) next = margin - rect.left;
      setShift(next);
    }
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span className="laws-hint" ref={wrapRef}>
      <button
        type="button"
        className={`laws-hint-btn ${open ? 'active' : ''}`}
        aria-expanded={open}
        aria-label={`Laws of UX ที่ใช้ในหน้านี้ (${laws.length})`}
        title="Laws of UX ที่ใช้ในหน้านี้"
        onClick={() => setOpen(v => !v)}
      >
        <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
          <path d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span className="laws-hint-count">{laws.length}</span>
      </button>
      {open && (
        <div
          className="laws-hint-pop"
          ref={popRef}
          style={shift ? { transform: `translateX(${shift}px)` } : undefined}
          role="dialog"
          aria-label="Laws of UX ที่ใช้ในหน้านี้"
        >
          <div className="laws-hint-pop-hd">Laws of UX ในหน้านี้</div>
          <ul className="laws-hint-list">
            {laws.map(law => (
              <li key={law.name}>
                <b>{law.name}</b>
                <span>{law.desc}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </span>
  );
}
