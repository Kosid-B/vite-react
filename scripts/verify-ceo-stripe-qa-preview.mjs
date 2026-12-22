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
import {
  CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID, stripeEnvironmentName, stripeAccountConfigured, stripePurposeEnabled,
} from '../supabase/functions/_shared/ceoStripeGate.ts';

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
const makeCtx = (origin = CF, env = makeEnv(), extra = {}) => ({ env, isAuthorizedStripeQaPreview, CEO_STRIPE_QA_PROJECT_URL: QA,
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
    [PROD, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false', VITE_SUPABASE_URL: PROD_DB }), 'all', false],
    [PROD, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false', VITE_SUPABASE_URL: PROD_DB }), 'necessary', true],
    [CF, makeEnv(), 'all', true],
    [PROD, makeEnv(), 'all', true],
    [VERCEL, makeEnv(), 'all', true],
  ]) {
    const localStorage = storage({});
    const window = { location: { origin, hostname: new URL(origin).hostname, reload() {} } };
    const ctx = { env, window, localStorage, setShow() {}, KEY: 'ceo_ai_cookie_consent',
      GA_DISABLE: 'ga-disable-G-CHJ99RY1Q1', isAuthorizedStripeQaPreview, CEO_STRIPE_QA_PROJECT_URL: QA };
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
  const ctx = { env, window, document, localStorage, sessionStorage, isAuthorizedStripeQaPreview, CEO_STRIPE_QA_PROJECT_URL: QA,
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
  assert.ok(b.invokeCalls.every(([name]) => name === 'ceo-stripe-qa-create-checkout'));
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
  const b = browser({ origin: PROD, env: makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false', VITE_SUPABASE_URL: PROD_DB }), responses: [{ data: { ...receipt, livemode: true }, error: null }] });
  await b.track(); assert.equal(b.scripts.length, 0); assert.equal(b.productionCalls.length, 1);
  assert.equal(b.productionCalls[0][2].send_to, 'G-CHJ99RY1Q1');
  assert.equal(b.invokeCalls[0][0], 'stripe-create-checkout');
});
test('test receipt on ordinary production host never becomes purchase', async () => {
  const b = browser({ origin: PROD, env: makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false', VITE_SUPABASE_URL: PROD_DB }) }); await b.track();
  assert.equal(b.productionCalls.length, 0); assert.equal(b.scripts.length, 0);
});

const checkoutHandlerSource = source('supabase/functions/_shared/ceoStripeCheckoutHandler.ts');
async function edge({ profile = 'standard', mode = 'test', project = QA, configured = CF, origin, method = 'OPTIONS' } = {}) {
  let handler;
  const endpoint = profile === 'dedicated-qa' ? 'ceo-stripe-qa-create-checkout' : 'stripe-create-checkout';
  const edgeCode = compile(checkoutHandlerSource + '\n' + source('supabase/functions/' + endpoint + '/index.ts'));
  const env = { CEO_STRIPE_MODE: 'test', CEO_STRIPE_PREVIEW_ORIGIN: VERCEL, SUPABASE_URL: project,
    [stripeEnvironmentName(profile, 'MODE')]: mode, [stripeEnvironmentName(profile, 'PREVIEW_ORIGIN')]: configured };
  runInNewContext(edgeCode, { Deno: { env: { get: key => env[key] }, serve: fn => { handler = fn; } },
    CEO_STRIPE_QA_PROJECT_URL: QA, verifiedPreviewOrigin, stripeEnvironmentName, URL, Request, Response });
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

test('actual frontend selects dedicated QA route only at exact preview and preserves ordinary route', () => {
  const route = (origin, env) => runInNewContext(previewCode + '\nstripeCheckoutFunctionName()', makeCtx(origin, env));
  assert.equal(route(CF, makeEnv()), 'ceo-stripe-qa-create-checkout');
  assert.equal(route(VERCEL, makeEnv()), null);
  assert.equal(route(PROD, makeEnv()), null);
  assert.equal(route(CF, makeEnv({ VITE_SUPABASE_URL: PROD_DB })), null);
  assert.equal(route(CF, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false' })), null);
  for (const url of [QA + '/', ' ' + QA + ' ']) {
    assert.equal(route(CF, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false', VITE_SUPABASE_URL: url })), null);
  }
  assert.equal(route(PROD, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false', VITE_SUPABASE_URL: PROD_DB })), 'stripe-create-checkout');
  const bill = source('src/pages/Billing.tsx');
  assert.equal((bill.match(/supabase\.functions\.invoke\(stripeCheckoutEndpoint,/g) ?? []).length, 3);
  assert.doesNotMatch(bill, /supabase\.functions\.invoke\('stripe-create-checkout'/);
});

test('dedicated checkout entrypoint enforces only its own QA origin and rejects live or wrong project', async () => {
  const profile = 'dedicated-qa';
  assert.deepEqual(await edge({ profile, origin: CF }), { status: 200, origin: CF });
  assert.equal((await edge({ profile, origin: VERCEL })).status, 403);
  assert.equal((await edge({ profile, origin: PROD })).status, 403);
  assert.equal((await edge({ profile, configured: undefined, origin: VERCEL, mode: 'live' })).status, 503);
  assert.equal((await edge({ profile, mode: 'live', project: PROD_DB, origin: PROD })).status, 503);
  assert.equal((await edge({ profile, project: PROD_DB, origin: CF })).status, 503);
  assert.equal((await edge({ profile, configured: '', origin: VERCEL })).status, 503);
  assert.equal((await edge({ profile, mode: '', origin: CF })).status, 503);
  assert.equal((await edge({ profile, origin: CF, method: 'POST' })).status, 401);
});

const configCode = compile(source('supabase/functions/_shared/ceoStripe.ts')) + '\nconfiguration';
const dedicatedPrefix = 'CEO_STRIPE_QA_DEDICATED_';
const standardPrefix = 'CEO_STRIPE_';
const standardEnv = {
  CEO_STRIPE_MODE: 'test', CEO_STRIPE_ACCOUNT_ID: 'acct_legacyFixture',
  CEO_STRIPE_SECRET_KEY: 'rk_test_legacyFixture', CEO_STRIPE_WEBHOOK_SECRET: 'whsec_legacyFixture',
  CEO_STRIPE_CHECKOUT_ENABLED: 'true', CEO_STRIPE_WEBHOOK_ENABLED: 'true',
  CEO_STRIPE_VAT_RATE_ID: 'txr_legacyFixture', CEO_STRIPE_PRICE_IDS: '{"starter_monthly":"price_legacyFixture"}',
};
const dedicatedEnv = Object.fromEntries(Object.entries({
  MODE: 'test', ACCOUNT_ID: CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID,
  SECRET_KEY: 'rk_test_dedicatedFixture', WEBHOOK_SECRET: 'whsec_dedicatedFixture',
  CHECKOUT_ENABLED: 'true', WEBHOOK_ENABLED: 'true', VAT_RATE_ID: 'txr_dedicatedFixture',
  PRICE_IDS: '{"starter_monthly":"price_dedicatedFixture"}',
}).map(([key, value]) => [dedicatedPrefix + key, value]));
function createConfig({ profile = 'dedicated-qa', purpose = 'checkout', project = QA, isolated = dedicatedEnv } = {}) {
  const requested = [];
  const env = { ...standardEnv, ...isolated, SUPABASE_URL: project };
  class Stripe {
    constructor(key, options) { this.key = key; this.options = options; }
  }
  const configuration = runInNewContext(configCode, {
    Deno: { env: { get: key => { requested.push(key); return env[key]; } } },
    stripeEnvironmentName, stripeAccountConfigured, stripePurposeEnabled, Stripe,
  });
  return { config: configuration(purpose, profile), requested };
}

test('dedicated QA configuration uses isolated bindings only, standard profile is unchanged', () => {
  const qa = createConfig();
  assert.equal(qa.config.account, CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID);
  assert.equal(qa.config.livemode, false);
  assert.equal(qa.config.stripe.key, 'rk_test_dedicatedFixture');
  assert.equal(qa.config.signingSecret, 'whsec_dedicatedFixture');
  assert.equal(qa.config.prices.starter_monthly, 'price_dedicatedFixture');
  assert.ok(qa.requested.every(key => key === 'SUPABASE_URL' || key.startsWith(dedicatedPrefix)));
  const legacy = createConfig({ profile: 'standard' });
  assert.equal(legacy.config.account, 'acct_legacyFixture');
  assert.equal(legacy.config.stripe.key, 'rk_test_legacyFixture');
  assert.equal(legacy.config.signingSecret, 'whsec_legacyFixture');
  assert.equal(stripeAccountConfigured('test', CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID, undefined, undefined), false);
  assert.ok(legacy.requested.every(key => key === 'SUPABASE_URL' ||
    (key.startsWith(standardPrefix) && !key.startsWith(dedicatedPrefix))));
});

test('dedicated configuration refuses missing flags, mode/account/secret mismatches, and never falls back', () => {
  assert.equal(createConfig({ isolated: {} }).config, null);
  assert.equal(createConfig({ project: PROD_DB }).config, null);
  for (const [key, value] of [
    ['ACCOUNT_ID', 'acct_legacyFixture'], ['MODE', 'live'],
    ['SECRET_KEY', 'sk_live_fixture'], ['SECRET_KEY', undefined], ['WEBHOOK_SECRET', undefined],
    ['WEBHOOK_ENABLED', undefined], ['WEBHOOK_ENABLED', 'false'],
    ['VAT_RATE_ID', undefined], ['PRICE_IDS', '{bad json'], ['CHECKOUT_ENABLED', undefined],
  ]) {
    const isolated = { ...dedicatedEnv, [dedicatedPrefix + key]: value };
    assert.equal(createConfig({ isolated }).config, null, key);
  }
  const checkoutOff = { ...dedicatedEnv, [dedicatedPrefix + 'CHECKOUT_ENABLED']: 'false' };
  assert.equal(createConfig({ isolated: checkoutOff }).config, null);
  assert.ok(createConfig({ isolated: checkoutOff, purpose: 'webhook' }).config);
});

test('both webhook entrypoints select their explicit configuration profile before signature or provider reads', async () => {
  for (const [endpoint, expected] of [
    ['ceo-stripe-webhook', 'standard'], ['ceo-stripe-qa-webhook', 'dedicated-qa'],
  ]) {
    let handler;
    const calls = [];
    const code = compile(source('supabase/functions/_shared/ceoStripeWebhookHandler.ts') + '\n' +
      source('supabase/functions/' + endpoint + '/index.ts'));
    runInNewContext(code, {
      Stripe: { createSubtleCryptoProvider: () => ({}) }, Request, Response,
      configuration: (purpose, profile) => { calls.push([purpose, profile]); return null; },
      Deno: { serve: fn => { handler = fn; } },
    });
    const response = await handler(new Request('https://fixture.invalid', { method: 'POST' }));
    assert.equal(response.status, 503);
    assert.deepEqual(calls, [['webhook', expected]]);
  }
});

test('QA routes are explicitly excluded from Production deploy and use isolated JWT settings', () => {
  const workflow = source('.github/workflows/supabase-functions-deploy.yml');
  assert.match(workflow, /ceo-stripe-qa-create-checkout\|ceo-stripe-qa-webhook\)[\s\S]*?continue ;;/);
  const config = source('supabase/config.toml');
  assert.match(config, /\[functions\.ceo-stripe-qa-create-checkout\]\nverify_jwt = true/);
  assert.match(config, /\[functions\.ceo-stripe-qa-webhook\]\nverify_jwt = false/);
});

test('actual analytics.track suppresses QA begin_checkout in every generic sink, even if default gtag exists', () => {
  const run = (origin, env) => {
    const calls = [];
    const sink = name => (...args) => { calls.push([name, ...args]); };
    const ctx = makeCtx(origin, env, {
      window: { location: { origin, hostname: new URL(origin).hostname }, gtag: sink('ga') },
      sendAmplitude: sink('amplitude'), sendOsEvent: sink('marketing'), osEventFor: () => 'checkout',
      sendBehaviorAuto: sink('behavior'),
    });
    const track = runInNewContext(previewCode + '\n' + compile(source('src/lib/analytics.ts')) + '\ntrack', ctx);
    track('begin_checkout', { value: 1490, currency: 'THB' });
    return calls;
  };
  assert.equal(run(CF, makeEnv()).length, 0);
  assert.equal(run(PROD, makeEnv()).length, 0);
  assert.equal(run(CF, makeEnv({ VITE_SUPABASE_URL: PROD_DB })).length, 0);
  assert.equal(run(CF, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false' })).length, 0);
  const production = run(PROD, makeEnv({ VITE_CEO_STRIPE_PREVIEW: 'false', VITE_SUPABASE_URL: PROD_DB }));
  assert.equal(production.length, 4);
  assert.equal(production[0][0], 'ga');
  assert.equal(production[0][2], 'begin_checkout');
});

test('dedicated webhook rejects missing/invalid signature and live/wrong-account events before provider read', async () => {
  const code = compile(source('supabase/functions/_shared/ceoStripeWebhookHandler.ts') + '\n' +
    source('supabase/functions/ceo-stripe-qa-webhook/index.ts'));
  for (const [signature, event, expected] of [
    ['', {}, 401],
    ['invalid', {}, 401],
    ['fixture-valid', { livemode: true, api_version: '2025-02-24.acacia' }, 400],
    ['fixture-valid', { livemode: false, api_version: '2025-02-24.acacia', account: 'acct_legacyFixture' }, 400],
  ]) {
    let handler;
    let reads = 0;
    const stripe = { webhooks: { constructEventAsync: async (_body, sig, secret) => {
      assert.equal(secret, 'whsec_dedicatedFixture');
      if (sig !== 'fixture-valid') throw new Error('mock_signature_rejected');
      return event;
    } } };
    runInNewContext(code, {
      Stripe: { createSubtleCryptoProvider: () => ({}) }, Request, Response,
      configuration: (_purpose, profile) => {
        assert.equal(profile, 'dedicated-qa');
        return { stripe, signingSecret: 'whsec_dedicatedFixture', livemode: false, account: CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID };
      },
      assertAccount: async () => { reads++; }, createClient: () => { reads++; },
      Deno: { serve: fn => { handler = fn; } },
    });
    const response = await handler(new Request('https://fixture.invalid', {
      method: 'POST', body: 'fixture', headers: { 'stripe-signature': signature },
    }));
    assert.equal(response.status, expected);
    assert.equal(reads, 0);
  }
});
