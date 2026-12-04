// W52 proof: WebKit iPhone 15 against a local `next start -p 3151`. Production has no booking fields (and no live trips),
// so the trip reads and the booking endpoints are fixtures (shapes from API.md W43); every other write is aborted and
// other GETs go to the real API with CORS headers added. A fake token stands for a signed-in customer.
// Usage: node .shots/w52/proof.mjs   (PW_PATH = a folder holding the playwright package)
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { webkit, devices } = require(process.env.PW_PATH || 'E:/ebneely/ebneely_khargny/worktrees/perf-probe/node_modules/playwright');
const BASE = process.env.BASE || 'http://localhost:3151', API = 'https://backend.5argny.com';
const cover = readFileSync(path.join(here, '../../public/images/intro/h1.jpg'));
mkdirSync(here, { recursive: true });

const TRIP = {
  id: 'e2e-trip-1', kind: 'trip', title: 'يوم في وادي الريان', titleEn: 'A day at Wadi El Rayan', destination: 'Wadi El Rayan', departureCity: 'Cairo',
  departureCitySlug: 'cairo', departureCityName: { en: 'Cairo', ar: 'القاهرة' }, destinationMapsUrl: null,
  startsAt: '2026-12-13T05:00:00.000Z', endsAt: '2026-12-13T18:00:00.000Z', priceEgp: 600, kidPriceEgp: 400, kidsAllowed: true,
  seatsTotal: 20, seatsBooked: 12, seatsLeft: 8, monitored: false, level: 'free', status: 'live', likeCount: 4, viewCount: 120, ratingCount: 0, rating: null, liked: false,
  coverUrl: '/v1/tourism/trips/e2e-trip-1/cover', agency: { id: 'e2e-agency', name: 'Nile Steps Tours', kind: 'agency', verified: true, rating: null, ratingCount: 0 },
  disclaimer: { en: 'Not supervised by 5argny.', ar: 'مش تحت إشراف خرجني.' }, earlyBird: 3, description: 'Lakes, waterfalls and the desert.', includes: 'Bus\nLunch', includeIds: [], includeItems: [],
};
const LISTER = { id: 'e2e-agency', name: 'Nile Steps Tours', kind: 'agency', city: 'Cairo', verified: true, metrics: { trips: 1, likeCount: 4, viewCount: 120, ratingCount: 0, rating: null, seatsBooked: 12 }, trips: [TRIP] };
const tripOf = (over = {}) => ({ id: TRIP.id, title: TRIP.title, titleEn: TRIP.titleEn, destination: TRIP.destination, startsAt: TRIP.startsAt, endsAt: TRIP.endsAt, status: 'live', priceEgp: 600, kidPriceEgp: 400, monitored: false, coverUrl: TRIP.coverUrl, ...over });
const row = (id, over = {}, trip = {}) => ({ id, status: 'booked', adults: 2, kids: 1, seats: 3, totalEgp: 1600, createdAt: '2026-12-01T10:00:00Z', cancelledAt: null, rated: false, trip: tripOf(trip), agency: { id: 'e2e-agency', name: 'Nile Steps Tours' }, ...over });
const BOOKINGS = {
  upcoming: [row('bk-1')],
  past: [row('bk-2', { adults: 1, kids: 0, seats: 1, totalEgp: 450 }, { title: 'رحلة سيوة', titleEn: 'Siwa weekend', startsAt: '2026-11-20T04:30:00.000Z', endsAt: '2026-11-22T18:00:00.000Z', priceEgp: 450 })],
  cancelled: [
    row('bk-3', { status: 'cancelled', adults: 3, kids: 0, seats: 3, totalEgp: 2400, cancelledAt: '2026-11-10T10:00:00Z' }, { title: 'الفيوم', titleEn: 'Fayoum day', startsAt: '2026-11-14T05:00:00.000Z', priceEgp: 800 }),
    row('bk-4', { adults: 2, kids: 2, seats: 4, totalEgp: null }, { title: 'دهب', titleEn: 'Dahab dive', status: 'cancelled', startsAt: '2026-11-07T06:00:00.000Z', priceEgp: 1250, kidPriceEgp: null }),
  ],
};
const ME = { user: { id: 'e2e-user', name: 'E2E Tester', email: 'e2e@example.com', kind: 'customer', phone: '+201000000000' }, profile: { inviteCode: 'E2E', nationalIdLast4: '1234' }, bookings: [], rewards: [], invites: null };

