// W55 proof: Account > Notifications on the website, WebKit iPhone 15, against a local `next start -p 3152`.
// Mocked: only the notification endpoints (shapes from the backend controller / API.md), plus the signed-in identity reads
// (no e2e account on production). Every other GET goes to the real API through route.fetch; every other write is aborted.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(process.env.PW_FROM ?? 'E:/ebneely/ebneely_khargny/worktrees/perf-probe/package.json');
const { webkit, devices } = require('playwright');
const OUT = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE || 'http://localhost:3152';
mkdirSync(OUT, { recursive: true });

const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data, timestamp: new Date().toISOString() }) });
const fail = (status, code) => ({ status, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code, message: code }, timestamp: new Date().toISOString() }) });
const cors = { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };

const H = 3_600_000;
function feed(lang) {
  const now = Date.now();
  const types = [['booking_confirmed', 'customer', '/trips/booking/b-1'], ['chat_message', 'agency', '/trips/booking/b-2/chat'], ['booking_new', 'agency', '/agency/bookings'], ['kyc_decided', 'agency', '/tourism/agency']];
  return Array.from({ length: 45 }, (_, i) => {
    const [typeKey, audience, url] = types[i % types.length];
    const ar = lang === 'ar';
    return {
      id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, typeKey, audience,
      title: ar ? ['حجزك اتأكد!', 'رسالة جديدة', 'حجز جديد', 'التوثيق'][i % 4] : ["You're in!", 'New message', 'New booking', 'Verification'][i % 4],
      body: ar ? `رحلة الفيوم رقم ${i + 1} اتأكدت. هنبعتلك تفاصيل المقابلة قبل الرحلة بيوم، وممكن تكلم المنظم من صفحة رحلاتك في أي وقت.` : `Fayoum day trip #${i + 1} is booked. We'll send the meeting point the day before, and you can message the organiser from My trips any time.`,
      url: i === 1 ? null : url, status: 'sent', readAt: i < 3 ? null : new Date(now - i * 9 * H).toISOString(), createdAt: new Date(now - i * 9 * H - 60_000).toISOString(),
    };
  });
}

async function setup(browser, lang, { empty = false } = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: lang === 'ar' ? 'ar-EG' : 'en-GB', timezoneId: 'Africa/Cairo' });
  await ctx.addInitScript(() => {
    localStorage.setItem('khg.trips.token', 'w55-proof-token');
    localStorage.setItem('kh.onboarded', '1');
    localStorage.setItem('kh.getApp', String(Date.now()));
    localStorage.setItem('kh.loveHint', '1');
  });
  const items = empty ? [] : feed(lang);
  const prefs = { booking_confirmed: true, booking_new: true, booking_cancelled: true, chat_message: true, application_decided: true, event_decided: true, kyc_decided: true };
  const log = { reads: [], puts: [], blocked: [] };
  let failNextPut = true;
  await ctx.route('**/*', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, m = req.method();
    if (url.origin === BASE) {
      if (req.resourceType() !== 'document') return route.continue();
      const res = await route.fetch(); const headers = { ...res.headers() };
      delete headers['content-security-policy']; delete headers['strict-transport-security'];
      return route.fulfill({ response: res, headers });
    }
    if (!path.startsWith('/v1/')) return route.continue();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const f = (r) => route.fulfill({ ...r, headers: cors });
    // --- notifications (mocked) ---
    if (path === '/v1/me/notifications' && m === 'GET') {
      const skip = Number(url.searchParams.get('skip') ?? 0), limit = Math.min(50, Number(url.searchParams.get('limit') ?? 50));
      return f(ok({ items: items.slice(skip, skip + limit), unread: items.filter((x) => !x.readAt).length, skip, limit }));
    }
    const read = /^\/v1\/me\/notifications\/([^/]+)\/read$/.exec(path);
    if (read && m === 'POST') { const x = items.find((i) => i.id === read[1]); log.reads.push(read[1]); if (x) x.readAt = new Date().toISOString(); return f(ok({ id: read[1], readAt: x?.readAt })); }
    if (path === '/v1/me/notification-prefs' && m === 'GET') return f(ok({ ...prefs }));
    if (path === '/v1/me/notification-prefs' && m === 'PUT') {
      const body = JSON.parse(req.postData() ?? '{}'); log.puts.push(body);
      if (failNextPut) { failNextPut = false; return f(fail(500, 'INTERNAL_ERROR')); }
      Object.assign(prefs, body); return f(ok({ ...prefs }));
    }
    // --- signed-in identity (stubbed reads: no e2e account on production) ---
    if (path === '/v1/tourism/customer/me') return f(ok({ user: { id: 'u-w55', name: lang === 'ar' ? 'سارة' : 'Sara Proof', email: 'proof@example.invalid', kind: 'customer', phone: '+201000000000' }, profile: null, bookings: [], rewards: [], invites: null }));
    if (path === '/v1/me') return f(ok({ id: 'u-w55', name: 'Sara Proof', email: 'proof@example.invalid', kind: 'customer', phone: '+201000000000', phoneVerified: true }));
    if (path === '/v1/tourism/me/options') return f(ok({ canListTrips: false, canListPlace: false, monetize: null }));
    if (path === '/v1/me/khargny-id') return f(ok({ id: 'w55proof', code: 'KH-W55P', signedIn: true }));
    // --- everything else: real reads, no writes ---
    if (m !== 'GET') { log.blocked.push(`${m} ${path}`); return route.abort(); }
    try { const res = await route.fetch(); return route.fulfill({ response: res, headers: { ...res.headers(), ...cors } }); } catch { return route.abort(); }
  });
  return { ctx, log, items, prefs };
}

