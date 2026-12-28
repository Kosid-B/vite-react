import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { UTM_FIRST_TOUCH_KEY, utmForwardScript, pickUtm } from '../utmForward';

const origin = 'https://ceoaithailand.org';
const entry = origin + '/blog/pricing-no-loss?utm_source=facebook&utm_medium=organic_social&utm_campaign=ceo30_route01&utm_content=storytelling_a&seg=seller&from=route01';
const target = origin + '/calc?seg=seller&from=blog_pricing-no-loss&utm_source=blog&utm_medium=article_cta&utm_campaign=pricing-no-loss';
const expected = { utm_source: 'facebook', utm_medium: 'organic_social', utm_campaign: 'ceo30_route01', utm_content: 'storytelling_a', seg: 'seller' };

function follow(locationHref: string, href: string, prior?: Record<string,string>, consent = 'necessary') {
  let changed = href;
  const map = new Map<string,string>([['ceo_ai_cookie_consent', consent]]);
  if (prior) map.set(UTM_FIRST_TOUCH_KEY, JSON.stringify({t: Date.now(), u: prior}));
  const before = map.get(UTM_FIRST_TOUCH_KEY);
  runInNewContext(utmForwardScript(new URL(locationHref).pathname === '/calc' ? 'calc' : 'pricing-no-loss', origin), {
    URL, URLSearchParams, Date, location: new URL(locationHref),
    document: {querySelectorAll: () => [{getAttribute: () => changed, setAttribute: (_:string, v:string) => {changed = v;}}]},
    localStorage: {getItem: (k:string) => map.get(k) ?? null, setItem: (k:string,v:string) => {map.set(k,v);}},
  }, {timeout: 1000});
  return {url: new URL(changed), before, after: map.get(UTM_FIRST_TOUCH_KEY)};
}

describe('ROUTE-01 attribution across article and calculator', () => {
  for (const consent of ['necessary', 'all']) {
    it('retains the current campaign on fresh entry: ' + consent, () => {
      const r = follow(entry, target, undefined, consent);
      expect(pickUtm(r.url.search)).toEqual(expected);
      expect(r.url.searchParams.get('from')).toBe('blog_pricing-no-loss');
      expect(r.after).toBe(r.before);
    });
    it('does not mix a returning QA first-touch with the current campaign: ' + consent, () => {
      const prior = {utm_source:'qa', utm_medium:'internal', utm_campaign:'qa_fixture', utm_content:'stale'};
      const r = follow(entry, target, prior, consent);
      expect(pickUtm(r.url.search)).toEqual(expected);
      expect(r.after).toBe(r.before);
      // Calculator form uses pickUtm(search) and hidden inputs; the result uses the same query.
      const result = new URL(r.url);
      result.searchParams.set('price','50');
      result.searchParams.set('cost','30');
      result.searchParams.set('units','100');
      const next = follow(result.href, origin + '/start?from=calc&seg=seller', prior, consent);
      expect(pickUtm(next.url.search)).toEqual(expected);
      expect(next.url.searchParams.get('from')).toBe('calc');
      expect(next.after).toBe(next.before);
    });
  }
  it('preserves the legacy direct/no-campaign behavior', () => {
    const r = follow(origin + '/blog/pricing-no-loss', target);
    expect(r.url.searchParams.get('utm_campaign')).toBe('pricing-no-loss');
  });
  it('does not rewrite external links', () => {
    const external = 'https://example.org/calc?utm_campaign=external';
    expect(follow(entry, external).url.href).toBe(external);
  });
  it('does not carry stale content into a route01 visit without content', () => {
    const without = new URL(entry);
    without.searchParams.delete('utm_content');
    const r = follow(without.href, target + '&utm_content=old', {utm_source:'qa',utm_content:'stale'});
    expect(r.url.searchParams.get('utm_content')).toBeNull();
    expect(r.url.searchParams.get('utm_campaign')).toBe('ceo30_route01');
  });
});
