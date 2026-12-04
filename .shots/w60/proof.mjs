// W60 proof (not committed): WebKit iPhone 15 against local `next start -p 3154`, started with API_INTERNAL_URL=http://localhost:3155.
// This file runs a mock API on 3155 (server renders) and the same mock in Playwright routes (browser): GETs go to production
// and get `focus` injected (mode corner = {0,0,2}); production has no trips, so one trip is mocked. Every write is blocked.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit, devices } from 'file:///E:/ebneely/ebneely_khargny/worktrees/perf-probe/node_modules/playwright/index.mjs';

const UP = 'https://backend.5argny.com';
const SITE = process.env.BASE || 'http://localhost:3154';
const OUT = path.dirname(fileURLToPath(import.meta.url));
const CORNER = { x: 0, y: 0, zoom: 2 };
const PLACE = '/explorer/cairo/bicafe-city-square/';
const TRIP = 'w60-trip';
let mode = 'null';
const writes = [];

async function get(u, tries = 4) { for (let i = 1; ; i++) { try { return await fetch(u); } catch (e) { if (i >= tries) throw e; await new Promise((r) => setTimeout(r, 400 * i)); } } }
const focus = () => (mode === 'corner' ? CORNER : null);
function inject(v) {
  if (Array.isArray(v)) { v.forEach(inject); return; }
  if (!v || typeof v !== 'object') return;
  const framed = 'coverImage' in v || (typeof v.url === 'string' && ('width' in v || 'urls' in v)) || ('small' in v && 'thumb' in v) || ('imageUrl' in v && 'slug' in v && 'nameEn' in v);
  if (framed) v.focus = focus();
  Object.values(v).forEach(inject);
}
const trip = () => ({
  id: TRIP, kind: 'trip', title: 'رحلة سيوة', titleEn: 'Siwa trip', destination: 'Siwa', departureCity: 'Cairo',
  startsAt: '2027-01-15T06:00:00.000Z', endsAt: '2027-01-17T20:00:00.000Z', priceEgp: 1500, seatsTotal: 20, seatsBooked: 5, seatsLeft: 15,
  monitored: false, level: 'free', status: 'published', likeCount: 3, viewCount: 40, ratingCount: 0, rating: null, liked: false,
  coverUrl: `/v1/tourism/trips/${TRIP}/cover?v=1`, focus: focus(), video: null,
  agency: { id: 'w60-agency', name: 'W60 Test Agency', kind: 'agency', verified: false, rating: null, ratingCount: 0 },
  disclaimer: null, earlyBird: null, description: 'Mock trip for the frame proof.', includes: 'Bus, Lunch', category: 'day_trip',
  departureCitySlug: 'cairo', departureCityName: { ar: 'القاهرة', en: 'Cairo' },
});
let coverBytes = null;
const ok = (data) => ({ status: 200, type: 'application/json', body: Buffer.from(JSON.stringify({ success: true, data })) });

/** One answer for both the server's and the browser's API reads. */
async function answer(pathname, search) {
  if (pathname === `/v1/tourism/trips/${TRIP}/cover`) return { status: 200, type: 'image/webp', body: coverBytes };
  if (pathname === '/v1/tourism/trips') return ok([trip()]);
  if (pathname === `/v1/tourism/trips/${TRIP}`) return ok(trip());
  if (pathname === `/v1/tourism/trips/${TRIP}/ratings`) return ok([]);
  if (pathname === '/v1/tourism/listers/w60-agency') return ok({ id: 'w60-agency', name: 'W60 Test Agency', kind: 'agency', city: null, verified: false, metrics: { trips: 1, likeCount: 0, viewCount: 0, ratingCount: 0, rating: null, seatsBooked: 0 }, trips: [trip()] });
  if (pathname.startsWith('/v1/tourism/trips/facets')) return { status: 404, type: 'application/json', body: Buffer.from('{"success":false}') };
  const r = await get(UP + pathname + search);
  const type = r.headers.get('content-type') || 'application/octet-stream';
  let body = Buffer.from(await r.arrayBuffer());
  if (type.includes('json')) { try { const j = JSON.parse(body.toString()); inject(j); body = Buffer.from(JSON.stringify(j)); } catch { /* not JSON after all */ } }
  return { status: r.status, type, body };
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { writes.push(`server ${req.method} ${req.url}`); res.writeHead(403, { 'content-type': 'application/json' }); res.end('{"success":false,"error":{"code":"BLOCKED"}}'); return; }
  try { const u = new URL(req.url, UP); const a = await answer(u.pathname, u.search); res.writeHead(a.status, { 'content-type': a.type }); res.end(a.body); }
  catch (e) { res.writeHead(502); res.end(String(e)); }
});

const manifest = JSON.parse(fs.readFileSync(path.join(OUT, '../../.next/prerender-manifest.json'), 'utf8'));
/** ISR pages keep their first render: ask Next to render them again for the new mode (what res.revalidate sends). */
async function rerender(p) { await fetch(SITE + p, { headers: { 'x-prerender-revalidate': manifest.preview.previewModeId } }).catch(() => {}); }

