// W65 proof (row 21, ratings on the website): WebKit iPhone 15 against a local `next start -p 3156`.
// Production has no live trips and no reviews to show, so the trip/lister reads, the review routes and the signed-in reads
// are fixtures (shapes from the backend's W47 reviews.api.test.ts / reviews.service.ts); every other write is aborted and
// other GETs go to the real API with CORS headers added. A fake token stands for a signed-in customer.
// Usage: node .shots/w65/proof.mjs   (PW_PATH = a folder holding the playwright package)
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { webkit, devices } = require(process.env.PW_PATH || 'E:/ebneely/ebneely_khargny/worktrees/perf-probe/node_modules/playwright');
const BASE = process.env.BASE || 'http://localhost:3156', API = 'https://backend.5argny.com';
const cover = readFileSync(path.join(here, '../../public/images/intro/h1.jpg'));
mkdirSync(here, { recursive: true });

const agency = (id, name) => ({ id, name, kind: 'agency', verified: true, rating: 4.3, ratingCount: 4 });
const trip = (id, over = {}) => ({
  id, kind: 'trip', title: 'يوم في وادي الريان', titleEn: 'A day at Wadi El Rayan', destination: 'Wadi El Rayan', departureCity: 'Cairo',
  departureCitySlug: 'cairo', departureCityName: { en: 'Cairo', ar: 'القاهرة' }, destinationMapsUrl: null,
  startsAt: '2026-12-13T05:00:00.000Z', endsAt: '2026-12-13T18:00:00.000Z', priceEgp: 600, kidPriceEgp: 400, kidsAllowed: true,
  seatsTotal: 20, seatsBooked: 12, seatsLeft: 8, monitored: true, level: 'free', status: 'live', likeCount: 4, viewCount: 120, ratingCount: 25, rating: 4.3, liked: false,
  coverUrl: `/v1/tourism/trips/${id}/cover`, agency: agency('e2e-agency', 'Nile Steps Tours'), disclaimer: null, earlyBird: null, description: 'Lakes, waterfalls and the desert.', includes: 'Bus\nLunch', includeIds: [], includeItems: [], ...over,
});
const TRIP = trip('e2e-trip-1');
const TRIP2 = trip('e2e-trip-2', { title: 'سيوة', titleEn: 'Siwa weekend', ratingCount: 0, rating: null, agency: { ...agency('e2e-agency-2', 'Desert Path'), rating: null, ratingCount: 0 } });
const LISTER = { id: 'e2e-agency', name: 'Nile Steps Tours', kind: 'agency', city: 'Cairo', verified: true, createdAt: '2025-03-01T00:00:00Z',
  metrics: { trips: 1, likeCount: 4, viewCount: 120, ratingCount: 25, rating: 4.3, seatsBooked: 12 }, trips: [TRIP],
  hostRating: { count: 24, avg: 4.6 }, tripRating: { count: 25, avg: 4.3 }, distribution: { 1: 1, 2: 0, 3: 2, 4: 6, 5: 15 },
  topTags: [{ tag: 'friendly', count: 14 }, { tag: 'on_time', count: 11 }, { tag: 'as_described', count: 7 }] };
const LISTER2 = { id: 'e2e-agency-2', name: 'Desert Path', kind: 'agency', city: 'Giza', verified: true, createdAt: '2026-10-01T00:00:00Z',
  metrics: { trips: 1, likeCount: 0, viewCount: 3, ratingCount: 0, rating: null, seatsBooked: 0 }, trips: [TRIP2],
  hostRating: { count: 0, avg: null }, tripRating: { count: 0, avg: null }, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, topTags: [] };

