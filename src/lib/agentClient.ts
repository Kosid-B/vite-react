/**
 * Frontend client สำหรับ Cloudflare AI Agent
 * ใช้แทน Supabase Edge Function ai-assist ได้เลย
 */

export interface AgentResponse {
  summary: string;
  suggestions: string[];
}

let ws: WebSocket | null = null;
/** tenant/agent id ที่ ws ปัจจุบันต่ออยู่ — ใช้ตัดสินใจ reconnect เมื่อสลับผู้เช่า (แยกประวัติแชทต่อ workspace) */
let currentId: string | null = null;
let pendingResolve: ((r: AgentResponse) => void) | null = null;
let pendingReject:  ((e: Error) => void) | null = null;

/**
 * เมื่อเชื่อม WebSocket ไม่ได้ (เช่น deploy บน static host ที่ไม่มี Worker)
 * จะตั้ง flag นี้ให้ askAgent โยน error ทันที เพื่อให้ UI ตกไปใช้ Supabase fallback
 * โดยไม่ต้องเสียเวลาลอง WebSocket ซ้ำทุกครั้ง
 */
let agentUnavailable = false;

/** true ถ้าเคยเชื่อม Cloudflare Agent ไม่สำเร็จในเซสชันนี้ */
export function isAgentUnavailable(): boolean {
  return agentUnavailable;
}

function getAgentUrl(agentId = 'default'): string {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/api/agent/CeoAiAgent/${agentId}`;
}

function connect(agentId = 'default'): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(getAgentUrl(agentId));
    socket.onopen = () => resolve(socket);
    socket.onerror = () => { agentUnavailable = true; reject(new Error('WebSocket connection failed')); };
    socket.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as { type: string } & AgentResponse & { error?: string };
        if (msg.type === 'response' && pendingResolve) {
          pendingResolve({ summary: msg.summary, suggestions: msg.suggestions });
          pendingResolve = null; pendingReject = null;
        } else if (msg.type === 'error' && pendingReject) {
          pendingReject(new Error(msg.error ?? 'Agent error'));
          pendingResolve = null; pendingReject = null;
        }
      } catch {}
    };
    socket.onclose = () => { ws = null; currentId = null; };
  });
}

/** ส่งข้อความถึง AI Agent ผ่าน WebSocket และรอผลลัพธ์ */
export async function askAgent(opts: {
  text: string;
  page?: string;
  pageLabel?: string;
  context?: string;
  agentId?: string;
}): Promise<AgentResponse> {
  const id = opts.agentId ?? 'default';

  // fail เร็วถ้าเคยเชื่อมไม่ได้แล้ว → ให้ UI ตกไปใช้ fallback ทันที
  if (agentUnavailable) throw new Error('Cloudflare Agent unavailable');

  // reconnect ถ้ายังไม่ต่อ หรือสลับผู้เช่า (id เปลี่ยน) — กันประวัติแชทปนข้าม workspace
  if (!ws || ws.readyState !== WebSocket.OPEN || currentId !== id) {
    if (ws) { try { ws.close(); } catch {} ws = null; }
    ws = await connect(id);
    currentId = id;
  }

  return new Promise((resolve, reject) => {
    pendingResolve = resolve;
    pendingReject  = reject;
    setTimeout(() => {
      if (pendingReject) {
        pendingReject(new Error('Agent timeout'));
        pendingResolve = null; pendingReject = null;
      }
    }, 30_000);

    ws!.send(JSON.stringify({
      type: 'chat',
      text: opts.text,
      page: opts.page,
      pageLabel: opts.pageLabel,
      context: opts.context,
    }));
  });
}

/** ล้างประวัติแชทของผู้เช่า (agentId) — เรียกตอนลบ workspace เพื่อ purge ประวัติใน Durable Object (PDPA erasure) */
export async function clearAgentHistory(agentId: string): Promise<void> {
  if (agentUnavailable) return; // ไม่มี agent (static host) — ไม่มีอะไรต้องล้าง
  try {
    await fetch(`/api/agent/CeoAiAgent/${agentId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'clearHistory', args: [] }),
    });
  } catch { /* best-effort — การลบข้อมูลหลักทำที่ DB แล้ว */ }
}

/** REST fallback (ไม่ใช้ WebSocket) */
export async function askAgentRest(opts: {
  text: string;
  page?: string;
  pageLabel?: string;
  context?: string;
  agentId?: string;
}): Promise<AgentResponse> {
  const res = await fetch(`/api/agent/CeoAiAgent/${opts.agentId ?? 'default'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'ask', args: [opts.text, opts.page, opts.pageLabel, opts.context] }),
  });
  if (!res.ok) throw new Error(`Agent REST error: ${res.status}`);
  return res.json() as Promise<AgentResponse>;
}
