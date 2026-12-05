// b45 proof (website): bugs 1, 3, 9, 11, 12 on a local production build (next start -p 3183), WebKit iPhone 15, EN + AR.
// Public reads go to the real API (CORS opened for localhost); the signed-in reads, the tickets list and the phone-code
// request are mocked with the live shapes; every other write is blocked. Run: node .shots/b45/proof.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('E:/ebneely/ebneely_khargny/worktrees/perf-probe/package.json');
const { webkit, chromium, devices } = require('playwright');

const ONLY = process.env.ONLY;
const BASE = process.env.BASE || 'http://localhost:3183', OUT = new URL('.', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const ok = (data) => JSON.stringify({ success: true, data, timestamp: new Date().toISOString() });
const log = [], shots = [], errors = [];
const fail = (m) => { log.push(`FAIL ${m}`); console.log(`FAIL ${m}`); };
const pass = (m) => { log.push(`ok   ${m}`); console.log(`ok   ${m}`); };
const check = (cond, m) => (cond ? pass : fail)(m);
const WORDS = {
  en: { queued: 'Code is on its way. It can take a few minutes.', sentTo: 'We sent a 6-digit code to', resend: 'Send a new code', resendIn: /^New code in (\d+) s$/, empty: 'No tickets yet.', loadFailed: null, nearYou: 'Near you', slide: (n, t) => `${n} of ${t}`, place: (n, t) => `Place ${n} of ${t}` },
  ar: { queued: 'الكود في السكة. ممكن ياخد كام دقيقة.', sentTo: 'بعتنا كود من 6 أرقام على', resend: 'ابعت كود جديد', resendIn: /^كود جديد بعد (\d+) ث$/, empty: 'مفيش تذاكر لسه.', nearYou: 'قريب منك', slide: (n, t) => `${n} من ${t}`, place: (n, t) => `مكان ${n} من ${t}` },
};

async function route(r, state) {
  const req = r.request(), url = new URL(req.url()), m = req.method(), p = url.pathname;
  const cors = { 'access-control-allow-origin': BASE, 'access-control-allow-headers': '*', 'access-control-allow-credentials': 'true', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
  const json = (data, status = 200) => r.fulfill({ status, headers: cors, body: status < 300 ? ok(data) : JSON.stringify(data) });
  if (m === 'POST' && p === '/v1/me/phone/code') { state.codeAsks.push(p); return json(state.codeAnswer); }
  if (m !== 'GET' && m !== 'HEAD') { state.blocked.push(`${m} ${p}`); return r.abort(); }
  if (state.signedIn) {
    if (p === '/v1/tourism/customer/me') return json({ user: { id: 'u-e2e', name: 'Mona Test', email: 'mona@example.com', kind: 'customer', phone: '+201000000000' }, profile: null, bookings: [], rewards: [] });
    if (p === '/v1/tourism/me/options') return json({ canListTrips: false, canListPlace: false, monetize: null });
    if (p === '/v1/me') return json({ id: 'u-e2e', name: 'Mona Test', email: 'mona@example.com', kind: 'customer', phone: '+201000000000', phoneVerified: state.verified });
    if (p === '/v1/me/coupons') return json([]);
    if (p === '/v1/me/khargny-id') return json({ id: '7d3c2b1a-0000-4000-8000-000000000001', code: '5A-TEST-E2E1', signedIn: true });
    if (p === '/v1/me/notifications') return json({ items: [], unread: 0, skip: 0, limit: Number(url.searchParams.get('limit') ?? 20) });
    if (p === '/v1/tourism/customer/rsvps') { state.rsvpReads++; return state.rsvps === 'old409' ? json({ success: false, error: { code: 'PROFILE_REQUIRED', message: 'Complete your profile' }, timestamp: '' }, 409) : json([]); }
  }
  if (url.origin !== BASE) {
    try { const h0 = { ...req.headers() }; delete h0.authorization; const res = await r.fetch({ headers: h0 }); return r.fulfill({ response: res, headers: { ...res.headers(), ...cors } }); } catch { return r.abort(); }
  }
  if (req.resourceType() === 'document') {
    const res = await r.fetch({ maxRedirects: 0 }); const h = { ...res.headers() };
    delete h['content-security-policy']; delete h['strict-transport-security'];
    return r.fulfill({ response: res, headers: h });
  }
  return r.continue();
}

const browser = await webkit.launch(), chrome = await chromium.launch();
async function open(lang, path, state, extra = {}, br = browser) {
  const ctx = await br.newContext({ ...devices['iPhone 15'], colorScheme: 'light', locale: lang === 'ar' ? 'ar-EG' : 'en-US', ...extra });
  await ctx.addCookies([{ name: 'khargny.locale', value: lang, url: BASE }]);
  await ctx.addInitScript(([signed]) => { try { if (signed) localStorage.setItem('khg.trips.token', 'e2e-mock-token'); localStorage.setItem('kh.theme', 'light'); localStorage.setItem('kh.onboarded', '1'); localStorage.setItem('kh.getApp', String(Date.now())); localStorage.setItem('kh.loveHint', '1'); } catch {} }, [state.signedIn]);
  await ctx.route('**/*', (r) => route(r, state));
  const page = await ctx.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') { errors.push(`${lang} ${path}: ${msg.text().slice(0, 200)} ${(msg.location()?.url ?? '').replace(/^https?:\/\/[^/]+/, '').slice(0, 80)}`); console.log('  console error:', msg.text().slice(0, 200)); } });
  page.on('requestfailed', (q) => console.log('  failed', q.method(), q.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 100), q.failure()?.errorText));
  page.on('response', (res) => { if (res.status() >= 400) console.log('  http', res.status(), res.url().replace(/^https?:\/\/[^/]+/, '')); });
  page.on('pageerror', (e) => { errors.push(`${lang} ${path}: pageerror ${String(e).slice(0, 200)}`); console.log('  pageerror:', String(e).slice(0, 200)); });
  await page.goto(`${BASE}${lang === 'ar' ? '/ar' : ''}${path}`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.querySelectorAll('.onb, [data-onboarding]').forEach((n) => n.remove())).catch(() => {});
  return { ctx, page, shot: async (name) => { const f = `${OUT}${lang}-${name}.png`; await page.screenshot({ path: f }); shots.push(f.split('/').pop()); } };
}

for (const lang of ['en', 'ar']) {
  /* ---------- Home: #1 Near you pager, #3 photos, map-free rule ---------- */
  if (!ONLY) {
    const state = { signedIn: false, blocked: [], codeAsks: [] };
    const { ctx, page, shot } = await open(lang, '/', state, { geolocation: { latitude: 30.0275, longitude: 31.4686 }, permissions: ['geolocation'] });
    check(await page.locator('.gl-map-canvas').count() === 0, `${lang} #map-free Home has no map canvas`);
    check(await page.locator('a[href$="/map/"]').count() === 0, `${lang} #map-free Home has no link to /map/`);
    check(await page.locator('nav .tab, .tabbar, .bnav').first().isVisible().catch(() => false), `${lang} tab bar visible`);

    // #3: the photos on the "5argny!... where?" card: banner, tiles and All share none
    const tm = page.locator('section.tm');
    await tm.scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
    const photoSets = async () => tm.evaluate((el) => {
      const srcs = (root) => [...root.querySelectorAll('img')].map((i) => i.getAttribute('src')).filter(Boolean);
      return [srcs(el.querySelector('.tm-photos')), ...[...el.querySelectorAll('.tm-picks .tm-pick')].map(srcs)];
    });
    for (const round of [0, 1, 2]) {
      const sets = await photoSets();
      const shared = [];
      for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) for (const u of sets[i]) if (sets[j].includes(u)) shared.push(`${i}/${j} ${u.split('/').pop()}`);
      check(sets.length >= 3 && sets.every((s) => s.length > 0) && shared.length === 0, `${lang} #3 round ${round}: banner + ${sets.length - 1} tiles, ${sets.flat().length} photos on screen, shared between lists: ${shared.length ? shared.join(', ') : 'none'}`);
      if (round === 0) { await shot('3-surprise-card'); const f = `${OUT}${lang}-3-surprise-card-el.png`; await tm.screenshot({ path: f }); shots.push(f.split('/').pop()); }
      await page.waitForTimeout(5000); // the tiles cycle one per 1.6 s; the banner cross-fades every 4.5 s
    }

    // #1: Near you with a position
    const nl = page.locator('section.nl');
    await nl.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
    if (await page.locator('[data-act="near-ask"]').isVisible().catch(() => false)) await page.locator('[data-act="near-ask"]').click();
    const pager = page.locator('[data-act="near-pager"]');
    const got = await pager.waitFor({ timeout: 25000 }).then(() => true, () => false);
    check(got, `${lang} #1 Near you shows the pager`);
    if (got) {
      await nl.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
      const look = await pager.evaluate((el) => { const cs = getComputedStyle(el); return { snap: cs.scrollSnapType, dir: cs.direction, pages: el.children.length, w: el.clientWidth, pageW: (el.children[1] ?? el.children[0])?.offsetWidth, align: getComputedStyle(el.children[0]).scrollSnapAlign }; });
      const dots = page.locator('.nl-dots i');
      check(look.snap.includes('x') && look.snap.includes('mandatory') && look.align.includes('start'), `${lang} #1 scroll-snap ${look.snap} / ${look.align}`);
      check(look.pages >= 2 && (await dots.count()) === look.pages, `${lang} #1 ${look.pages} pages, ${await dots.count()} dots`);
      check(Math.abs(look.pageW - look.w) < 1, `${lang} #1 one place per page (${look.pageW} of ${look.w} px)`);
      check(look.dir === (lang === 'ar' ? 'rtl' : 'ltr'), `${lang} #1 pager direction ${look.dir}`);
      const onDot = () => page.locator('.nl-dots i').evaluateAll((is) => is.findIndex((i) => i.classList.contains('on')));
      const restPage = () => pager.evaluate((el) => Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
      const name = () => pager.evaluate((el) => { const i = Math.round(Math.abs(el.scrollLeft) / el.clientWidth); return el.children[i]?.querySelector('.nl-name b')?.textContent ?? ''; });
      // the tour may already have moved on while the photo checks ran (Near you was in its 200 px margin): start from what shows
      // a page turn is a smooth scroll (~0.5 s): read once the pager has come to rest
      for (let t = 0; t < 8 && (await onDot()) !== (await restPage()); t++) await page.waitForTimeout(250);
      const n = look.pages, d0 = await onDot(), r0 = await restPage();
      check(d0 >= 0 && r0 === d0, `${lang} #1 the pager rests on the page the dots name (dot ${d0}, page ${r0})`);
      await shot('1-near-before');
      // auto-advance: the pager turns by itself to the next place after the 5 s hold
      const next = (d0 + 1) % n, t1 = Date.now();
      await page.waitForFunction((k) => document.querySelectorAll('.nl-dots i')[k]?.classList.contains('on'), next, { timeout: 9000 }).catch(() => {});
      const took = (Date.now() - t1) / 1000;
      await page.waitForTimeout(900);
      const a1 = await onDot(), p1 = await restPage(), sl1 = await pager.evaluate((el) => el.scrollLeft);
      check(a1 === next && p1 === next && took <= 5.6, `${lang} #1 auto-advance turned ${d0} -> ${next} within the hold (${took.toFixed(1)} s; dot ${a1}, page ${p1}, scrollLeft ${Math.round(sl1)})`);
      if (lang === 'ar') check(next === 0 || sl1 < 0, `ar #1 RTL pager scrolls toward negative offsets (${Math.round(sl1)})`);
      // a swipe: the finger goes down, the pager scrolls one place BACK (the timer only ever moves forward), the finger lifts.
      // One place per swipe: scroll-snap-stop: always makes a fling stop at the next page, like the app's paging list
      const target = a1 > 0 ? a1 - 1 : 1;
      const swipeAt = Date.now();
      await pager.evaluate((el, t) => {
        const r = el.getBoundingClientRect(), pt = [{ identifier: 1, target: el, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pageX: r.left + r.width / 2, pageY: r.top + r.height / 2, screenX: 0, screenY: 0 }];
        const touch = (type) => { const ev = new Event(type, { bubbles: true, cancelable: true }); const live = type === 'touchend' ? [] : pt; Object.defineProperty(ev, 'touches', { value: live }); Object.defineProperty(ev, 'targetTouches', { value: live }); Object.defineProperty(ev, 'changedTouches', { value: pt }); el.dispatchEvent(ev); };
        touch('touchstart');
        el.scrollTo({ left: (getComputedStyle(el).direction === 'rtl' ? -1 : 1) * t * el.clientWidth, behavior: 'smooth' });
        setTimeout(() => touch('touchend'), 250);
      }, target);
      await page.waitForTimeout(1200);
      const a2 = await onDot(), p2 = await restPage(), sl2 = await pager.evaluate((el) => el.scrollLeft);
      if (p2 > 0) check(lang === 'ar' ? sl2 < 0 : sl2 > 0,`${lang} #1 the swiped page sits at scrollLeft ${Math.round(sl2)} (${lang === 'ar' ? 'negative: RTL' : 'positive: LTR'})`);
      check(a2 === target && p2 === target, `${lang} #1 swipe ${a1} -> ${target}: the dots follow the resting page (dot ${a2}, page ${p2}, "${await name()}")`);
      await shot('1-near-swiped'); { const f = `${OUT}${lang}-1-near-swiped-el.png`; await nl.screenshot({ path: f }); shots.push(f.split('/').pop()); }
      // paused 10 s: still on the swiped page 8 s after the swipe (a plain hold is 5 s), then it moves on
      await page.waitForTimeout(Math.max(0, 8000 - (Date.now() - swipeAt)));
      const a3 = await onDot();
      check(a3 === target, `${lang} #1 auto-advance paused after the swipe (still dot ${a3} at ${Math.round((Date.now() - swipeAt) / 100) / 10} s)`);
      await page.waitForFunction((t) => !document.querySelectorAll('.nl-dots i')[t]?.classList.contains('on'), target, { timeout: 7000 }).catch(() => {});
      const resumed = (Date.now() - swipeAt) / 1000, a4 = await onDot();
      check(a4 === (target + 1) % n && resumed >= 9.5 && resumed <= 11.5, `${lang} #1 auto-advance resumed after the 10 s pause (dot ${a4} at ${resumed.toFixed(1)} s)`);
      await page.waitForTimeout(900);
      check((await restPage()) === a4, `${lang} #1 pager followed the auto-advance (page ${await restPage()})`);
      // a finger lands just before the 5 s hold ends (4.5 s after the advance) and stays until 6 s: the dot must not move under it
      const advAt = swipeAt + resumed * 1000;
      const hold = (type) => pager.evaluate((el, type) => {
        const r = el.getBoundingClientRect(), pt = [{ identifier: 2, target: el, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pageX: r.left + r.width / 2, pageY: r.top + r.height / 2, screenX: 0, screenY: 0 }];
        const ev = new Event(type, { bubbles: true, cancelable: true }), live = type === 'touchend' ? [] : pt;
        Object.defineProperty(ev, 'touches', { value: live }); Object.defineProperty(ev, 'targetTouches', { value: live }); Object.defineProperty(ev, 'changedTouches', { value: pt }); el.dispatchEvent(ev);
      }, type);
      await page.waitForTimeout(Math.max(0, advAt + 4500 - Date.now()));
      await hold('touchstart');
      const downAt = (Date.now() - advAt) / 1000;
      await page.waitForTimeout(Math.max(0, advAt + 6000 - Date.now()));
      const a5 = await onDot(), upAt = (Date.now() - advAt) / 1000;
      await hold('touchend');
      check(a5 === a4 && downAt < 5, `${lang} #1 a finger held ${downAt.toFixed(1)}-${upAt.toFixed(1)} s after the advance: the dot stayed (dot ${a5}, was ${a4})`);
      await page.waitForTimeout(500);
      check((await onDot()) === a4 && (await restPage()) === a4, `${lang} #1 after the finger lifts the pager stays on the held page (dot ${await onDot()}, page ${await restPage()})`);
      // correction: screen-reader carousel, dot buttons (iPhone: no arrows), a dot tap goes to its page
      const sr = await nl.evaluate((el) => { const reg = el.querySelector('[role="region"][aria-roledescription="carousel"]'); return { reg: reg?.getAttribute('aria-label') ?? null, slides: [...el.querySelectorAll('[role="group"][aria-roledescription="slide"]')].map((s) => s.getAttribute('aria-label')), cur: el.querySelectorAll('a[aria-current]').length, dots: [...el.querySelectorAll('button.nl-dot')].map((d) => { const r = d.getBoundingClientRect(); return { l: d.getAttribute('aria-label'), w: r.width, h: r.height, iw: d.querySelector('i').getBoundingClientRect().width }; }) }; });
      check(sr.reg === WORDS[lang].nearYou && sr.slides.length === n && sr.slides[0] === WORDS[lang].slide(1, n) && sr.cur === 0, `${lang} #1 carousel "${sr.reg}", slides ${JSON.stringify(sr.slides)}, links with aria-current: ${sr.cur}`);
      check(sr.dots.length === n && sr.dots.every((d) => d.w >= 24 && d.h >= 24 && d.iw === 6) && sr.dots[2]?.l === WORDS[lang].place(3, n), `${lang} #1 ${sr.dots.length} dot buttons ${sr.dots[0]?.w}x${sr.dots[0]?.h} px round a ${sr.dots[0]?.iw} px dot, dot 3 "${sr.dots[2]?.l}"`);
      check(!(await page.locator('.nl-arrow').first().isVisible()), `${lang} #1 no prev/next arrows on a touch phone`);
      if (n >= 3) {
        await page.locator('button.nl-dot').nth(2).click(); await page.waitForTimeout(900);
        check((await onDot()) === 2 && (await restPage()) === 2, `${lang} #1 tap dot 3: dot ${await onDot()}, page ${await restPage()} ("${await name()}")`);
        await shot('1-near-dot3');
      }
      const href = await pager.locator('a').first().getAttribute('href');
      check(!!href && /\/explorer\//.test(href) && !href.endsWith('/map/'), `${lang} #1 a page opens the place (${href})`);
    }
    check(await page.locator('.gl-map-canvas').count() === 0, `${lang} #map-free still no map canvas after the tour`);
    await ctx.close();
  }

  /* ---------- Home on a desktop (1440x900): #1 arrows, dot click (WebKit + Chromium), keyboard focus (Chromium: WebKit, like
     Safari, never Tabs to links) ---------- */
  for (const eng of ONLY ? ['chromium'] : ['webkit', 'chromium']) {
    const state = { signedIn: false, blocked: [], codeAsks: [] }, L = `${lang} desktop ${eng}`;
    const { ctx, page, shot } = await open(lang, '/', state, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, userAgent: eng === 'chromium' ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' : undefined, geolocation: { latitude: 30.0275, longitude: 31.4686 }, permissions: ['geolocation'] }, eng === 'webkit' ? browser : chrome);
    const nl = page.locator('section.nl');
    await nl.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
    if (await page.locator('[data-act="near-ask"]').isVisible().catch(() => false)) await page.locator('[data-act="near-ask"]').click();
    const pager = page.locator('[data-act="near-pager"]');
    const got = await pager.waitFor({ timeout: 25000 }).then(() => true, () => false);
    check(got, `${L} #1 Near you shows the pager`);
    if (got) {
      await nl.scrollIntoViewIfNeeded(); await page.waitForTimeout(600);
      const onDot = () => page.locator('.nl-dots i').evaluateAll((is) => is.findIndex((i) => i.classList.contains('on')));
      const restPage = () => pager.evaluate((el) => Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
      const n = await page.locator('button.nl-dot').count();
      const prev = page.locator('[data-act="near-prev"]'), next = page.locator('[data-act="near-next"]');
      const px = (await prev.boundingBox())?.x ?? -1, nx = (await next.boundingBox())?.x ?? -1;
      check((await prev.isVisible()) && (await next.isVisible()) && (lang === 'ar' ? nx < px : nx > px), `${L} #1 prev/next shown for a mouse, next on the ${nx < px ? 'left' : 'right'} (prev x ${Math.round(px)}, next x ${Math.round(nx)})`);
      await page.locator('button.nl-dot').nth(2).click(); await page.waitForTimeout(900);
      check((await onDot()) === 2 && (await restPage()) === 2, `${L} #1 click dot 3: dot ${await onDot()}, page ${await restPage()}`);
      await next.click(); await page.waitForTimeout(900);
      const a1 = await onDot(), p1 = await restPage();
      check(a1 === 3 % n && p1 === a1, `${L} #1 next: dot ${a1}, page ${p1}`);
      await shot(`1-near-desktop-${eng}-next`);
      await prev.click(); await prev.click(); await page.waitForTimeout(900);
      const a2 = await onDot(), p2 = await restPage();
      check(a2 === 1 && p2 === 1, `${L} #1 prev twice: dot ${a2}, page ${p2}`);
      if (eng === 'chromium') {
      // a mouse click focuses the dot (Chromium); after the mouse leaves, the auto-advance still resumes after its 10 s hold
      await page.locator('button.nl-dot').nth(2).click(); const clickAt = Date.now();
      await page.mouse.move(5, 5);
      await page.waitForFunction(() => !document.querySelectorAll('.nl-dots i')[2]?.classList.contains('on'), null, { timeout: 12500 }).catch(() => {});
      const moved = (Date.now() - clickAt) / 1000, c1 = await onDot();
      check(c1 === 3 % n && moved >= 9.5 && moved <= 11.5, `${L} #1 click dot 3 then the mouse leaves (focus on ${await page.evaluate(() => document.activeElement?.className)}): dot ${c1} at ${moved.toFixed(1)} s`);
      // the mouse leaves; Tab into the pager from just before it, then Tab to the 2nd place
      await page.mouse.move(5, 5); await page.waitForTimeout(200);
      await page.evaluate(() => { const h = document.querySelector('section.nl .nl-head'); h.tabIndex = -1; h.focus(); });
      await page.keyboard.press('Tab'); await page.waitForTimeout(700);
      const f1 = await page.evaluate(() => document.activeElement?.closest('[aria-roledescription="slide"]')?.getAttribute('aria-label') ?? document.activeElement?.tagName);
      check(f1 === WORDS[lang].slide(1, n) && (await onDot()) === 0 && (await restPage()) === 0, `${L} #1 Tab into the pager: focus on slide "${f1}", dot ${await onDot()}, page ${await restPage()}`);
      await page.keyboard.press('Tab'); await page.waitForTimeout(700);
      const f2 = await page.evaluate(() => document.activeElement?.closest('[aria-roledescription="slide"]')?.getAttribute('aria-label') ?? document.activeElement?.tagName);
      const d2 = await onDot(), r2 = await restPage();
      check(f2 === WORDS[lang].slide(2, n) && d2 === 1 && r2 === 1, `${L} #1 Tab to the 2nd place: focus on slide "${f2}", dot ${d2}, page ${r2} (index follows focus)`);
      const tabAt = Date.now();
      // Tab's goTo() holds 10 s by itself, so wait past it: only the focus can still hold the page at 12 s
      await page.waitForTimeout(12000);
      check((await onDot()) === 1 && (await restPage()) === 1, `${L} #1 keyboard focus inside: no auto-advance for ${((Date.now() - tabAt) / 1000).toFixed(1)} s (dot ${await onDot()}, page ${await restPage()})`);
      await shot('1-near-desktop-focus');
      // focus leaves: nothing moves for ~6 s, then the page turns ~10 s after
      await page.evaluate(() => document.querySelector('section.nl .nl-head').focus());
      const outAt = Date.now();
      await page.waitForTimeout(6000);
      const o1 = await onDot();
      await page.waitForFunction(() => !document.querySelectorAll('.nl-dots i')[1]?.classList.contains('on'), null, { timeout: 7000 }).catch(() => {});
      const back = (Date.now() - outAt) / 1000, o2 = await onDot();
      check(o1 === 1 && o2 === 2 % n && back >= 9.5 && back <= 11.5, `${L} #1 focus left: still dot ${o1} at 6 s, then dot ${o2} at ${back.toFixed(1)} s`);
      }
    }
    await ctx.close();
  }

  /* ---------- Account: #9 icons, #11 My tickets with no customer profile ---------- */
  for (const rsvps of ONLY ? [] : ['empty', 'old409']) {
    const state = { signedIn: true, verified: true, rsvps, rsvpReads: 0, blocked: [], codeAsks: [] };
    const { ctx, page, shot } = await open(lang, '/settings/', state);
    await page.locator('[data-act="tickets-open"]').waitFor({ timeout: 15000 }).catch(() => {});
    if (rsvps === 'empty') {
      const icon = async (sel) => page.locator(`${sel} svg`).first().getAttribute('class').catch(() => '');
      const trips = await icon('[data-act="my-trips"]'), tickets = await icon('[data-act="tickets-open"]'), coupons = await icon('[data-act="coupons-open"]');
      check(/lucide-route\b/.test(trips), `${lang} #9 My trips icon: ${trips}`);
      check(/lucide-calendar-check\b/.test(tickets), `${lang} #9 My tickets icon: ${tickets}`);
      check(/lucide-ticket\b/.test(coupons) && !/ticket-percent/.test(coupons), `${lang} #9 Coupons icon: ${coupons}`);
      check(new Set([trips, tickets, coupons]).size === 3, `${lang} #9 the three rows have three different icons`);
      await page.locator('[data-act="tickets-open"]').scrollIntoViewIfNeeded(); await shot('9-account-icons');
    }
    await page.locator('[data-act="tickets-open"]').click();
    const empty = await page.locator('[data-act="tickets-empty"]').waitFor({ timeout: 10000 }).then(() => page.locator('[data-act="tickets-empty"]').innerText(), () => '');
    const alerts = await page.locator('.sheet [role="alert"]').count();
    check(empty.trim() === WORDS[lang].empty && alerts === 0 && state.rsvpReads > 0, `${lang} #11 (${rsvps === 'empty' ? 'server 200 []' : 'older server 409 PROFILE_REQUIRED'}) My tickets shows "${empty.trim()}", ${alerts} error rows, ${state.rsvpReads} reads`);
    await page.waitForTimeout(500); await shot(`11-tickets-${rsvps}`);
    await ctx.close();
  }

  /* ---------- Phone gate: #12 delivery + retryAfter ---------- */
  for (const answer of ONLY ? [] : [{ delivery: 'queued', retryAfter: 45 }, { delivery: 'sent', retryAfter: 0 }]) {
    const state = { signedIn: true, verified: false, rsvps: 'empty', rsvpReads: 0, blocked: [], codeAsks: [], codeAnswer: answer };
    const { ctx, page, shot } = await open(lang, '/settings/', state);
    const send = page.locator('[data-act="verify-send"]');
    await send.waitFor({ timeout: 15000 }).catch(() => {});
    await send.click().catch(() => {});
    await page.locator('[data-act="verify-code"]').waitFor({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(300);
    const line = (await page.locator('[data-act="verify-sent"]').innerText().catch(() => '')).trim();
    const resend = page.locator('[data-act="verify-resend"]');
    const rText = (await resend.innerText().catch(() => '')).trim(), rOff = await resend.isDisabled().catch(() => null);
    if (answer.delivery === 'queued') {
      const sec = Number(WORDS[lang].resendIn.exec(rText)?.[1]);
      check(line === WORDS[lang].queued, `${lang} #12 queued: "${line}"`);
      check(rOff === true && sec >= 43 && sec <= 45, `${lang} #12 queued: resend waits retryAfter 45 ("${rText}", disabled ${rOff})`);
    } else {
      check(line.startsWith(WORDS[lang].sentTo) && line.includes('+201000000000'), `${lang} #12 sent: "${line.replace(/[\u2066-\u2069]/g, '')}"`);
      check(rOff === false && rText === WORDS[lang].resend, `${lang} #12 sent with retryAfter 0: resend open now ("${rText}", disabled ${rOff})`);
    }
    check(state.codeAsks.length === 1, `${lang} #12 one code request (${state.codeAsks.length}); writes blocked: ${state.blocked.join(', ') || 'none'}`);
    await shot(`12-gate-${answer.delivery}`);
    await ctx.close();
  }
}
await browser.close(); await chrome.close();
// the #11 old-server run answers 409 on purpose; the browser logs every non-2xx fetch, so that one line is expected
// Chromium also logs the writes this proof aborts on purpose (POST /v1/analytics/events) as ERR_FAILED
const deliberate = (e) => /status of 409/.test(e) || /ERR_FAILED \/v1\/analytics\/events/.test(e);
const expected = errors.filter(deliberate), real = errors.filter((e) => !deliberate(e));
check(real.length === 0, `console errors: ${real.length ? real.join(' | ') : 0} (expected: ${expected.filter((e) => /409/.test(e)).length} x the deliberate 409 PROFILE_REQUIRED mock, ${expected.filter((e) => /ERR_FAILED/.test(e)).length} x an aborted analytics POST in Chromium)`);
if (!ONLY) writeFileSync(`${OUT}result.txt`, log.join('\n') + `\n\nshots:\n${shots.join('\n')}\n`);
const failed = log.filter((l) => l.startsWith('FAIL')).length;
console.log(`\n${log.length - failed} ok, ${failed} failed, ${shots.length} screenshots`);
process.exit(failed ? 1 : 0);
