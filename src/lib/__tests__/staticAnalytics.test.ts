import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { staticAnalyticsScript } from '../staticAnalytics';

function simulate(
  hostname: string, initialConsent: string, calculated: boolean | undefined,
  entersQuickcheck = false, session = new Map<string, string>(),
) {
  let consent = initialConsent;
  const listeners: Record<string, () => void> = {};
  const bar = { hidden: true };
  const scripts: { src?: string; async?: boolean }[] = [];
  const window = { dataLayer: [] as IArguments[] };
  const context = {
    window, URL,
    location: { hostname, href: `https://${hostname}/calc?price=99&cost=25&utm_source=tiktok&seg=seller` },
    localStorage: { getItem: () => consent, setItem: (_key: string, value: string) => { consent = value; } },
    sessionStorage: { getItem: (key: string) => session.get(key), setItem: (key: string, value: string) => session.set(key, value) },
    document: {
      referrer: `https://${hostname}/calc?price=50&cost=20`,
      getElementById: (id: string) => id === 'static-cookie-consent' ? bar : {
        addEventListener: (_type: string, fn: () => void) => { listeners[id] = fn; },
      },
      querySelector: () => ({ addEventListener: (_type: string, fn: () => void) => { listeners.cta = fn; } }),
      createElement: () => ({}),
      head: { appendChild: (script: { src?: string; async?: boolean }) => { scripts.push(script); } },
    },
  };
  runInNewContext(staticAnalyticsScript(calculated, entersQuickcheck), context);
  return { bar, scripts, listeners, events: () => window.dataLayer.map(args => Array.from(args)) };
}
describe('static acquisition analytics', () => {
  it('does not contact GA before opt-in; declining leaves it disabled', () => {
    const r = simulate('ceoaithailand.org', '', true);
    expect(r.bar.hidden).toBe(false);
    expect(r.scripts).toHaveLength(0);
    r.listeners['static-cookie-necessary']();
    expect(r.bar.hidden).toBe(true);
    expect(r.scripts).toHaveLength(0);
    expect(r.events()).toEqual([]);
  });
  it('starts on explicit consent and strips calculator amounts from GA locations', () => {
    const r = simulate('ceoaithailand.org', '', true);
    r.listeners['static-cookie-all']();
    expect(r.scripts).toHaveLength(1);
    const config = r.events().find(e => e[0] === 'config')?.[2];
    expect(config).toMatchObject({
      page_location: 'https://ceoaithailand.org/calc?utm_source=tiktok&seg=seller',
      page_referrer: 'https://ceoaithailand.org/calc',
    });
    expect(r.events().filter(e => e[0] === 'event').map(e => e[1])).toEqual([
      'quickcheck_funnel_landing_view', 'calc_landing_view', 'calc_calculated', 'quickcheck_funnel_calculated',
    ]);
    r.listeners.cta();
    r.listeners.cta();
    expect(r.events().filter(e => e[1] === 'calc_continue_click')).toHaveLength(1);
  });
  it('does not count a calculation until a result exists, and excludes previews', () => {
    const r = simulate('www.ceoaithailand.org', 'all', false);
    expect(r.scripts).toHaveLength(1);
    expect(r.events().some(e => e[1] === 'calc_calculated')).toBe(false);
    const preview = simulate('ceo-ai-preview.vercel.app', 'all', true);
    expect(preview.scripts).toHaveLength(0);
    expect(preview.events()).toEqual([]);
  });
  it('counts an article-to-calculator visit once across page loads', () => {
    const session = new Map<string, string>();
    const article = simulate('ceoaithailand.org', 'all', undefined, true, session);
    const result = simulate('ceoaithailand.org', 'all', true, false, session);
    expect(article.events().filter(e => e[0] === 'event').map(e => e[1])).toEqual(['quickcheck_funnel_landing_view']);
    expect(result.events().filter(e => e[0] === 'event').map(e => e[1])).toEqual([
      'calc_landing_view', 'calc_calculated', 'quickcheck_funnel_calculated',
    ]);
  });

});