const NAMES = ['Sara', 'Omar', 'Mona', 'Youssef', 'Nour', 'Karim', 'Hana', 'Ali'];
const TEXTS = ['The lakes were beautiful and the guide knew every stop.', 'بجد يوم حلو جدًا، الأتوبيس كان نضيف والأكل كويس.', 'Long drive but worth it.', null];
const review = (i) => ({
  id: `rv-${i}`, tripId: TRIP.id, name: NAMES[i % NAMES.length], stars: 5 - (i % 3), comment: TEXTS[i % 4],
  tripStars: i % 5 === 4 ? null : 5 - (i % 3), tripText: i % 5 === 4 ? null : TEXTS[i % 4], hostStars: 5 - (i % 2), hostTags: i % 2 ? ['on_time'] : ['friendly', 'safe'], hostText: i % 3 ? null : 'Very kind and on time.',
  reply: i === 0 ? { text: 'Thank you Sara, see you on the next trip!', at: '2026-12-02T09:00:00Z' } : i === 2 ? { text: 'شكرًا يا منى، نورتينا.', at: '2026-12-01T09:00:00Z' } : null,
  createdAt: new Date(Date.parse('2026-12-01T12:00:00Z') - i * 86400000).toISOString(), editedAt: null, tripTitle: TRIP.title, tripTitleEn: TRIP.titleEn,
});
const ALL = Array.from({ length: 25 }, (_, i) => review(i));

const tripOf = (over = {}) => ({ id: TRIP.id, title: TRIP.title, titleEn: TRIP.titleEn, destination: TRIP.destination, startsAt: TRIP.startsAt, endsAt: TRIP.endsAt, status: 'live', priceEgp: 600, kidPriceEgp: 400, monitored: true, coverUrl: TRIP.coverUrl, ...over });
const row = (id, over = {}, t = {}) => ({ id, status: 'booked', adults: 2, kids: 0, seats: 2, totalEgp: 1200, createdAt: '2026-11-01T10:00:00Z', cancelledAt: null, rated: false, trip: tripOf(t), agency: { id: 'e2e-agency', name: 'Nile Steps Tours' }, ...over });
const PAST = [
  row('bk-rate', {}, { titleEn: 'Siwa weekend', title: 'رحلة سيوة', startsAt: '2026-11-28T04:30:00.000Z', endsAt: '2026-11-29T18:00:00.000Z' }),
  row('bk-edit', {}, { titleEn: 'Fayoum day', title: 'الفيوم', startsAt: '2026-11-26T05:00:00.000Z', endsAt: '2026-11-26T18:00:00.000Z' }),
  row('bk-closed', {}, { titleEn: 'Dahab dive', title: 'دهب', startsAt: '2026-11-15T06:00:00.000Z', endsAt: '2026-11-16T18:00:00.000Z' }),
];
const CANCELLED = [row('bk-cx', { status: 'cancelled', cancelledAt: '2026-11-10T10:00:00Z' }, { titleEn: 'Alex day', title: 'إسكندرية', startsAt: '2026-11-14T05:00:00.000Z' })];
const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString();
const own = (id, editableUntil, o = {}) => ({ id, bookingId: id, tripStars: 4, tripText: 'Great day out.', hostStars: 5, hostTags: ['on_time', 'friendly'], hostText: null, status: 'visible', reply: null, createdAt: '2026-11-27T10:00:00Z', editedAt: null, editableUntil, ...o });
const STATES = {
  'bk-rate': { canReview: true, reason: null, opensAt: '2026-11-29T18:00:00Z', closesAt: inDays(9), editableUntil: null, review: null },
  'bk-edit': { canReview: false, reason: 'ALREADY_REVIEWED', opensAt: '2026-11-26T18:00:00Z', closesAt: inDays(7), editableUntil: inDays(1), review: own('rv-own-1', inDays(1)) },
  'bk-closed': { canReview: false, reason: 'ALREADY_REVIEWED', opensAt: '2026-11-16T18:00:00Z', closesAt: inDays(-2), editableUntil: inDays(-10), review: own('rv-own-2', inDays(-10), { tripStars: 3, hostStars: null, hostTags: [] }) },
};
const ME = { user: { id: 'e2e-user', name: 'E2E Tester', email: 'e2e@example.com', kind: 'customer', phone: '+201000000000' }, profile: { inviteCode: 'E2E', nationalIdLast4: '1234' }, bookings: [], rewards: [], invites: null };

