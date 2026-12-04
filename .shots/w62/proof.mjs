// W62 proof: WebKit iPhone 15 against a local `next start -p 3162` (3155 was taken by another session's proof).
// The chat routes need a signed-in account, so they and the signed-in reads are fixtures (shapes from the backend
// chat.service.ts / W45 "Endpoints"); trips are fixtures too; every other write is aborted; other GETs go to the real API.
// Usage: node .shots/w62/proof.mjs   (PW_PATH = a folder holding the playwright package)
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { webkit, devices } = require(process.env.PW_PATH || 'E:/ebneely/ebneely_khargny/worktrees/perf-probe/node_modules/playwright');
const BASE = process.env.BASE || 'http://localhost:3162';
const cover = readFileSync(path.join(here, '../../public/images/intro/h1.jpg'));
mkdirSync(here, { recursive: true });

const TRIP = {
  id: '11111111-1111-4111-8111-111111111111', kind: 'trip', title: 'يوم في وادي الريان', titleEn: 'A day at Wadi El Rayan', destination: 'Wadi El Rayan', departureCity: 'Cairo',
  departureCitySlug: 'cairo', departureCityName: { en: 'Cairo', ar: 'القاهرة' }, destinationMapsUrl: null,
  startsAt: '2026-12-13T05:00:00.000Z', endsAt: '2026-12-13T18:00:00.000Z', priceEgp: 600, seatsTotal: 20, seatsBooked: 12, seatsLeft: 8, monitored: false, level: 'free', status: 'live',
  likeCount: 4, viewCount: 120, ratingCount: 0, rating: null, liked: false, coverUrl: '/v1/tourism/trips/11111111-1111-4111-8111-111111111111/cover',
  agency: { id: 'e2e-agency', name: 'Nile Steps Tours', kind: 'agency', verified: true, rating: null, ratingCount: 0 },
  disclaimer: null, earlyBird: null, description: 'Lakes, waterfalls and the desert.', includes: 'Bus\nLunch', includeIds: [], includeItems: [],
};
const LISTER = { id: 'e2e-agency', name: 'Nile Steps Tours', kind: 'agency', city: 'Cairo', verified: true, metrics: { trips: 1, likeCount: 4, viewCount: 120, ratingCount: 0, rating: null, seatsBooked: 12 }, trips: [TRIP] };
const CID = '22222222-2222-4222-8222-222222222222';
const ME = { user: { id: 'e2e-user', name: 'E2E Tester', email: 'e2e@example.com', kind: 'customer', phone: '+201000000000' }, profile: { inviteCode: 'E2E', nationalIdLast4: '1234' },
  bookings: [{ id: 'bk-1', seats: 2, status: 'booked', createdAt: '2026-12-01T10:00:00Z', trip: { id: TRIP.id, title: TRIP.title, titleEn: TRIP.titleEn, destination: TRIP.destination, startsAt: TRIP.startsAt, priceEgp: 600, monitored: false }, agency: { id: 'e2e-agency', name: 'Nile Steps Tours' } }],
  rewards: [], invites: null };

const H = 3600e3, D = 24 * H, now = Date.now();
const at = (ms) => new Date(ms).toISOString();
const BODIES = {
  en: ['Hi! Thanks for asking about Wadi El Rayan.', 'Is lunch included?', 'Yes, lunch and the bus are included.', 'Call me on ***********', 'Great, booking now.'],
  ar: ['أهلاً! شكراً إنك سألت عن وادي الريان.', 'الغدا معمول حسابه؟', 'أيوه، الغدا والأتوبيس معمول حسابهم.', 'كلمني على ***********', 'تمام، هحجز دلوقتي.'],
};
let msgs = [], state = {};
const reset = (lang) => {
  const b = BODIES[lang];
  msgs = [
    { seq: 1, sender: 'agency', body: b[0], masked: false, createdAt: at(now - 2 * D) },
    { seq: 2, sender: 'customer', body: b[1], masked: false, createdAt: at(now - 2 * D + 3 * 60e3) },
    { seq: 3, sender: 'agency', body: b[2], masked: false, createdAt: at(now - D) },
    { seq: 4, sender: 'agency', body: b[3], masked: true, createdAt: at(now - D + 60e3) },
    { seq: 5, sender: 'customer', body: b[4], masked: false, createdAt: at(now - 20 * 60e3) },
  ].map((m) => ({ id: `msg-${m.seq}`, ...m }));
  state = { send: 'ok', chats: true, polls: 0, reads: [] };
};
const row = () => ({ id: CID, trip: { id: TRIP.id, title: TRIP.title, titleEn: TRIP.titleEn, coverUrl: TRIP.coverUrl, startsAt: TRIP.startsAt }, agency: { id: 'e2e-agency', name: 'Nile Steps Tours' },
  bookingId: null, booked: false, lastSeq: msgs.length, readSeq: 3, otherReadSeq: 5, unread: 2, lastMessage: { ...msgs.at(-1) }, lastMessageAt: msgs.at(-1).createdAt, createdAt: msgs[0].createdAt });