const state = { post: 'ok', empty: false };
const writes = [];
const ok = (data) => ({ status: 200, body: JSON.stringify({ success: true, data, timestamp: new Date().toISOString() }) });
const fail = (status, code) => ({ status, body: JSON.stringify({ success: false, error: { code, message: code }, timestamp: new Date().toISOString() }) });
const POSTS = { NOT_ENOUGH_SEATS: fail(409, 'NOT_ENOUGH_SEATS'), ALREADY_BOOKED: fail(409, 'ALREADY_BOOKED'), TRIP_NOT_FOUND: fail(404, 'TRIP_NOT_FOUND'), DISCLAIMER_REQUIRED: fail(422, 'DISCLAIMER_REQUIRED'), UNAUTHORIZED: fail(401, 'UNAUTHORIZED'), BOOM: fail(500, 'INTERNAL_ERROR') };

async function api(route) {
  const req = route.request(), url = new URL(req.url()), p = url.pathname, m = req.method();
  const cors = { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS', 'content-type': 'application/json' };
  const send = (r) => route.fulfill({ status: r.status, headers: cors, body: r.body });
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (p === `/v1/tourism/trips/${TRIP.id}/cover`) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/jpeg' }, body: cover });
  if (m === 'GET') {
    if (p === `/v1/tourism/trips/${TRIP.id}`) return send(ok(TRIP));
    if (p === '/v1/tourism/trips') return send(ok([TRIP]));
    if (p === '/v1/tourism/trips/facets') return send(ok({ categories: [], cities: [], price: null, total: 1 }));
    if (p === `/v1/tourism/trips/${TRIP.id}/ratings`) return send(ok([]));
    if (p === '/v1/tourism/listers/e2e-agency') return send(ok(LISTER));
    if (p === '/v1/tourism/customer/me') return send(ok({ ...ME, bookings: state.empty ? [] : [{ ...BOOKINGS.upcoming[0], trip: { ...tripOf() } }] }));
    if (p === '/v1/me') return send(ok({ id: 'e2e-user', name: 'E2E Tester', email: 'e2e@example.com', kind: 'customer', phone: '+201000000000', phoneVerified: true }));
    if (p === '/v1/tourism/me/options') return send(ok({ canListTrips: false, canListPlace: false, monetize: null }));
    if (p === '/v1/me/khargny-id') return send(ok({ id: 'e2e-user', code: '5A-E2E-0001', signedIn: true }));
    if (p === '/v1/tourism/customer/bookings') return send(ok(state.empty ? [] : BOOKINGS[url.searchParams.get('scope') || 'upcoming'] ?? []));
    if (/^\/v1\/tourism\/customer\/bookings\/[^/]+\/messages$/.test(p)) return send(ok([{ id: 'm1', sender: 'agency', body: 'Welcome! The bus leaves at 7.', masked: false, createdAt: '2026-12-02T10:00:00Z' }]));
    try { const r = await route.fetch(); return route.fulfill({ status: r.status(), headers: { ...r.headers(), ...cors, 'content-type': r.headers()['content-type'] || 'application/json' }, body: await r.body() }); } catch { return route.abort(); }
  }
  writes.push(`${m} ${p}${m === 'POST' && p === '/v1/tourism/customer/bookings' ? ' ' + req.postData() : ''}`);
  if (m === 'POST' && p === '/v1/tourism/customer/bookings') {
    if (state.post === 'ok') return send({ status: 201, body: JSON.stringify({ success: true, data: { booking: { id: 'bk-new', adults: 2, kids: 1, seats: 3, totalEgp: 1600, status: 'booked' }, reward: { id: 'rw-1', kind: 'early_bird', amountEgp: 250, status: 'waiting', sourceBookingId: 'bk-new', agencyName: 'Nile Steps Tours', cashGivenAt: null, answeredAt: null } }, timestamp: '' }) });
    return send(POSTS[state.post]);
  }
  if (m === 'POST' && /\/cancel$/.test(p)) return send(ok({ id: 'bk-1', status: 'cancelled' }));
  return route.abort(); // every other write is blocked
}

async function site(route) {
  const req = route.request();
  if (req.resourceType() !== 'document') return route.continue();
  const r = await route.fetch({ maxRedirects: 0 });
  const h = { ...r.headers() }; delete h['content-security-policy']; delete h['strict-transport-security'];
  return route.fulfill({ status: r.status(), headers: h, body: await r.body() });
}

const shots = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name) { await wait(700); const f = path.join(here, `${name}.png`); await page.screenshot({ path: f }); shots.push(`${name}.png`); console.log('shot', name); }