const results = [];
const check = (name, cond, detail = '') => { results.push({ name, pass: Boolean(cond), detail }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
const shot = (page, name) => page.screenshot({ path: join(OUT, `${name}.png`) });
const settle = (page, ms = 700) => page.waitForTimeout(ms);

async function run(browser, lang) {
  const w = lang === 'ar' ? { title: 'الإشعارات', empty: 'مفيش إشعارات لسه.', settings: 'الإعدادات', today: 'النهارده', saveFailed: 'ماتحفظش. جرّب تاني' } : { title: 'Notifications', empty: 'No notifications yet.', settings: 'Settings', today: 'Today', saveFailed: "Couldn't save that. Try again" };
  const at = `${BASE}${lang === 'ar' ? '/ar' : ''}/settings/`;
  const { ctx, log } = await setup(browser, lang);
  const page = await ctx.newPage();
  await page.goto(at, { waitUntil: 'networkidle' });
  const row = page.locator('[data-act="notifications-open"]');
  await row.waitFor({ timeout: 20_000 });
  await row.scrollIntoViewIfNeeded(); await settle(page);
  check(`${lang}: Account row says "${w.title}"`, (await row.innerText()).includes(w.title));
  check(`${lang}: unread pill = 3`, (await row.locator('[data-unread]').getAttribute('data-unread')) === '3');
  await shot(page, `${lang}-1-account-row`);

  await row.click();
  const sheet = page.locator('[data-sheet="notifications"]');
  await sheet.locator('[data-act="notification"]').first().waitFor();
  await settle(page, 900);
  const first = await sheet.locator('[data-act="notification"]').count();
  check(`${lang}: first page shows 20`, first === 20, `got ${first}`);
  const top = sheet.locator('[data-act="notification"]').first();
  check(`${lang}: newest is unread and bold`, (await top.getAttribute('data-read')) === '0' && Number(await top.locator('span.grow > span').first().evaluate((e) => getComputedStyle(e).fontWeight)) >= 700);
  const time = await top.locator('.t-micro').innerText();
  check(`${lang}: time label "${w.today} · h:mm AM/PM"`, new RegExp(`^${w.today} · \\d{1,2}:\\d{2} (AM|PM)$`).test(time), time);
  check(`${lang}: item 4 is read, not bold`, (await sheet.locator('[data-act="notification"]').nth(3).getAttribute('data-read')) === '1');
  check(`${lang}: opening the list marked nothing read`, log.reads.length === 0);
  await shot(page, `${lang}-2-list`);

  // paging: scroll the sheet to the end twice -> 40 -> 45
  for (const want of [40, 45]) {
    await sheet.locator('[data-act="notification"]').last().scrollIntoViewIfNeeded();
    await page.waitForFunction((n) => document.querySelectorAll('[data-sheet="notifications"] [data-act="notification"]').length >= n, want, { timeout: 10_000 }).catch(() => {});
    const got = await sheet.locator('[data-act="notification"]').count();
    check(`${lang}: infinite scroll reaches ${want}`, got === want, `got ${got}`);
  }
  check(`${lang}: no loader after the last page`, (await sheet.locator('[data-more]').count()) === 0);
  await settle(page); await shot(page, `${lang}-3-list-paged`);

  // tap an unread item with no target: marked read, nothing opens
  await sheet.locator('[data-act="notification"]').nth(1).scrollIntoViewIfNeeded();
  await sheet.locator('[data-act="notification"]').nth(1).click(); await settle(page, 600);
  check(`${lang}: tap marks that one read (POST read)`, log.reads.length === 1 && (await sheet.locator('[data-act="notification"]').nth(1).getAttribute('data-read')) === '1');
  check(`${lang}: no target -> the sheet stays`, await sheet.isVisible());
  check(`${lang}: others stay unread`, (await sheet.locator('[data-act="notification"]').nth(0).getAttribute('data-read')) === '0');

  // settings: switches grouped, failed PUT rolls back, next PUT sticks
  await page.locator('[data-act="notifications-settings"]').click();
  const set = page.locator('[data-sheet="notification-settings"]');
  await set.locator('[data-act="notification-pref"]').first().waitFor(); await settle(page, 900);
  check(`${lang}: 7 switches from notification-prefs`, (await set.locator('[data-act="notification-pref"]').count()) === 7);
  check(`${lang}: 4 audience groups`, (await set.locator('.group').count()) === 4);
  await shot(page, `${lang}-4-settings`);
  const bn = set.locator('[data-key="booking_new"]');
  await bn.click();
  await page.locator('.toast').filter({ hasText: w.saveFailed }).waitFor({ timeout: 5000 }).catch(() => {});
  await settle(page, 350);
  check(`${lang}: failed PUT rolls the switch back on`, (await bn.getAttribute('aria-checked')) === 'true' && log.puts.length === 1);
  check(`${lang}: failure toast "${w.saveFailed}"`, (await page.locator('.toast').innerText().catch(() => '')).replace(/\s/g, '').includes(w.saveFailed.replace(/\s/g, '')));
  await shot(page, `${lang}-5-settings-rollback`);
  const cm = set.locator('[data-key="chat_message"]');
  await cm.click(); await settle(page, 800);
  check(`${lang}: successful PUT keeps the switch off`, (await cm.getAttribute('aria-checked')) === 'false' && JSON.stringify(log.puts[1]) === '{"chat_message":false}');
  await shot(page, `${lang}-6-settings-saved`);

  // back to the list, tap a booking item -> that booking in My trips (WEBREL2: was /trips/me/, now /account/trips/?booking=<id>, W52)
  await page.keyboard.press('Escape'); await settle(page, 700);
  await sheet.locator('[data-act="notification"]').nth(0).scrollIntoViewIfNeeded();
  await sheet.locator('[data-act="notification"]').nth(0).click();
  const hit = await page.waitForURL(/\/account\/trips\/\?booking=b-1$/, { timeout: 10_000 }).then(() => true, () => false);
  check(`${lang}: booking item opens that booking in My trips`, hit && new URL(page.url()).pathname === `${lang === 'ar' ? '/ar' : ''}/account/trips/`, page.url());
  check(`${lang}: reads posted = 2`, log.reads.length === 2);
  await ctx.close();

  // empty
  const e = await setup(browser, lang, { empty: true });
  const p2 = await e.ctx.newPage();
  await p2.goto(at, { waitUntil: 'networkidle' });
  const r2 = p2.locator('[data-act="notifications-open"]'); await r2.waitFor({ timeout: 20_000 });
  check(`${lang}: no unread -> no pill`, (await r2.locator('[data-unread]').count()) === 0);
  await r2.click(); await p2.locator('[data-empty="notifications"]').waitFor(); await settle(p2, 900);
  check(`${lang}: empty says "${w.empty}"`, (await p2.locator('[data-empty="notifications"]').innerText()).trim() === w.empty);
  await shot(p2, `${lang}-7-empty`);
  console.log(`${lang} blocked writes: ${[...log.blocked, ...e.log.blocked].join(', ') || 'none'}`);
  await e.ctx.close();
}

const browser = await webkit.launch();
try { for (const lang of ['en', 'ar']) await run(browser, lang); }
finally { await browser.close(); }
const failed = results.filter((r) => !r.pass);
console.log(`\nW55 proof: ${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
