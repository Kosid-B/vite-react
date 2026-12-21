import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import {
  CEO_STRIPE_QA_PROJECT_URL as QA,
  isAuthorizedStripeQaPreview,
  verifiedPreviewOrigin,
} from '../supabase/functions/_shared/ceoStripePreviewOrigin.ts';

// Synthetic host strings are format fixtures, not deployment claims/allowlist values.
const CF = 'https://fixture-r04.fixture-account.workers.dev';
const VERCEL = 'https://fixture-r04.vercel.app';
const PROD = 'https://ceoaithailand.org';
const PROD_DB = 'https://waigsnxhrlwtiotspaim.supabase.co';
const id = '11111111-1111-4111-8111-111111111111';
const pendingKey = 'ceo_stripe_checkout_receipt';
const usedKey = 'ceo_stripe_purchase_' + id;
const receipt = { status: 'paid', transactionId: 'ceo_stripe_' + id,
  plan: 'growth', cycle: 'monthly', livemode: false, amountMinor: 149000, taxMinor: 9748 };

const source = relative => readFileSync(new URL('../' + relative, import.meta.url), 'utf8');
const compile = text => stripTypeScriptTypes(text.replace(/^import .*;\r?$/gm, '')
  .replace(/^export /gm, '').replaceAll('import.meta.env', 'env'));
const previewCode = compile(source('src/lib/qaStripePreview.ts'));

for (const origin of [CF, VERCEL]) {
  test('syntax + exact configured QA origin ' + origin, () => {
    assert.equal(verifiedPreviewOrigin(origin), origin);
    assert.equal(isAuthorizedStripeQaPreview({ enabled: 'true', projectUrl: QA,
      configuredOrigin: origin, currentOrigin: origin }), true);
    assert.equal(isAuthorizedStripeQaPreview({ enabled: 'true', projectUrl: QA,
      configuredOrigin: origin, currentOrigin: origin === CF ? VERCEL : CF }), false);
  });
}
for (const origin of [PROD, 'https://www.ceoaithailand.org', 'https://fixture.example.com',
  'http://fixture-r04.vercel.app', 'http://127.0.0.1:4173', 'https://*.vercel.app',
  CF + '/', CF + '/path', VERCEL + '?x=1', VERCEL + '#fragment', VERCEL + ':443',
  'https://user@fixture-r04.vercel.app', 'https://fixture-r04.vercel.app.evil.invalid',
  'https://fixture-r04.vercel.app.', 'https://FIXTURE-R04.vercel.app', ' ' + VERCEL,
  'https://-fixture.vercel.app', 'https://fixture-.vercel.app', 'https://workers.dev',
  'https://fixture.workers.dev', undefined, null]) {
  test('rejects unverified origin syntax ' + String(origin), () => {
    assert.equal(verifiedPreviewOrigin(origin), null);
    assert.equal(isAuthorizedStripeQaPreview({ enabled: 'true', projectUrl: QA,
      configuredOrigin: origin, currentOrigin: origin }), false);
  });
}
test('requires explicit flag and exact backend', () => {
  const input = { enabled: 'true', projectUrl: QA, configuredOrigin: CF, currentOrigin: CF };
  for (const enabled of [undefined, 'false', 'TRUE', true])
    assert.equal(isAuthorizedStripeQaPreview({ ...input, enabled }), false);
  for (const projectUrl of [undefined, PROD_DB, QA + '/', 'https://wrong.supabase.co'])
    assert.equal(isAuthorizedStripeQaPreview({ ...input, projectUrl }), false);
});

const makeEnv = (opts = {}) => ({ VITE_CEO_STRIPE_PREVIEW: 'true', VITE_SUPABASE_URL: QA,
  VITE_CEO_STRIPE_PREVIEW_ORIGIN: CF, VITE_SUPABASE_ANON_KEY: 'synthetic-key', PROD: true, ...opts });
const makeCtx = (origin = CF, env = makeEnv(), extra = {}) => ({ env, isAuthorizedStripeQaPreview,
  window: { location: { origin, hostname: new URL(origin).hostname } }, URL, ...extra });