async function main() {
  await new Promise((r) => server.listen(3155, r));
  if (process.env.SERVE_ONLY) { mode = process.env.SERVE_ONLY; console.log('serving', mode); return; }
  const detail = await (await get(UP + '/v1/places/bicafe-city-square')).json();
  const img = (detail.data?.images ?? detail.data?.place?.images ?? [])[0];
  coverBytes = Buffer.from(await (await get(img?.urls?.medium || img?.url)).arrayBuffer());

  const browser = await webkit.launch();
  // the trending rows sit in the right rail, drawn on desktop only
  const context = await browser.newContext(process.env.ONLY === 'thumbs' ? { viewport: { width: 1440, height: 900 } } : { ...devices['iPhone 15'] });
  const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS' };
  await context.route('**/*', async (route) => { try { await handle(route); } catch { await route.abort().catch(() => {}); } });
  async function handle(route) {
    const req = route.request(), u = new URL(req.url());
    if (u.origin === SITE) {
      if (req.resourceType() !== 'document') return route.continue();
      const r = await route.fetch({ maxRedirects: 0 });
      const h = { ...r.headers() }; delete h['content-security-policy']; delete h['strict-transport-security'];
      return route.fulfill({ response: r, headers: h });
    }
    if (u.origin === UP) {
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (req.method() !== 'GET') { writes.push(`browser ${req.method()} ${u.pathname}`); return route.fulfill({ status: 403, headers: { ...cors, 'content-type': 'application/json' }, body: '{"success":false,"error":{"code":"BLOCKED"}}' }); }
      const a = await answer(u.pathname, u.search).catch(() => null);
      if (!a) return route.fulfill({ status: 502, headers: cors });
      return route.fulfill({ status: a.status, headers: { ...cors, 'content-type': a.type }, body: a.body });
    }
    if (req.method() !== 'GET') { writes.push(`other ${req.method()} ${u.host}`); return route.abort(); }
    return route.continue();
  }
  if (process.env.ONLY === 'thumbs') await context.addInitScript(() => { try { localStorage.setItem('kh.getApp', String(Date.now())); localStorage.setItem('kh.loveHint', '1'); } catch {} });
  const page = await context.newPage();
  const report = [];
  const styleOf = (sel) => page.locator(sel).first().evaluate((el) => { const s = getComputedStyle(el); return `${s.objectPosition} | ${s.transform}`; }).catch((e) => `missing (${e.message.split('\n')[0]})`);
  const shot = async (name, url, sel, opts = {}) => {
    await page.goto(SITE + url, { waitUntil: 'load' });
    const el = page.locator(sel).first();
    await el.waitFor({ state: 'attached', timeout: 20000 }).catch(() => {});
    await el.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(opts.wait ?? 1500);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    report.push(`${name}: ${url} ${sel} -> ${await styleOf(sel)}`);
  };
  if (process.env.DEBUG_URL) {
    mode = process.env.MODES || 'corner';
    await page.goto(SITE + process.env.DEBUG_URL, { waitUntil: 'load' }); await page.waitForTimeout(3000);
    console.log(await page.locator('[data-carousel] img').evaluateAll((els) => els.map((el) => { const s = getComputedStyle(el); const sheet = el.closest('.sheet,[role=dialog]'); return `${el.parentElement.className}|in-sheet=${!!sheet}|${s.objectPosition}|${s.transform}|${el.getBoundingClientRect().width.toFixed(0)}`; }).join('\n')));
    await browser.close(); server.close(); return;
  }
  for (const m of (process.env.MODES || 'null,corner').split(',')) {
    mode = m;
    for (const lang of ['en', 'ar']) {
      const pre = lang === 'ar' ? '/ar' : '';
      if (process.env.ONLY === 'thumbs') {
        await shot(`trend-row-${lang}-${m}`, `${pre}/`, '.trend-row .trend-main img >> visible=true', { wait: 3000 });
        report.push(`  clip box: ${await page.locator('.trend-row .trend-main img >> visible=true').first().evaluate((el) => { const b = el.parentElement; const s = getComputedStyle(b); return `${b.className || b.tagName} overflow=${s.overflow} ${b.getBoundingClientRect().width}x${b.getBoundingClientRect().height} r=${s.borderRadius}`; }).catch(() => 'n/a')}`);
        await shot(`trip-row-${lang}-${m}`, `${pre}/marketplace/`, '.trend-main img >> visible=true', { wait: 2500 });
        continue;
      }
      // the SEO landing list (LandingView): server-rendered, so its frame comes from the mock API on 3155
      await shot(`landing-card-${lang}-${m}`, `${pre}/category/cafes/`, 'li a.group span.relative img', { wait: 2500 });
      const card = page.locator('li a.group').first();
      const h = await card.hover().then(() => page.waitForTimeout(500)).then(() => card.evaluate((a) => getComputedStyle(a.querySelector('img')).transform)).catch((e) => `n/a (${e.message.split('\n')[0]})`);
      report.push(`landing-card-${lang}-${m} img transform on hover: ${h}`);
      if (process.env.ONLY === 'landing') continue;
      await shot(`place-card-${lang}-${m}`, `${pre}/explorer/`, '.tile-hit img');
      await shot(`place-hero-${lang}-${m}`, `${pre}${PLACE}`, '[data-carousel] img', { wait: 3500 });
      await shot(`menu-item-${lang}-${m}`, `${pre}${PLACE}`, '.menu-row img', { wait: 2500 });
      await shot(`trip-card-${lang}-${m}`, `${pre}/marketplace/`, '.media img');
      await shot(`trip-cover-${lang}-${m}`, `${pre}/marketplace/${TRIP}/`, '.place-media img');
    }
  }
  report.push('', `writes blocked: ${writes.length}`, ...writes.slice(0, 40));
  fs.writeFileSync(path.join(OUT, `report-${process.env.MODES || 'all'}.txt`), report.join('\n'));
  console.log(report.join('\n'));
  await browser.close(); server.close();
}
main().catch((e) => { console.error(e); server.close(); process.exit(1); });