const state = { post: 'ok', reviewsFail: false };
const writes = [];
const ok = (data, status = 200) => ({ status, body: JSON.stringify({ success: true, data, timestamp: new Date().toISOString() }) });
const fail = (status, code) => ({ status, body: JSON.stringify({ success: false, error: { code, message: code }, timestamp: new Date().toISOString() }) });
const POSTS = { REVIEW_WINDOW_CLOSED: fail(409, 'REVIEW_WINDOW_CLOSED'), OWN_TRIP: fail(403, 'OWN_TRIP'), TRIP_CANCELLED: fail(403, 'TRIP_CANCELLED'), TOO_MANY_REVIEWS: fail(429, 'TOO_MANY_REVIEWS'), BOOM: fail(500, 'INTERNAL_ERROR') };
const page = (list, url) => { const skip = Number(url.searchParams.get('skip') || 0), limit = Number(url.searchParams.get('limit') || 20); return list.slice(skip, skip + limit); };

async function api(route) {
  const req = route.request(), url = new URL(req.url()), p = url.pathname, m = req.method();
  const cors = { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'content-type': 'application/json' };
  const send = (r) => route.fulfill({ status: r.status, headers: cors, body: r.body });
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (/^\/v1\/tourism\/trips\/e2e-trip-\d\/cover$/.test(p)) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/jpeg' }, body: cover });
  if (m === 'GET') {
    if (p === `/v1/tourism/trips/${TRIP.id}`) return send(ok(TRIP));
    if (p === `/v1/tourism/trips/${TRIP2.id}`) return send(ok(TRIP2));
    if (p === '/v1/tourism/trips') return send(ok([TRIP, TRIP2]));
    if (p === '/v1/tourism/trips/facets') return send(ok({ categories: [], cities: [], price: null, total: 2 }));
    if (p === `/v1/tourism/trips/${TRIP.id}/ratings`) return send(state.reviewsFail ? fail(500, 'INTERNAL_ERROR') : ok(page(ALL, url)));
    if (p === `/v1/tourism/trips/${TRIP2.id}/ratings`) return send(ok([]));
    if (p === '/v1/tourism/listers/e2e-agency') return send(ok(LISTER));
    if (p === '/v1/tourism/listers/e2e-agency-2') return send(ok(LISTER2));
    if (p === '/v1/tourism/listers/e2e-agency/reviews') return send(ok(page(ALL, url)));
    if (p === '/v1/tourism/listers/e2e-agency-2/reviews') return send(ok([]));
    if (p === '/v1/tourism/customer/me') return send(ok(ME));
    if (p === '/v1/me') return send(ok({ id: 'e2e-user', name: 'E2E Tester', email: 'e2e@example.com', kind: 'customer', phone: '+201000000000', phoneVerified: true }));
    if (p === '/v1/tourism/me/options') return send(ok({ canListTrips: false, canListPlace: false, monetize: null }));
    if (p === '/v1/me/khargny-id') return send(ok({ id: 'e2e-user', code: '5A-E2E-0001', signedIn: true }));
    if (p === '/v1/tourism/customer/bookings') { const s = url.searchParams.get('scope'); return send(ok(s === 'past' ? PAST : s === 'cancelled' ? CANCELLED : [])); }
    const st = p.match(/^\/v1\/tourism\/customer\/bookings\/([^/]+)\/review-state$/);
    if (st) return send(STATES[st[1]] ? ok(STATES[st[1]]) : fail(404, 'BOOKING_NOT_FOUND'));
    try { const r = await route.fetch(); return route.fulfill({ status: r.status(), headers: { ...r.headers(), ...cors, 'content-type': r.headers()['content-type'] || 'application/json' }, body: await r.body() }); } catch { return route.abort(); }
  }
  writes.push(`${m} ${p} ${req.postData() ?? ''}`.trim());
  const rv = p.match(/^\/v1\/tourism\/customer\/bookings\/([^/]+)\/review$/);
  if (rv && (m === 'POST' || m === 'PATCH')) {
    if (state.post === 'NETWORK') return route.abort('internetdisconnected');
    if (state.post !== 'ok') return send(POSTS[state.post]);
    return send(ok(own(`rv-${rv[1]}`, inDays(2), JSON.parse(req.postData() || '{}')), m === 'POST' ? 201 : 200));
  }
  if (rv && m === 'DELETE') return send(ok({ deleted: true }));
  if (m === 'POST' && /^\/v1\/tourism\/customer\/reviews\/[^/]+\/report$/.test(p)) return send(ok({ reported: true }, 201));
  return route.abort(); // every other write is blocked
}

