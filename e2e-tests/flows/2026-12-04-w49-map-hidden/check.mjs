// W49 check: map hidden on the web. Usage: node check.mjs <baseUrl> <shotDir>
import { webkit, devices } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:3149';
const SHOTS = process.argv[3];
fs.mkdirSync(SHOTS, { recursive: true });
const PLACE = '/explorer/matrouh/almarboa-inshal-restaurant/';
const MAP_CHUNKS = ['4555.', '4282.', '4440.']; // gl-map, map-view, map-page (by content, this build)
const MAP_URL = /apple-mapkit|mapkit-token|cdn\.apple-mapkit/;
const COPY = {
  en: { near: 'Near you', app: 'For the full map experience, get the 5argny app.', getApp: 'Get the app', open: 'Open in Maps' },
  ar: { near: null, app: 'للتجربة الكاملة للخريطة، نزّل تطبيق خرجني.', getApp: 'نزّل التطبيق', open: 'افتح في الخرايط' },
};
const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); if (!cond) fails.push(msg); };

const browser = await webkit.launch();
for (const lang of ['en', 'ar']) {
  const pre = lang === 'ar' ? '/ar' : ''; // not /en/: its 308 is followed inside the browser, past the header filter
  const home = lang === 'ar' ? '/ar/' : '/';
  // EN: a shared position (Cairo) so the strip shows; AR: no position, so the invite shows
  // bypassCSP: the production CSP's upgrade-insecure-requests sends WebKit's http://localhost CSS to https (local only)
  const ctx = await browser.newContext({ ...devices['iPhone 15'], bypassCSP: true, locale: lang === 'ar' ? 'ar-EG' : 'en-US',
    ...(lang === 'en' ? { geolocation: { latitude: 30.0444, longitude: 31.2357 }, permissions: ['geolocation'] } : {}) });
  // first visit's get-app prompt and intro would cover the page: mark them seen (the button path is tested below)
  await ctx.addInitScript(() => { try { localStorage.setItem('kh.getApp', String(Date.now())); localStorage.setItem('kh.onboarded', '1'); localStorage.setItem('kh.loveHint', '1'); } catch {} });
  const reqs = [];
  // nothing is written to production: every non-GET to the backend and every analytics call is aborted
  await ctx.route('**/*', (r) => {
    const u = r.request().url(); reqs.push(u);
    // local only: the production API does not allow http://localhost (CORS), so its GETs are fetched here and handed back
    // with CORS headers; preflights are answered; anything else (a write) is aborted
    if (/backend\.5argny\.com/.test(u)) {
      const m = r.request().method(), cors = { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET' };
      if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      if (m !== 'GET') return r.abort();
      return (async () => { const res = await r.fetch(); return r.fulfill({ response: res, headers: { ...res.headers(), ...cors } }); })().catch(() => r.abort());
    }
    if (/google-analytics|googletagmanager|posthog|sentry|clarity|facebook|tiktok|\/api\/(track|analytics|ingest)/.test(u)) return r.abort();
    if (/\/v1\/(analytics|events|track|views)/.test(u)) return r.abort();
    // local http only: drop the CSP (upgrade-insecure-requests) and HSTS so WebKit keeps http://localhost
    if (u.startsWith(BASE) && r.request().resourceType() === 'document') return (async () => {
      const res = await r.fetch({ maxRedirects: 0 });
      if (res.status() >= 300 && res.status() < 400) { reqs.push(`REDIRECT ${res.status()} ${u} -> ${res.headers().location}`); return r.continue(); }
      const headers = { ...res.headers() }; delete headers['content-security-policy']; delete headers['strict-transport-security'];
      return r.fulfill({ response: res, headers });
    })();
    return r.continue();
  });
  const page = await ctx.newPage();
  const mapHits = () => reqs.filter((u) => MAP_URL.test(u) || MAP_CHUNKS.some((c) => u.includes(`/_next/static/chunks/${c}`)));

  // Home
  await page.goto(`${BASE}${pre}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const tabs = page.locator('.bnav-item');
  ok(await tabs.count() === 4, `${lang} tab bar has 4 tabs (got ${await tabs.count()})`);
  ok(await page.locator('.gl-map-canvas').count() === 0, `${lang} Home has no .gl-map-canvas`);
  const nl = page.locator('section.nl');
  ok(await nl.count() === 1, `${lang} Home has the Near you widget`);
  if (COPY[lang].near) ok((await page.locator('.nl-q').innerText()).trim() === COPY[lang].near, `${lang} widget heading reads "${COPY[lang].near}"`);
  ok(await page.locator('[data-act="near-see-map"],[data-act="near-map"],a[href$="/map/"]').count() === 0, `${lang} Home has no link to /map/`);
  await nl.scrollIntoViewIfNeeded(); await page.waitForTimeout(800);
  const nlH0 = (await nl.boundingBox())?.height;
  if (lang === 'en') { if (await page.locator('[data-act="near-ask"]').isVisible()) await page.locator('[data-act="near-ask"]').click(); await page.locator('.nl-strip:not(.skel), .nl .empty').first().waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(800); }
  console.log(`  near-you height before ${nlH0} after ${(await nl.boundingBox())?.height}`);
  if (lang === 'en') {
    const strip = page.locator('.nl-strip:not(.skel)');
    ok(await strip.count() === 1, 'en widget shows the nearest-place strip');
    ok(/km away/.test(await strip.innerText().catch(() => '')), 'en strip shows "x km away"');
    ok(await page.locator('.nl-dots').count() === 0, 'en no tour dots (no map, no cycle)');
    ok(await page.locator('.nl [role=alert], .nl .empty').count() === 0, 'en widget shows no error or empty state');
  }
  else ok(await page.locator('[data-act="near-ask"]').isVisible(), `ar widget shows the invite button (no position)`);
  const stripText = lang === 'en' ? await page.locator('.nl-strip:not(.skel)').first().innerText().catch(() => '(none)') : '';
  if (stripText) console.log(`  strip: ${stripText.replace(/\s+/g, ' ')}`);
  await page.screenshot({ path: path.join(SHOTS, `${lang}-home-near-you.png`) });
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${lang}-home-top-tabbar.png`) });
  const box = await page.locator('.bnav, nav:has(.bnav-item)').first().boundingBox();
  const widths = []; for (let i = 0; i < 4; i++) widths.push(Math.round((await tabs.nth(i).boundingBox()).width));
  console.log(`  tab widths ${widths.join(',')} bar ${Math.round(box?.width ?? 0)}`);
  ok(Math.max(...widths) - Math.min(...widths) <= 2, `${lang} 4 tabs lay out evenly`);
  const xs = []; for (let i = 0; i < 4; i++) xs.push((await tabs.nth(i).boundingBox()).x);
  ok(lang === 'ar' ? xs[0] > xs[3] : xs[0] < xs[3], `${lang} tab order follows ${lang === 'ar' ? 'RTL' : 'LTR'}`);

  // each tab tap navigates, and the pill follows
  const want = [`${home === '/' ? '' : '/ar'}/explorer/`, `${home === '/' ? '' : '/ar'}/marketplace/`, `${home === '/' ? '' : '/ar'}/account/`, home];
  for (const [i, idx] of [[0, 1], [1, 2], [2, 3], [3, 0]]) {
    await tabs.nth(idx).click();
    await page.waitForURL((u) => new URL(u).pathname === want[i], { timeout: 15000 }).catch(() => {});
    const at = new URL(page.url()).pathname;
    await page.waitForTimeout(700);
    const cur = await tabs.nth(idx).getAttribute('aria-current');
    ok(at === want[i], `${lang} tap tab ${idx} -> ${at} (want ${want[i]})`);
    ok(cur === 'page' || (await tabs.nth(idx).getAttribute('data-active')) != null || (await tabs.nth(idx).evaluate((el) => el.className)).includes('active'), `${lang} tab ${idx} is marked current after the tap`);
  }
  await page.screenshot({ path: path.join(SHOTS, `${lang}-tabbar-after-taps.png`) });


  // a place page
  await page.goto(`${BASE}${lang === 'ar' ? '/ar' : ''}${PLACE}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  const where = page.locator('.place-where:visible'); // a phone opens the place in its sheet
  const seen = await where.first().waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false);
  if (!seen) {
    await page.screenshot({ path: path.join(SHOTS, `${lang}-DEBUG-place-hidden.png`) });
    console.log('  url:', page.url(), 'sheets:', await page.locator('.sheet').count(), (await page.locator('.sheet').first().innerText().catch(() => '')).slice(0, 200).replace(/\s+/g, ' '));
  }
  await where.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(1200);
  ok(await page.locator('.gl-map-canvas').count() === 0, `${lang} place page has no .gl-map-canvas`);
  ok(await where.count() === 1, `${lang} place page shows the where card`);
  ok((await where.innerText()).includes(COPY[lang].app), `${lang} place card shows the app line`);
  const open = where.locator('a[data-act="open-maps"]');
  ok((await open.innerText()).trim() === COPY[lang].open, `${lang} Open in Maps link reads "${COPY[lang].open}"`);
  const href = await open.getAttribute('href');
  ok(/maps\.apple\.com\/\?ll=29\.201942,25\.520589/.test(href ?? ''), `${lang} Open in Maps is Apple Maps on iPhone: ${href}`);
  console.log(`  card: ${(await where.innerText()).replace(/\s+/g, ' ')}`);
  await where.screenshot({ path: path.join(SHOTS, `${lang}-place-card.png`) });
  await page.screenshot({ path: path.join(SHOTS, `${lang}-place.png`) });
  // the Get the app button opens the sheet every time (the once-per-visit rule is only the prompt's)
  for (const n of [1, 2]) {
    await where.locator('[data-act="place-get-app"]').click();
    const sheet = page.locator('.get-app');
    const shown = await sheet.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
    ok(shown, `${lang} Get the app opens the sheet (tap ${n})`);
    if (n === 1) await page.screenshot({ path: path.join(SHOTS, `${lang}-place-get-app-sheet.png`) });
    await page.locator('[data-act="get-app-close"]').click().catch(() => {});
    await sheet.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(600);
  }

  const hits = mapHits();
  // last: the redirect's response carries HSTS, which pins http://localhost to https for the rest of this context (local only)
  await page.goto(`${BASE}${lang === 'ar' ? '/ar' : ''}/map/`, { waitUntil: 'domcontentloaded' });
  ok(new URL(page.url()).pathname === home, `${lang} /map/ lands on ${new URL(page.url()).pathname} (want ${home})`);
  console.log('  ' + reqs.filter((u) => u.startsWith('REDIRECT')).join(' | '));
  ok(hits.length === 0, `${lang} no map library / map chunk / MapKit token request on Home, tabs or the place page${hits.length ? ': ' + hits.join(' ') : ''}`);
  await ctx.close();
}
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