const writes = [];
const ok = (data) => ({ status: 200, body: JSON.stringify({ success: true, data, timestamp: new Date().toISOString() }) });
const fail = (status, code) => ({ status, body: JSON.stringify({ success: false, error: { code, message: code }, timestamp: new Date().toISOString() }) });

async function api(route) {
  const req = route.request(), url = new URL(req.url()), p = url.pathname, m = req.method(), q = url.searchParams;
  const cors = { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS', 'content-type': 'application/json' };
  const send = (r) => route.fulfill({ status: r.status, headers: cors, body: r.body });
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (p === `/v1/tourism/trips/${TRIP.id}/cover`) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/jpeg' }, body: cover });
  const chat = `/v1/tourism/customer/chats/${CID}`;
  if (m === 'GET') {
    if (p === `/v1/tourism/trips/${TRIP.id}`) return send(ok(TRIP));
    if (p === '/v1/tourism/trips') return send(ok([TRIP]));
    if (p === '/v1/tourism/trips/facets') return send(ok({ categories: [], cities: [], price: null, total: 1 }));
    if (p === `/v1/tourism/trips/${TRIP.id}/ratings`) return send(ok([]));
    if (p === '/v1/tourism/listers/e2e-agency') return send(ok(LISTER));
    if (p === '/v1/tourism/customer/me') return send(ok(ME));
    if (p === '/v1/me') return send(ok({ id: 'e2e-user', name: 'E2E Tester', email: 'e2e@example.com', kind: 'customer', phone: '+201000000000', phoneVerified: true }));
    if (p === '/v1/tourism/me/options') return send(ok({ canListTrips: false, canListPlace: false, monetize: null }));
    if (p === '/v1/me/khargny-id') return send(ok({ id: 'e2e-user', code: '5A-E2E-0001', signedIn: true }));
    if (p === '/v1/tourism/customer/chats') return send(ok(state.chats ? [row()] : []));
    if (p === `${chat}/messages`) {
      const limit = Number(q.get('limit') || 50);
      let items;
      if (q.has('afterSeq')) { state.polls++; items = msgs.filter((x) => x.seq > Number(q.get('afterSeq'))).slice(0, limit); }
      else if (q.has('beforeSeq')) items = msgs.filter((x) => x.seq < Number(q.get('beforeSeq'))).slice(-limit);
      else items = msgs.slice(-limit);
      return send(ok({ items, lastSeq: msgs.length, readSeq: 3, otherReadSeq: 5 }));
    }
    try { const r = await route.fetch(); return route.fulfill({ status: r.status(), headers: { ...r.headers(), ...cors, 'content-type': r.headers()['content-type'] || 'application/json' }, body: await r.body() }); } catch { return route.abort(); }
  }
  writes.push(`${m} ${p}${req.postData() ? ' ' + req.postData() : ''}`);
  if (m === 'POST' && p === `/v1/tourism/customer/trips/${TRIP.id}/chat`) return send(ok(row()));
  if (m === 'POST' && p === `${chat}/read`) { state.reads.push(JSON.parse(req.postData()).seq); return send(ok({ readSeq: msgs.length, unread: 0 })); }
  if (m === 'POST' && p === `${chat}/messages`) {
    if (state.send === 'fail') return send(fail(500, 'INTERNAL_ERROR'));
    if (state.send === 'tooFast') return send(fail(429, 'TOO_FAST'));
    const text = JSON.parse(req.postData()).body.trim(), masked = /\d{8,}/.test(text);
    const msg = { id: `msg-${msgs.length + 1}`, seq: msgs.length + 1, sender: 'customer', body: masked ? text.replace(/\d{8,}/g, (d) => '*'.repeat(d.length)) : text, masked, createdAt: new Date().toISOString() };
    msgs.push(msg);
    return send({ status: 201, body: JSON.stringify({ success: true, data: msg, timestamp: '' }) });
  }
  return route.abort(); // every other write is blocked
}

async function site(route) {
  const req = route.request();
  if (req.resourceType() !== 'document') return route.continue();
  const r = await route.fetch({ maxRedirects: 0 });
  const h = { ...r.headers() }; delete h['content-security-policy']; delete h['strict-transport-security'];
  return route.fulfill({ status: r.status(), headers: h, body: await r.body() });
}

const shots = [], checks = [], cur = {};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (name, okay, got) => { checks.push(`${okay ? 'PASS' : 'FAIL'} ${name}${okay ? '' : ` (got: ${JSON.stringify(got)})`}`); };
async function shot(page, name) { await wait(700); await page.screenshot({ path: path.join(here, `${name}.png`) }); shots.push(`${name}.png`); console.log('shot', name); }
const texts = (page, sel) => page.locator(sel).allInnerTexts().then((a) => a.map((s) => s.trim()));

async function run(lang) {
  const pre = lang === 'ar' ? '/ar' : '';
  const W = lang === 'ar'
    ? { masked: 'أرقام التليفون مستخبية عشان أمانك.', failed: 'مبعتتش. دوس عشان تعيد.', tooFast: 'بتبعت بسرعة. استنى شوية.', today: 'النهارده', yesterday: 'امبارح', empty: 'مفيش شات لسه. كلّم أي منظّم من صفحة الرحلة.', tab: 'الشات' }
    : { masked: 'Phone numbers are hidden for your safety.', failed: "Couldn't send. Tap to retry.", tooFast: "You're sending too fast. Wait a moment.", today: 'Today', yesterday: 'Yesterday', empty: 'No chats yet. Message an organizer from any trip.', tab: 'Chat' };
  reset(lang);
  const browser = await webkit.launch(); cur.browser = browser;
  const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: lang === 'ar' ? 'ar-EG' : 'en-US', timezoneId: 'Africa/Cairo' });
  await ctx.addInitScript(() => { localStorage.setItem('kh.onboarded', '1'); localStorage.setItem('kh.getApp', String(Date.now())); localStorage.setItem('kh.loveHint', '1'); localStorage.setItem('khg.trips.token', 'e2e-fake-token'); });
  await ctx.route((u) => u.pathname.startsWith('/v1/'), api);
  await ctx.route(`${BASE}/**`, (r) => (new URL(r.request().url()).pathname.startsWith('/v1/') ? api(r) : site(r)));
  const page = await ctx.newPage();
  cur.page = page; page.setDefaultTimeout(20000); page.setDefaultNavigationTimeout(40000);
  page.on('pageerror', (e) => console.log(`[${lang}] pageerror`, e.message));

  // 1. the listing: Message the host -> the thread
  await page.goto(`${BASE}${pre}/marketplace/${TRIP.id}/`);
  const msgBtn = page.locator('[data-act="message-host"]');
  await msgBtn.waitFor({ timeout: 30000 });
  await msgBtn.scrollIntoViewIfNeeded();
  await shot(page, `${lang}-01-listing-message`);
  await msgBtn.click();
  const thread = page.locator(`[data-thread="${CID}"]`);
  await thread.locator('.chat-msg').first().waitFor({ timeout: 15000 });
  await shot(page, `${lang}-02-thread-bottom`);
  check(`[${lang}] thread: 5 bubbles, 2 mine`, (await thread.locator('.chat-msg').count()) === 5 && (await thread.locator('.chat-msg[data-mine]').count()) === 2, await thread.locator('.chat-msg').count());
  const days = await texts(thread, '.chat-day');
  check(`[${lang}] day separators end with ${W.yesterday}, ${W.today}`, days.length === 3 && days[1] === W.yesterday && days[2] === W.today && !/[٠-٩]/.test(days.join('')), days);
  const maskedNote = await texts(thread, '[data-masked]');
  check(`[${lang}] masked note under the masked message`, maskedNote.length === 1 && maskedNote[0] === W.masked, maskedNote);
  const times = await texts(thread, '.chat-meta[dir="ltr"]');
  check(`[${lang}] time labels are 12-hour western digits`, times.length > 0 && times.every((t) => /^\d{1,2}:\d{2} (AM|PM)$/.test(t)), times);
  if (lang === 'ar') check('[ar] page is RTL', (await page.evaluate(() => document.documentElement.dir)) === 'rtl', await page.evaluate(() => document.documentElement.dir));
  await page.waitForTimeout(800);
  check(`[${lang}] read mark sent with the last seq`, state.reads.includes(5), state.reads);
  // scroll to the top: the first day separator and the start of the thread
  await page.evaluate(() => { const b = document.querySelector('.sheet:last-of-type .sheet-body') || [...document.querySelectorAll('.sheet-body')].at(-1); b.scrollTop = 0; });
  await shot(page, `${lang}-03-thread-top-days`);

  // 2. send: ok (a phone number comes back masked), then a failure with retry, then TOO_FAST
  const input = thread.locator('[data-act="chat-input"]');
  await input.fill(lang === 'ar' ? 'رقمي 01012345678' : 'My number is 01012345678');
  await thread.locator('[data-act="chat-send"]').click();
  await thread.locator('.chat-msg[data-mine] [data-masked]').waitFor({ timeout: 10000 });
  check(`[${lang}] sent message replaced by the server copy (no duplicate)`, (await thread.locator('.chat-msg').count()) === 6, await thread.locator('.chat-msg').count());
  await shot(page, `${lang}-04-sent-masked`);
  state.send = 'fail';
  await input.fill(lang === 'ar' ? 'هتعدّوا على المعادي؟' : 'Do you pick up in Maadi?');
  await thread.locator('[data-act="chat-send"]').click();
  await thread.locator('.chat-msg[data-state="failed"]').waitFor({ timeout: 10000 });
  const err1 = await texts(thread, '.chat-err');
  check(`[${lang}] failed send says "${W.failed}"`, err1[0] === W.failed, err1);
  await shot(page, `${lang}-05-failed-retry`);
  state.send = 'ok';
  await thread.locator('[data-act="chat-resend"]').click();
  await page.waitForFunction(() => !document.querySelector('.chat-msg[data-state="failed"]'), null, { timeout: 10000 });
  check(`[${lang}] retry sends it once`, (await thread.locator('.chat-msg').count()) === 7 && msgs.length === 7, [await thread.locator('.chat-msg').count(), msgs.length]);
  state.send = 'tooFast';
  await input.fill(lang === 'ar' ? 'وكمان سؤال' : 'One more thing');
  await thread.locator('[data-act="chat-send"]').click();
  await thread.locator('.chat-err').waitFor({ timeout: 10000 });
  const err2 = await texts(thread, '.chat-err');
  check(`[${lang}] 429 TOO_FAST says "${W.tooFast}"`, err2[0] === W.tooFast, err2);
  await shot(page, `${lang}-06-too-fast`);
  state.send = 'ok';

  // 3. polling: a message from the organizer arrives within 5 s; a hidden tab stops the poll
  msgs.push({ id: 'msg-x', seq: msgs.length + 1, sender: 'agency', body: lang === 'ar' ? 'أيوه، بنعدي على المعادي.' : 'Yes, we pick up in Maadi.', masked: false, createdAt: new Date().toISOString() });
  await thread.locator('.chat-msg:not([data-mine])').filter({ hasText: lang === 'ar' ? 'المعادي' : 'Maadi' }).waitFor({ timeout: 8000 });
  check(`[${lang}] poll brings the other side's message`, true);
  await shot(page, `${lang}-07-poll-arrived`);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const before = state.polls; await wait(11000);
  check(`[${lang}] no poll while the tab is hidden`, state.polls === before, [before, state.polls]);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await wait(1000);
  check(`[${lang}] the poll resumes at once when visible`, state.polls > before, [before, state.polls]);

  console.log('step 4 start');
  // 4. the Marketplace Chat sub-tab: the list, then empty
  await page.goto(`${BASE}${pre}/marketplace/?tab=chat`);
  await page.locator('[data-chat-list] .chat-row').first().waitFor({ timeout: 30000 });
  const seg = await page.locator('.seg button[aria-pressed="true"]').first().innerText();
  check(`[${lang}] the "${W.tab}" sub-tab is selected`, seg.trim() === W.tab, seg);
  await shot(page, `${lang}-08-chat-list`);
  await page.locator('[data-chat-list] .chat-row').first().click();
  await thread.locator('.chat-msg').first().waitFor({ timeout: 15000 });
  check(`[${lang}] a list row opens its thread`, true);
  state.chats = false;
  await page.goto(`${BASE}${pre}/marketplace/?tab=chat`);
  await page.getByText(W.empty).waitFor({ timeout: 30000 });
  check(`[${lang}] empty list says "${W.empty}"`, true);
  await shot(page, `${lang}-09-chat-empty`);
  state.chats = true;

  // 5. the old booking Messages (/trips/me) opens the same thread
  if (lang === 'en') {
    await page.goto(`${BASE}/trips/me/`);
    const old = page.locator('[data-act="booking-messages"]');
    await old.waitFor({ timeout: 30000 });
    await old.click();
    await page.locator(`[data-thread="${CID}"] .chat-msg`).first().waitFor({ timeout: 30000 });
    check('[en] old booking Messages opens the same thread', true);
    await shot(page, 'en-10-booking-messages-thread');
  }
  await browser.close();
}

for (const lang of (process.env.LANGS || 'en,ar').split(',')) {
  try { await run(lang); } catch (e) {
    checks.push(`FAIL [${lang}] run stopped: ${e.message.split('\n')[0]}`);
    await cur.page?.screenshot({ path: path.join(here, `fail-${lang}.png`) }).catch(() => {});
    console.log('url at failure', cur.page?.url(), await cur.page?.evaluate(() => document.body.innerText.slice(0, 600)).catch(() => ''));
  } finally { await cur.browser?.close().catch(() => {}); }
}
console.log('writes seen (all mocked or aborted):', writes.length, writes.filter((w) => !w.includes('/chat')).slice(0, 10));
console.log(checks.join('\n'));
console.log('shots:', shots.join(', '));