async function run(lang) {
  const pre = lang === 'ar' ? '/ar' : '';
  const browser = await webkit.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: lang === 'ar' ? 'ar-EG' : 'en-US', timezoneId: 'Africa/Cairo' });
  await ctx.addInitScript(() => { localStorage.setItem('kh.onboarded', '1'); localStorage.setItem('kh.getApp', String(Date.now())); localStorage.setItem('kh.loveHint', '1'); localStorage.setItem('khg.trips.token', 'e2e-fake-token'); });
  await ctx.route(`${API}/**`, api);
  await ctx.route(`${BASE}/**`, site);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${lang}] pageerror`, e.message));
  state.post = 'ok'; state.empty = false;

  // A. the listing foot
  await page.goto(`${BASE}${pre}/marketplace/${TRIP.id}/`);
  const bookBtn = page.locator('.sheet-foot [data-act="book"]');
  await bookBtn.waitFor({ timeout: 30000 });
  await shot(page, `${lang}-01-listing-foot`);
  // B. the booking sheet: 2 adults + 1 kid
  await bookBtn.click();
  await page.locator('[data-form="book"]').waitFor();
  await page.click('[data-act="adults-plus"]'); await page.click('[data-act="kids-plus"]');
  await shot(page, `${lang}-02-book-sheet`);
  const total = await page.locator('[data-total]').textContent();
  console.log(`[${lang}] total`, total, '| confirm:', (await page.locator('[data-act="book-confirm"]').textContent())?.trim());
  // errors, each its own message (the disclaimer one is checked before sending)
  await page.click('[data-act="book-confirm"]');
  await shot(page, `${lang}-03-error-disclaimer`);
  await page.click('[data-act="book-accept"]');
  for (const [code, name] of [['NOT_ENOUGH_SEATS', 'seats'], ['ALREADY_BOOKED', 'already'], ['TRIP_NOT_FOUND', 'closed'], ['UNAUTHORIZED', 'signin'], ['BOOM', 'other']]) {
    state.post = code;
    await page.click('[data-act="book-confirm"]', { timeout: 5000 }).catch(async () => { console.log(`[${lang}] confirm disabled after`, code); });
    await page.locator('[role="alert"][data-problem]').waitFor();
    console.log(`[${lang}] ${code} ->`, (await page.locator('[role="alert"][data-problem] p').textContent())?.trim());
    await shot(page, `${lang}-04-error-${name}`);
    if (code === 'TRIP_NOT_FOUND') { // closed disables Book; reopen the sheet for the next answers
      await page.keyboard.press('Escape'); await wait(500);
      await bookBtn.click(); await page.locator('[data-form="book"]').waitFor(); await page.click('[data-act="adults-plus"]'); await page.click('[data-act="kids-plus"]'); await page.click('[data-act="book-accept"]');
    }
  }
  // success
  state.post = 'ok';
  await page.click('[data-act="book-confirm"]');
  await page.locator('[data-book="done"]').waitFor();
  await shot(page, `${lang}-05-success`);

  // C. My trips
  await page.goto(`${BASE}${pre}/account/trips/`);
  await page.locator('[data-list="upcoming"]').waitFor({ timeout: 30000 });
  await shot(page, `${lang}-06-my-trips-upcoming`);
  await page.click('[data-act="booking-open"]');
  await page.locator('[data-booking-sheet]').waitFor();
  await shot(page, `${lang}-07-booking-sheet`);
  await page.click('[data-act="booking-cancel"]');
  await page.locator('[data-form="cancel"]').waitFor();
  await shot(page, `${lang}-08-cancel-confirm`);
  await page.click('[data-act="cancel-keep"]'); await wait(300); await page.keyboard.press('Escape'); await wait(500);
  await page.click(`.seg button[data-v="past"]`);
  await page.locator('[data-list="past"]').waitFor();
  await shot(page, `${lang}-09-my-trips-past`);
  state.empty = true;
  await page.goto(`${BASE}${pre}/account/trips/`);
  await page.getByText(lang === 'ar' ? 'مفيش رحلات جاية' : 'No upcoming trips').waitFor({ timeout: 30000 });
  await shot(page, `${lang}-10-my-trips-empty-upcoming`);
  await page.click(`.seg button[data-v="past"]`);
  await page.getByText(lang === 'ar' ? 'مفيش رحلات قبل كده' : 'No past trips yet').waitFor();
  await shot(page, `${lang}-11-my-trips-empty-past`);
  // the Account row beside Saved
  state.empty = false;
  await page.goto(`${BASE}${pre}/account/`);
  await page.locator('[data-act="my-trips"]').waitFor({ timeout: 30000 });
  await page.locator('[data-act="my-trips"]').scrollIntoViewIfNeeded();
  await shot(page, `${lang}-12-account-row`);
  await browser.close();
}

for (const lang of ['en', 'ar']) await run(lang);
console.log('writes seen (all mocked or aborted):', writes);
console.log('shots:', shots.join(', '));