test('actual auth helper returns authorized QA origin, not canonical', () => {
  const ctx = makeCtx();
  assert.equal(runInNewContext(previewCode + '\n' + compile(source('src/lib/seo.ts')) + '\nauthRedirectOrigin()', ctx), CF);
});
test('actual auth helper fails closed on unauthorized QA rather than redirecting to production', () => {
  const ctx = makeCtx(VERCEL);
  assert.throws(() => runInNewContext(previewCode + '\n' + compile(source('src/lib/seo.ts')) + '\nauthRedirectOrigin()', ctx), /qa_auth_origin_not_configured/);
});
test('auth non-QA canonical behavior unchanged', () => {
  for (const [origin, result] of [[CF, PROD], [PROD, PROD], ['https://www.ceoaithailand.org', 'https://www.ceoaithailand.org']]) {
    const ctx = makeCtx(origin, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false' }));
    assert.equal(runInNewContext(previewCode + '\n' + compile(source('src/lib/seo.ts')) + '\nauthRedirectOrigin()', ctx), result);
  }
});

const bindingResult = (origin, env) => {
  const calls = [];
  const ctx = makeCtx(origin, env, { createClient: (url, key) => { calls.push({ url, key }); return {}; } });
  const enabled = runInNewContext(previewCode + '\n' + compile(source('src/lib/supabase.ts')) + '\nisSupabaseEnabled', ctx);
  return { enabled, calls };
};
test('actual Supabase initializer binds only exact QA URL on authorized preview', () => {
  assert.deepEqual(bindingResult(CF, makeEnv()), { enabled: true, calls: [{ url: QA, key: 'synthetic-key' }] });
});
test('actual Supabase initializer never binds accidentally copied production env or wrong host in QA', () => {
  for (const [origin, env] of [[CF, makeEnv({ VITE_SUPABASE_URL: PROD_DB })],
    [VERCEL, makeEnv()], [PROD, makeEnv()], [CF, makeEnv({ VITE_CEO_STRIPE_PREVIEW_ORIGIN: undefined })],
    [CF, makeEnv({ VITE_SUPABASE_ANON_KEY: undefined })]]) {
    assert.deepEqual(bindingResult(origin, env), { enabled: false, calls: [] });
  }
});
test('actual production Supabase fallback still binds production only outside test build', () => {
  const { enabled, calls } = bindingResult(PROD, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false', VITE_SUPABASE_URL: undefined, VITE_SUPABASE_ANON_KEY: undefined }));
  assert.equal(enabled, true); assert.equal(calls.length, 1); assert.equal(calls[0].url, PROD_DB);
});

const storage = initial => {
  const map = new Map(Object.entries(initial));
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
};
test('actual consent handler enables production analytics only with all consent on the production host', () => {
  const cs = source('src/components/CookieConsent.tsx');
  const choose = compile(cs.slice(cs.indexOf('  function choose('), cs.indexOf('  if (!show) return null;')));
  for (const [origin, env, choice, disabled] of [
    [PROD, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false' }), 'all', false],
    [PROD, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false' }), 'necessary', true],
    [CF, makeEnv(), 'all', true],
    [PROD, makeEnv(), 'all', true],
    [VERCEL, makeEnv(), 'all', true],
  ]) {
    const localStorage = storage({});
    const window = { location: { origin, hostname: new URL(origin).hostname, reload() {} } };
    const ctx = { env, window, localStorage, setShow() {}, KEY: 'ceo_ai_cookie_consent',
      GA_DISABLE: 'ga-disable-G-CHJ99RY1Q1', isAuthorizedStripeQaPreview };
    runInNewContext(previewCode + '\n' + choose + '\nchoose', ctx)(choice);
    assert.equal(window['ga-disable-G-CHJ99RY1Q1'], disabled);
    assert.equal(localStorage.getItem('ceo_ai_cookie_consent'), choice);
  }
});
function browser({ origin = CF, env = makeEnv(), responses = [{ data: receipt, error: null }],
  consent = 'all', scriptMode = 'load', signal: suppliedSignal } = {}) {
  const localStorage = storage({ ceo_ai_cookie_consent: consent });
  const sessionStorage = storage({ [pendingKey]: id });
  const productionCalls = [], invokeCalls = [], scripts = [];
  const signal = suppliedSignal ?? new AbortController().signal;
  const window = {
    location: { origin, hostname: new URL(origin).hostname },
    gtag: (...args) => productionCalls.push(args),
    setTimeout: () => 1, clearTimeout: () => {}, // no real timers or network
  };
  const document = {
    createElement: () => ({ remove() { this.removed = true; } }),
    head: { appendChild: (script) => {
      scripts.push(script);
      if (scriptMode === 'load') queueMicrotask(() => script.onload?.());
      else if (scriptMode === 'error') queueMicrotask(() => script.onerror?.());
      return script;
    } },
  };
  const ctx = { env, window, document, localStorage, sessionStorage, isAuthorizedStripeQaPreview,
    supabase: { functions: { invoke: async (...args) => {
      invokeCalls.push(args); return responses.shift() ?? { data: receipt, error: null };
    } } },
    setTimeout: fn => { queueMicrotask(fn); return 1; }, URL };
  const track = runInNewContext(previewCode + '\n' + compile(source('src/lib/stripePurchaseTracking.ts')) + '\ntrackStripeCheckoutReturn', ctx);
  const events = () => Array.from(window.ceoCheckoutQaData ?? [], args => Array.from(args));
  const purchases = () => events().filter(args => args[0] === 'event' && args[1] === 'purchase');
  return { track: () => track(signal), events, purchases, localStorage, sessionStorage, productionCalls, invokeCalls, scripts, rawQueue: () => window.ceoCheckoutQaData ?? [] };
}

test('actual pending -> paid handler only queues QA tag; callback marks stable receipt', async () => {
  const b = browser({ responses: [{ data: { status: 'pending' }, error: null }, { data: receipt, error: null }] });
  await b.track();
  assert.equal(b.invokeCalls.length, 2); assert.equal(b.scripts.length, 1);
  assert.equal(b.scripts[0].src, 'https://www.googletagmanager.com/gtag/js?id=G-GQQMRMERSC&l=ceoCheckoutQaData');
  assert.equal(b.productionCalls.length, 0);
  assert.equal(b.events()[1][1], 'G-GQQMRMERSC');
  assert.equal(b.events()[1][2].send_page_view, false);
  const [event] = b.purchases(); assert.equal(event[2].send_to, 'G-GQQMRMERSC');
  assert.equal(event[2].transaction_id, receipt.transactionId); assert.equal(event[2].value, 1392.52); assert.equal(event[2].tax, 97.48);
  assert.equal(b.localStorage.getItem(usedKey), null); assert.equal(b.sessionStorage.getItem(pendingKey), id);
  event[2].event_callback();
  assert.equal(b.localStorage.getItem(usedKey), '1'); assert.equal(b.sessionStorage.getItem(pendingKey), null);
  b.sessionStorage.setItem(pendingKey, id); await b.track(); assert.equal(b.purchases().length, 1);
});
test('QA tag command queue preserves the documented Arguments object shape', async () => {
  const b = browser();
  await b.track();
  assert.equal(b.rawQueue().length, 3);
  assert.ok(b.rawQueue().every(args => Object.prototype.toString.call(args) === '[object Arguments]'));
  assert.equal(b.productionCalls.length, 0);
});
test('concurrent verified returns queue a single QA purchase before async callback', async () => {
  const b = browser(); await Promise.all([b.track(), b.track()]);
  assert.equal(b.purchases().length, 1); assert.equal(b.productionCalls.length, 0); assert.equal(b.scripts.length, 1);
});
test('script load failure never marks a receipt or uses default production queue', async () => {
  const b = browser({ scriptMode: 'error' }); await b.track(); await b.track();
  assert.equal(b.scripts.length, 2); assert.ok(b.scripts.every(s => s.removed));
  assert.equal(b.productionCalls.length, 0); assert.equal(b.purchases().length, 0);
  assert.equal(b.localStorage.getItem(usedKey), null); assert.equal(b.sessionStorage.getItem(pendingKey), id);
});
test('consent withdrawn while QA script waits -> no purchase', async () => {
  const b = browser({ scriptMode: 'hold' }); const promise = b.track();
  await new Promise(resolve => setImmediate(resolve));
  b.localStorage.setItem('ceo_ai_cookie_consent', 'necessary'); b.scripts[0].onload(); await promise;
  assert.equal(b.purchases().length, 0); assert.equal(b.productionCalls.length, 0);
});
test('aborted while QA script waits -> no purchase', async () => {
  const controller = new AbortController(); const b = browser({ scriptMode: 'hold', signal: controller.signal }); const promise = b.track();
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(); b.scripts[0].onload(); await promise; assert.equal(b.purchases().length, 0);
});
for (const [label, opts] of [['no consent', { consent: 'necessary' }], ['wrong host', { origin: VERCEL }],
  ['wrong project', { env: makeEnv({ VITE_SUPABASE_URL: PROD_DB }) }], ['QA build on production hostname', { origin: PROD }]]) {
  test(label + ' never requests receipt or analytics', async () => {
    const b = browser(opts); await b.track(); assert.equal(b.invokeCalls.length, 0); assert.equal(b.scripts.length, 0); assert.equal(b.productionCalls.length, 0);
  });
}
for (const [label, response] of [['live receipt on QA', { data: { ...receipt, livemode: true }, error: null }],
  ['unknown receipt', { data: null, error: { context: { status: 404 } } }],
  ['partial refund', { data: { status: 'partially_refunded', livemode: false }, error: null }],
  ['full refund', { data: { status: 'refunded', livemode: false }, error: null }]]) {
  test(label + ' never queues a purchase', async () => {
    const b = browser({ responses: [response] }); await b.track();
    assert.equal(b.purchases().length, 0); assert.equal(b.productionCalls.length, 0); assert.equal(b.scripts.length, 0);
    if (label.includes('refund')) assert.equal(b.sessionStorage.getItem(pendingKey), null);
  });
}
test('ordinary production host still sends verified Live receipt to production only', async () => {
  const b = browser({ origin: PROD, env: makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false' }), responses: [{ data: { ...receipt, livemode: true }, error: null }] });
  await b.track(); assert.equal(b.scripts.length, 0); assert.equal(b.productionCalls.length, 1);
  assert.equal(b.productionCalls[0][2].send_to, 'G-CHJ99RY1Q1');
});
test('test receipt on ordinary production host never becomes purchase', async () => {
  const b = browser({ origin: PROD, env: makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false' }) }); await b.track();
  assert.equal(b.productionCalls.length, 0); assert.equal(b.scripts.length, 0);
});

const edgeCode = compile(source('supabase/functions/stripe-create-checkout/index.ts'));
async function edge({ mode = 'test', project = QA, configured = CF, origin, method = 'OPTIONS' } = {}) {
  let handler;
  const env = { CEO_STRIPE_MODE: mode, SUPABASE_URL: project, CEO_STRIPE_PREVIEW_ORIGIN: configured };
  runInNewContext(edgeCode, { Deno: { env: { get: key => env[key] }, serve: fn => { handler = fn; } },
    CEO_STRIPE_QA_PROJECT_URL: QA, verifiedPreviewOrigin, URL, Request, Response });
  const result = await handler(new Request('https://fixture.invalid', { method, headers: origin ? { Origin: origin } : {} }));
  return { status: result.status, origin: result.headers.get('access-control-allow-origin') };
}
test('actual Edge accepts only the configured QA origin for both hosting providers', async () => {
  for (const host of [CF, VERCEL]) assert.deepEqual(await edge({ configured: host, origin: host }), { status: 200, origin: host });
  assert.equal((await edge({ configured: CF, origin: VERCEL })).status, 403);
  assert.equal((await edge({ configured: CF, origin: PROD })).status, 403);
});
test('actual Edge rejects test env with invalid configured origin or wrong project even without Origin header', async () => {
  assert.equal((await edge({ configured: PROD, method: 'POST' })).status, 503);
  assert.equal((await edge({ configured: 'https://wrong.invalid', method: 'POST' })).status, 503);
  assert.equal((await edge({ project: PROD_DB, method: 'POST' })).status, 503);
});
test('ordinary Live CORS still admits both production hosts and rejects QA', async () => {
  assert.deepEqual(await edge({ mode: 'live', project: PROD_DB, origin: PROD }), { status: 200, origin: PROD });
  assert.deepEqual(await edge({ mode: 'live', project: PROD_DB, origin: 'https://www.ceoaithailand.org' }), { status: 200, origin: 'https://www.ceoaithailand.org' });
  assert.equal((await edge({ mode: 'live', project: PROD_DB, origin: CF })).status, 403);
});

test('inline GA/LINE production flag ignores QA build even if served on production', () => {
  const html = source('index.html');
  const inline = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1])
    .find(s => s.includes("var checkoutIntent"));
  assert.ok(inline);
  for (const [flag, host, expected] of [['true', 'ceoaithailand.org', false], ['false', 'ceoaithailand.org', true],
    ['false', 'www.ceoaithailand.org', true], ['true', new URL(CF).hostname, false]]) {
    const context = { window: {}, location: { hostname: host, hash: '' }, localStorage: { getItem: () => 'all' } };
    runInNewContext(inline.replace('%VITE_CEO_STRIPE_PREVIEW%', flag), context);
    assert.equal(context.productionHost, expected);
    assert.equal(context.window['ga-disable-G-CHJ99RY1Q1'], !expected);
  }
});
