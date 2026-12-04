// W58 proof: WebKit iPhone 15 against a local `next start -p 3153`. Offers, the RSVP routes, the 5argny ID and the
// signed-in reads are mocked with the backend's shapes (place-scan.service.ts); every other API GET goes to production
// read-only, and every other write is aborted. node .shots/w58/proof.mjs  → PNGs beside this file, PASS/FAIL lines.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire('E:/ebneely/ebneely_khargny/worktrees/perf-probe/package.json');
const { webkit, devices } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:3153', API = 'https://backend.5argny.com', OUT = new URL('.', import.meta.url);
const PID = 'ecfc798b-791d-4d45-a15f-31ddf22e669c', SLUG = 'almarboa-inshal-restaurant', CITY = 'matrouh';
const EVENT = { id: '6f1c2a9e-3b7d-4c55-9a10-2b8e5f0d7c41', titleAr: 'ليلة موسيقى على البحر', titleEn: 'Music night by the sea', description: null,
  startsAt: '2026-12-12T17:00:00.000Z', endsAt: '2026-12-12T20:00:00.000Z', imageUrl: null, price: null, bookingUrl: null, bookingPhone: null };
const OFFERS = [
  { id: 'o1', titleAr: 'خصم على الغدا', titleEn: 'Lunch discount', kind: 'percent', value: 15, startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2026-12-13T21:59:00.000Z', eventId: null },
  { id: 'o2', titleAr: 'خصم على الطلب الكبير', titleEn: 'Big order discount', kind: 'egp', value: 100, startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2026-12-20T21:00:00.000Z', eventId: null },
];
const RSVP = { id: 'r1', eventId: EVENT.id, createdAt: '2026-12-04T10:00:00.000Z', checkedInAt: null, titleAr: EVENT.titleAr, titleEn: EVENT.titleEn,
  startsAt: EVENT.startsAt, endsAt: EVENT.endsAt, placeId: PID, placeName: 'المربع إنشال', placeSlug: SLUG };
const ME = { user: { id: 'u1', name: 'Proof Customer', email: 'proof@example.com', kind: 'customer', phone: '+201000000000' }, profile: null, bookings: [], rewards: [], invites: null };

let fails = 0; const aborted = [];
const check = (name, ok, got) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` (got: ${got})`}`); };
const cors = { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'authorization, content-type, x-device-id, x-save-data', 'access-control-allow-methods': 'GET, POST, DELETE, PATCH, OPTIONS', 'access-control-expose-headers': 'retry-after' };
const ok = (data) => ({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ success: true, data, timestamp: new Date().toISOString() }) });

async function context(browser, { signed, offers, rsvps }) {
  const state = { offers, rsvps: [...rsvps], writes: [], aborted: [] };
  const ctx = await browser.newContext({ ...devices['iPhone 15'] });
  await ctx.addInitScript((signed) => { try { localStorage.setItem('kh.onboarded', '1'); if (signed) localStorage.setItem('khg.trips.token', 'proof-token'); } catch {} }, signed);
  await ctx.route('**/*', async (route) => {
    const req = route.request(), url = new URL(req.url()), m = req.method(), path = url.pathname;
    if (url.origin === BASE) {
      if (req.resourceType() !== 'document') return route.continue();
      const res = await route.fetch({ maxRedirects: 0 });
      const headers = { ...res.headers() }; delete headers['content-security-policy']; delete headers['strict-transport-security'];
      return route.fulfill({ response: res, headers });
    }
    if (url.origin !== API) return m === 'GET' || m === 'HEAD' ? route.continue() : route.abort();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (m === 'GET' && path === `/v1/places/${SLUG}/offers`) return route.fulfill(ok(state.offers));
    if (m === 'GET' && path === `/v1/places/${PID}/events`) return route.fulfill(ok([EVENT]));
    if (m === 'GET' && path === `/v1/places/${PID}/events/past`) return route.fulfill(ok([]));
    if (m === 'GET' && path === '/v1/tourism/customer/me') return route.fulfill(signed ? ok(ME) : { status: 401, headers: cors, body: '' });
    if (m === 'GET' && path === '/v1/me') return route.fulfill(signed ? ok({ id: 'u1', name: ME.user.name, email: ME.user.email, kind: 'customer', phone: ME.user.phone, phoneVerified: true }) : { status: 401, headers: cors, body: '' });
    if (m === 'GET' && path === '/v1/tourism/me/options') return route.fulfill(ok({ canListTrips: false, canListPlace: false, monetize: null }));
    if (m === 'GET' && path === '/v1/me/khargny-id') return route.fulfill(ok({ id: '3f2b6c1e-9d4a-4b7e-8c21-5a6f0e9d1b72', code: '5A-7K3D-Q9PX', signedIn: true }));
    if (m === 'GET' && path === '/v1/tourism/customer/rsvps') return route.fulfill(ok(state.rsvps));
    const rsvp = path.match(/^\/v1\/tourism\/customer\/events\/([^/]+)\/rsvp$/);
    if (rsvp && (m === 'POST' || m === 'DELETE')) {
      state.writes.push(`${m} ${path}`);
      if (m === 'POST') state.rsvps = [{ ...RSVP, eventId: rsvp[1] }]; else state.rsvps = state.rsvps.filter((r) => r.eventId !== rsvp[1]);
      return route.fulfill(ok({ eventId: rsvp[1], rsvp: m === 'POST' }));
    }
    if (m !== 'GET') { state.aborted.push(`${m} ${path}`); return route.abort(); }
    const res = await route.fetch();
    return route.fulfill({ response: res, headers: { ...res.headers(), ...cors } });
  });
  ctx.on('close', () => aborted.push(...state.aborted));
  return { ctx, state };
}

const shot = (page, name) => page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, OUT)) });
const settle = (page) => page.waitForTimeout(900);

const browser = await webkit.launch();
for (const lang of ['en', 'ar']) {
  const pre = lang === 'en' ? '' : '/ar', place = `${BASE}${pre}/explorer/${CITY}/${SLUG}/`;
  const T = lang === 'en'
    ? { offers: 'Offers', pct: '15% off', egp: '100 EGP off', until: 'Until Sun 13 Dec', counter: 'Show your 5argny ID at the counter.', going: "I'm going", youre: "You're going", ticket: 'Show ticket', tickets: 'My tickets', empty: 'No tickets yet.' }
    : { offers: 'العروض', pct: 'خصم 15%', egp: 'خصم 100 ج.م', until: 'لحد الأحد 13 ديسمبر', counter: 'ورّي كود خرجني عند الكاشير.', going: 'أنا رايح', youre: 'انت رايح', ticket: 'اعرض التذكرة', tickets: 'تذاكري', empty: 'مفيش تذاكر لسه.' };

  // 1. Offers section, percent + EGP (signed out)
  { const { ctx, state } = await context(browser, { signed: false, offers: OFFERS, rsvps: [] }); const page = await ctx.newPage();
    await page.goto(place, { waitUntil: 'networkidle' });
    const sec = page.locator('[data-place-offers]').first();
    await sec.waitFor({ timeout: 20000 }).catch(() => {});
    await sec.scrollIntoViewIfNeeded().catch(() => {}); await settle(page);
    const text = await sec.innerText().catch(() => '');
    for (const k of ['offers', 'pct', 'egp', 'until', 'counter']) check(`${lang} offers shows "${T[k]}"`, text.includes(T[k]), text.replace(/\n/g, ' | '));
    await shot(page, `place-offers-${lang}`);
    check(`${lang} offers: no write sent`, state.writes.length === 0, state.writes.join());
    await ctx.close(); }

  // 2. No section when the list is empty
  { const { ctx } = await context(browser, { signed: false, offers: [], rsvps: [] }); const page = await ctx.newPage();
    await page.goto(place, { waitUntil: 'networkidle' }); await settle(page);
    await page.locator('[data-act="event-open"]').first().scrollIntoViewIfNeeded().catch(() => {}); await settle(page);
    check(`${lang} empty offers: no section`, (await page.locator('[data-place-offers]').count()) === 0, 'section present');
    await shot(page, `place-no-offers-${lang}`);
    await ctx.close(); }

  // 3. Event sheet: I'm going → POST → You're going + Show ticket → the 5argny ID QR
  { const { ctx, state } = await context(browser, { signed: true, offers: [], rsvps: [] }); const page = await ctx.newPage();
    await page.goto(place, { waitUntil: 'networkidle' });
    page.on('response', (r) => { if (r.status() === 401) console.log('401', r.request().method(), r.url()); }); page.on('console', (x) => { if (x.type() === 'error') console.log('console.error', x.text().slice(0, 300)); }); page.on('request', (r) => { if (/rsvp|khargny-id/.test(r.url())) console.log('req', r.method(), r.url()); }); page.on('requestfailed', (r) => { if (/rsvp/.test(r.url())) console.log('failed', r.method(), r.failure()?.errorText); });
    await page.locator('[data-act="event-open"]').first().click(); await settle(page);
    const btn = page.locator('[data-act="rsvp-going"]').last();
    await btn.waitFor({ timeout: 10000 }).catch(() => {});
    check(`${lang} event sheet shows "${T.going}"`, (await btn.innerText().catch(() => '')).includes(T.going), await btn.innerText().catch(() => 'missing'));
    await shot(page, `event-going-toggle-${lang}`);
    await btn.click(); await page.locator('[data-act="rsvp-state"]').last().waitFor({ timeout: 10000 }).catch(() => {}); await settle(page);
    const st = await page.locator('[data-act="rsvp-state"]').last().innerText().catch(() => '');
    check(`${lang} going state "${T.youre}" + "${T.ticket}"`, st.includes(T.youre) && st.includes(T.ticket), st.replace(/\n/g, ' | '));
    check(`${lang} RSVP POST sent once`, state.writes.length === 1 && state.writes[0] === `POST /v1/tourism/customer/events/${EVENT.id}/rsvp`, state.writes.join());
    await shot(page, `event-going-state-${lang}`);
    await page.locator('[data-act="rsvp-ticket"]').last().click(); await page.locator('[data-code]').waitFor({ timeout: 10000 }).catch(() => {}); await settle(page);
    check(`${lang} Show ticket opens the 5argny ID`, (await page.locator('[data-code]').innerText().catch(() => '')) === '5A-7K3D-Q9PX', 'no code');
    await shot(page, `event-ticket-qr-${lang}`);
    await ctx.close(); }

  // 4. My tickets: list and empty
  for (const [name, rsvps] of [['tickets-list', [RSVP]], ['tickets-empty', []]]) {
    const { ctx } = await context(browser, { signed: true, offers: [], rsvps }); const page = await ctx.newPage();
    await page.goto(`${BASE}${pre}/settings/`, { waitUntil: 'networkidle' });
    const row = page.locator('[data-act="tickets-open"]');
    await row.waitFor({ timeout: 15000 }).catch(() => {});
    check(`${lang} Account row "${T.tickets}"`, (await row.innerText().catch(() => '')).includes(T.tickets), 'missing');
    await row.click(); await settle(page);
    if (rsvps.length) { const t = await page.locator('[data-act="ticket"]').first().innerText().catch(() => ''); check(`${lang} ticket row shows the event`, t.includes(lang === 'en' ? EVENT.titleEn : EVENT.titleAr), t.replace(/\n/g, ' | ')); }
    else check(`${lang} empty tickets "${T.empty}"`, (await page.locator('[data-act="tickets-empty"]').innerText().catch(() => '')) === T.empty, 'missing');
    await shot(page, `${name}-${lang}`);
    await ctx.close();
  }
}
await browser.close();
console.log(fails ? `PROOF FAILED: ${fails}` : 'PROOF PASSED');
console.log('aborted writes (never sent):', [...new Set(aborted)].join(', ') || 'none');
process.exit(fails ? 1 : 0);