async function site(route) {
  const req = route.request();
  if (req.resourceType() !== 'document') return route.continue();
  const r = await route.fetch({ maxRedirects: 0 });
  const h = { ...r.headers() }; delete h['content-security-policy']; delete h['strict-transport-security'];
  return route.fulfill({ status: r.status(), headers: h, body: await r.body() });
}

const shots = [], checks = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (lang, what, got, want) => { const pass = want instanceof RegExp ? want.test(got ?? '') : got === want; checks.push(`${pass ? 'PASS' : 'FAIL'} [${lang}] ${what}: ${JSON.stringify(got)}`); };
async function shot(pg, name) { await wait(700); await pg.screenshot({ path: path.join(here, `${name}.png`) }); shots.push(`${name}.png`); console.log('shot', name); }
const text = async (loc) => (await loc.first().textContent())?.trim();

async function run(lang) {
  const ar = lang === 'ar', pre = ar ? '/ar' : '';
  const browser = await webkit.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: ar ? 'ar-EG' : 'en-US', timezoneId: 'Africa/Cairo' });
  await ctx.addInitScript(() => { localStorage.setItem('kh.onboarded', '1'); localStorage.setItem('kh.getApp', String(Date.now())); localStorage.setItem('kh.loveHint', '1'); localStorage.setItem('khg.trips.token', 'e2e-fake-token'); });
  await ctx.route(`${API}/**`, api);
  await ctx.route(`${BASE}/**`, site);
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => console.log(`[${lang}] pageerror`, e.message));
  state.post = 'ok'; state.reviewsFail = false;
  const alert = pg.locator('[data-form="rate"] [role="alert"]');
  const toast = pg.locator('.toast');

  // A. My trips > Past: Rate your trip / stars + Edit / stars only; nothing on a cancelled booking
  await pg.goto(`${BASE}${pre}/account/trips/?tab=past`);
  await pg.locator('[data-rate="rate"]').waitFor({ timeout: 30000 });
  await pg.locator('[data-rate="closed"]').waitFor();
  check(lang, 'past actions', await pg.locator('[data-rate]').evaluateAll((els) => els.map((e) => e.getAttribute('data-rate')).join(',')), 'rate,edit,closed');
  check(lang, 'rate button', await text(pg.locator('[data-act="rate-open"]')), ar ? 'قيّم رحلتك' : 'Rate your trip');
  await shot(pg, `${lang}-01-my-trips-past`);

  // B. the rate sheet: nothing rated is refused before sending
  await pg.click('[data-act="rate-open"]');
  await pg.locator('[data-form="rate"]').waitFor();
  await shot(pg, `${lang}-02-rate-sheet`);
  const before = writes.length;
  await pg.click('[data-act="rate-send"]');
  await alert.waitFor();
  check(lang, 'empty refused', await text(alert), ar ? 'ادّي الرحلة أو المنظّم نجمة واحدة على الأقل.' : 'Give the trip or the organizer at least one star.');
  check(lang, 'empty sent nothing', String(writes.length - before), '0');
  await shot(pg, `${lang}-03-error-empty`);
  // both parts, tags
  await pg.click('[data-act="star-trip-4"]'); await pg.fill('[data-field="trip-text"]', ar ? 'يوم جميل' : 'Lovely day');
  await pg.click('[data-act="star-host-5"]'); await pg.click('[data-tag="on_time"]'); await pg.click('[data-tag="friendly"]');
  await pg.locator('[data-part="trip"]').scrollIntoViewIfNeeded();
  await shot(pg, `${lang}-04-rate-both-parts`);
  await pg.locator('[data-act="rate-send"]').scrollIntoViewIfNeeded();
  await shot(pg, `${lang}-05-rate-tags`);
  // each server refusal, its own message
  const want = ar
    ? { REVIEW_WINDOW_CLOSED: 'التقييم اتقفل: التقييم مفتوح 14 يوم بعد الرحلة.', OWN_TRIP: 'ماينفعش تقيّم رحلتك إنت.', TRIP_CANCELLED: 'المنظّم لغى الرحلة دي، فماينفعش تتقيّم.', TOO_MANY_REVIEWS: 'كتبت تقييمات كتير النهارده. جرّب بكرة.', NETWORK: 'مفيش اتصال، جرب تاني', BOOM: 'حصلت مشكلة. جرّب تاني.' }
    : { REVIEW_WINDOW_CLOSED: 'Rating closed: reviews are open for 14 days after the trip.', OWN_TRIP: "You can't rate your own trip.", TRIP_CANCELLED: 'The organizer cancelled this trip, so it can’t be rated.', TOO_MANY_REVIEWS: 'You wrote many reviews today. Try again tomorrow.', NETWORK: 'No connection. Try again', BOOM: 'Something went wrong. Try again.' };
  for (const code of Object.keys(want)) {
    state.post = code;
    await pg.click('[data-act="rate-send"]');
    await pg.waitForFunction((w) => document.querySelector('[data-form="rate"] [role="alert"]')?.textContent?.trim() === w, want[code], { timeout: 8000 }).catch(() => {});
    check(lang, `error ${code}`, await text(alert), want[code]);
    await shot(pg, `${lang}-06-error-${code.toLowerCase()}`);
  }
  // success: POST with both parts, the toast
  state.post = 'ok';
  await pg.click('[data-act="rate-send"]');
  await toast.waitFor();
  check(lang, 'sent toast', await text(toast), ar ? 'شكرًا على تقييمك' : 'Thanks for your review');
  check(lang, 'POST body', writes.filter((w) => w.startsWith('POST /v1/tourism/customer/bookings/bk-rate/review')).pop(),
    `POST /v1/tourism/customer/bookings/bk-rate/review {"tripStars":4,"tripText":"${ar ? 'يوم جميل' : 'Lovely day'}","hostStars":5,"hostTags":["on_time","friendly"],"hostText":null}`);
  await shot(pg, `${lang}-07-sent`);

  // C. edit state: the review given, PATCH, delete with confirm
  await wait(600);
  await pg.click('[data-act="rate-edit"]');
  await pg.locator('[data-form="rate"]').waitFor();
  check(lang, 'edit prefilled', await pg.locator('[data-stars="trip"] [aria-checked="true"]').getAttribute('data-act'), 'star-trip-4');
  await shot(pg, `${lang}-08-edit-state`);
  await pg.click('[data-act="skip-trip"]'); // drop the trip part: PATCH sends it as null
  await pg.click('[data-act="rate-send"]');
  await toast.waitFor();
  check(lang, 'PATCH body', writes.filter((w) => w.startsWith('PATCH ')).pop(), 'PATCH /v1/tourism/customer/bookings/bk-edit/review {"tripStars":null,"tripText":null,"hostStars":5,"hostTags":["on_time","friendly"],"hostText":null}');
  await wait(600);
  await pg.click('[data-act="rate-edit"]');
  await pg.locator('[data-act="rate-delete"]').scrollIntoViewIfNeeded();
  await pg.click('[data-act="rate-delete"]');
  await pg.locator('[data-form="rate-delete"]').waitFor();
  await shot(pg, `${lang}-09-delete-confirm`);
  await pg.click('[data-act="delete-confirm"]');
  await toast.waitFor();
  check(lang, 'DELETE sent', writes.filter((w) => w.startsWith('DELETE ')).pop(), 'DELETE /v1/tourism/customer/bookings/bk-edit/review');

  // D. the listing's Reviews section: average, newest 3, the reply indented
  await pg.goto(`${BASE}${pre}/marketplace/${TRIP.id}/`);
  const sec = pg.locator('section[aria-label="reviews"]');
  await sec.locator('[data-review]').first().waitFor({ timeout: 30000 });
  await sec.scrollIntoViewIfNeeded();
  check(lang, 'listing average', await text(sec.locator('[data-average="trip"] > b')), '4.3');
  check(lang, 'listing count', await text(sec.locator('[data-average="trip"] > .t-small')), ar ? '25 تقييم' : '25 reviews');
  check(lang, 'listing rows', String(await sec.locator('[data-review]').count()), '3');
  check(lang, 'reply shown', await text(sec.locator('[data-reply] p')), 'Thank you Sara, see you on the next trip!');
  await shot(pg, `${lang}-10-listing-reviews`);
  // report from its menu
  await sec.locator('[data-act="review-more"]').first().click();
  await pg.locator('[data-form="report-review"]').waitFor();
  await shot(pg, `${lang}-11-report-reasons`);
  await pg.click('[data-reason="spam"]');
  await toast.waitFor();
  check(lang, 'report sent', writes.filter((w) => w.includes('/report')).pop(), 'POST /v1/tourism/customer/reviews/rv-0/report {"reason":"spam"}');
  await shot(pg, `${lang}-12-reported`);
  // See all: paged (20, then 5 more on scroll)
  await wait(800);
  await sec.locator('[data-act="reviews-all"]').click();
  const all = pg.locator('[data-list="all-reviews"]');
  await all.locator('[data-review]').first().waitFor();
  await shot(pg, `${lang}-13-see-all`);
  await all.locator('[data-review]').nth(19).scrollIntoViewIfNeeded();
  await pg.waitForFunction(() => document.querySelectorAll('[data-list="all-reviews"] [data-review]').length === 25, null, { timeout: 8000 }).catch(() => {});
  check(lang, 'see all paged', String(await all.locator('[data-review]').count()), '25');
  await all.locator('[data-review]').nth(24).scrollIntoViewIfNeeded();
  await shot(pg, `${lang}-14-see-all-page-2`);

  // E. the organizer page: averages, 5..1 bars, top 3 tags, paged reviews
  await pg.goto(`${BASE}${pre}/host/e2e-agency/`);
  const hs = pg.locator('section[aria-label="reviews"]');
  await hs.locator('[data-review]').first().waitFor({ timeout: 30000 });
  await hs.scrollIntoViewIfNeeded();
  check(lang, 'host average', await text(hs.locator('[data-average="host"] > b')), '4.6');
  check(lang, 'trip average', await text(hs.locator('[data-average="trip"] > b')), '4.3');
  check(lang, 'bars', await hs.locator('[data-bar]').evaluateAll((els) => els.map((e) => e.getAttribute('data-bar') + ':' + e.lastElementChild.textContent).join(' ')), '5:15 4:6 3:2 2:0 1:1');
  check(lang, 'top tags', await hs.locator('[data-top-tags] [data-tag]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tag')).join(',')), 'friendly,on_time,as_described');
  await shot(pg, `${lang}-15-organizer`);
  await hs.locator('[data-review]').nth(2).scrollIntoViewIfNeeded();
  await shot(pg, `${lang}-16-organizer-reviews`);

  // F. empty states
  await pg.goto(`${BASE}${pre}/marketplace/${TRIP2.id}/`);
  await pg.locator('section[aria-label="reviews"] [data-state="no-reviews"]').waitFor({ timeout: 30000 });
  await pg.locator('section[aria-label="reviews"]').scrollIntoViewIfNeeded();
  check(lang, 'listing empty', await text(pg.locator('[data-state="no-reviews"]')), ar ? 'مفيش تقييمات لسه.' : 'No reviews yet.');
  await shot(pg, `${lang}-17-listing-empty`);
  await pg.goto(`${BASE}${pre}/host/e2e-agency-2/`);
  await pg.locator('section[aria-label="reviews"] [data-state="no-reviews"]').waitFor({ timeout: 30000 });
  await pg.locator('section[aria-label="reviews"]').scrollIntoViewIfNeeded();
  await shot(pg, `${lang}-18-organizer-empty`);

  // G. the reviews read fails: its own message and Try again (the listing itself still shows)
  state.reviewsFail = true;
  await pg.goto(`${BASE}${pre}/marketplace/${TRIP.id}/`);
  await pg.locator('[data-state="reviews-failed"]').waitFor({ timeout: 30000 });
  await pg.locator('[data-state="reviews-failed"]').scrollIntoViewIfNeeded();
  check(lang, 'load failed', await text(pg.locator('[data-state="reviews-failed"] p')), ar ? 'ماقدرناش نحمّل التقييمات.' : "Couldn't load the reviews.");
  await shot(pg, `${lang}-19-reviews-load-failed`);
  await browser.close();
}

for (const lang of ['en', 'ar']) await run(lang);
console.log('writes seen (all mocked or aborted):', writes);
console.log(checks.join('\n'));
console.log(`CHECKS: ${checks.filter((c) => c.startsWith('PASS')).length} passed, ${checks.filter((c) => c.startsWith('FAIL')).length} failed`);
console.log('shots:', shots.join(', '));
