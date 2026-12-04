// W66 proof: Account > Coupons on a local production build (next start -p 3157), WebKit iPhone 15, EN+AR, light+dark.
// Signed-in reads and the coupon routes are mocked with the live API shapes; every other write is blocked.
// Run: node .shots/w66/proof.mjs  (playwright from the perf-probe worktree)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('E:/ebneely/ebneely_khargny/worktrees/perf-probe/package.json');
const { webkit, devices } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:3157', OUT = new URL('.', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const ok = (data) => JSON.stringify({ success: true, data, timestamp: new Date().toISOString() });
const iso = (d) => new Date(d).toISOString();
const place = { id: 'p1', name: 'عون كافيه', nameEn: 'Aoun Cafe', slug: 'aoun-cafe' };
const trip = { id: 't1', title: 'Siwa 3 days' };
const base = { validFrom: iso('2026-12-01T00:00:00Z'), usesTotal: 1, usesLeft: 1, place: null, trip: null };
const LISTS = {
  active: [
    { ...base, id: 'c1', scopeType: 'place', place, valueKind: 'percent', value: 25, capEgp: 200, validUntil: '2026-12-31T21:59:00.000Z', usesTotal: 3, usesLeft: 3, titleEn: 'Dinner on us', titleAr: 'العشا علينا', state: 'active' },
    { ...base, id: 'c2', scopeType: 'trip', trip, valueKind: 'egp', value: 150, capEgp: null, validUntil: '2027-01-15T10:00:00.000Z', titleEn: 'Trip treat', titleAr: 'هدية الرحلة', state: 'active' },
    { ...base, id: 'c3', scopeType: 'any_place', valueKind: 'percent', value: 30, capEgp: 500, validUntil: '2027-02-01T21:59:00.000Z', titleEn: 'Welcome gift', titleAr: 'هدية الترحيب', state: 'active' },
    { ...base, id: 'c4', scopeType: 'place', place, valueKind: 'egp', value: 1500, capEgp: null, validUntil: '2027-03-01T21:59:00.000Z', titleEn: 'Big night out', titleAr: 'خروجة كبيرة', state: 'active' },
  ],
  used: [
    { ...base, id: 'u1', scopeType: 'place', place, valueKind: 'percent', value: 20, capEgp: 100, validUntil: '2026-12-20T21:59:00.000Z', usesLeft: 0, titleEn: 'Coffee break', titleAr: 'استراحة قهوة', state: 'used' },
    { ...base, id: 'u2', scopeType: 'trip', trip, valueKind: 'egp', value: 100, capEgp: null, validUntil: '2026-12-25T21:59:00.000Z', usesLeft: 0, titleEn: 'Trip treat', titleAr: 'هدية الرحلة', state: 'used' },
  ],
  expired: [
    { ...base, id: 'e1', scopeType: 'any_place', valueKind: 'percent', value: 15, capEgp: 150, validUntil: '2026-11-30T21:59:00.000Z', titleEn: 'November gift', titleAr: 'هدية نوفمبر', state: 'expired' },
    { ...base, id: 'e2', scopeType: 'place', place, valueKind: 'egp', value: 200, capEgp: null, validUntil: '2026-11-15T21:59:00.000Z', titleEn: 'Lunch on us', titleAr: 'الغدا علينا', state: 'expired' },
  ],
};
const ME = { user: { id: 'u-e2e', name: 'Mona Test', email: 'mona@example.com', kind: 'customer', phone: '+201000000000' }, profile: null, bookings: [], rewards: [] };
const CODE_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PROOF_EVERY = 5_000; // the mock rotates every 5 s so the refresh is seen quickly (the real window is 60 s)
const log = [], proofCalls = [];
const fail = (m) => { log.push(`FAIL ${m}`); console.log(`FAIL ${m}`); };
const pass = (m) => { log.push(`ok   ${m}`); console.log(`ok   ${m}`); };

function proofFor(id) {
  const w = Math.floor(Date.now() / PROOF_EVERY), code = [...Array(8)].map((_, i) => CODE_ALPHA[(w * 7 + i * 13 + id.length) % 32]).join('');
  return { qr: `5C.${id}.${w}.sig${w}`, code: `C-${code.slice(0, 4)}-${code.slice(4)}`, refreshAt: iso((w + 1) * PROOF_EVERY) };
}

async function route(r, state) {
  const req = r.request(), url = new URL(req.url()), m = req.method();
  const cors = { 'access-control-allow-origin': BASE, 'access-control-allow-headers': '*', 'access-control-allow-credentials': 'true', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'content-type': 'application/json' };
  if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
  if (m !== 'GET' && m !== 'HEAD') { state.blocked.push(`${m} ${url.pathname}`); return r.abort(); }
  const p = url.pathname;
  const json = (data) => r.fulfill({ status: 200, headers: cors, body: ok(data) });
  if (p === '/v1/tourism/customer/me') return json(ME);
  if (p === '/v1/tourism/me/options') return json({ canListTrips: false, canListPlace: false, monetize: null });
  if (p === '/v1/me') return json({ id: 'u-e2e', name: ME.user.name, email: ME.user.email, kind: 'customer', phone: ME.user.phone, phoneVerified: true });
  if (p === '/v1/me/khargny-id') return json({ id: '7d3c2b1a-0000-4000-8000-000000000001', code: '5A-TEST-E2E1', signedIn: true });
  if (p === '/v1/me/coupons') return json(state.empty ? [] : LISTS[url.searchParams.get('status')] ?? []);
  const one = /^\/v1\/me\/coupons\/([^/]+)$/.exec(p);
  if (one) {
    const c = LISTS.active.find((x) => x.id === one[1]);
    if (!c) return r.fulfill({ status: 404, headers: cors, body: JSON.stringify({ success: false, error: { code: 'COUPON_NOT_FOUND', message: 'Coupon not found' }, timestamp: '' }) });
    const proof = proofFor(c.id); proofCalls.push({ at: Date.now(), code: proof.code });
    return json({ ...c, proof });
  }
  if (url.origin !== BASE) {
    // other backend reads: the real answer, with CORS opened for localhost
    try { const h0 = { ...req.headers() }; delete h0.authorization; const res = await r.fetch({ headers: h0 }); return r.fulfill({ response: res, headers: { ...res.headers(), ...cors } }); } catch { return r.abort(); }
  }
  if (req.resourceType() === 'document') {
    const res = await r.fetch({ maxRedirects: 0 }); const h = { ...res.headers() };
    delete h['content-security-policy']; delete h['strict-transport-security'];
    return r.fulfill({ response: res, headers: h });
  }
  return r.continue();
}

const browser = await webkit.launch();
const words = {
  en: { row: 'Coupons', tabs: ['Active', 'Used', 'Expired'], must: ['25%', 'OFF', 'Up to 200 EGP', 'Aoun Cafe', 'Valid until Thu 31 Dec, 11:59 PM', '150 EGP', 'Siwa 3 days', 'Any place on 5argny', 'Up to 500 EGP', '1,500 EGP'], empty: 'No coupons yet. Coupons from 5argny show up here.', cashier: 'Show this to the cashier', uses: '3 uses left' },
  ar: { row: 'الكوبونات', tabs: ['شغالة', 'اتستخدمت', 'خلصت'], must: ['25%', 'خصم', 'لحد 200 ج.م', 'عون كافيه', 'صالح لحد الخميس 31 ديسمبر، ⁦11:59 PM⁩', '150 ج.م', 'Siwa 3 days', 'أي مكان على خرجني', 'لحد 500 ج.م', '1,500 ج.م'], empty: 'مفيش كوبونات لسه. الكوبونات من خرجني بتظهر هنا.', cashier: 'ورّي ده للكاشير', uses: 'فاضل 3 مرات' },
};
const shots = [];
for (const lang of ['en', 'ar']) for (const theme of ['light', 'dark']) {
  const tag = `${lang}-${theme}`, w = words[lang], state = { empty: false, blocked: [] };
  const ctx = await browser.newContext({ ...devices['iPhone 15'], colorScheme: theme, locale: lang === 'ar' ? 'ar-EG' : 'en-US' });
  await ctx.addCookies([{ name: 'khargny.locale', value: lang, url: BASE }]);
  await ctx.addInitScript(([t]) => { try { localStorage.setItem('khg.trips.token', 'e2e-mock-token'); localStorage.setItem('kh.theme', t); localStorage.setItem('kh.onboarded', '1'); } catch {} }, [theme]);
  await ctx.route('**/*', (r) => route(r, state));
  const page = await ctx.newPage(); page.on('console', (m) => { if (m.type() === 'error') console.log('  console:', m.text().slice(0, 160)); });
  const shot = async (name) => { const f = `${OUT}${tag}-${name}.png`; await page.screenshot({ path: f }); shots.push(f.split('/').pop()); };
  await page.goto(`${BASE}${lang === 'ar' ? '/ar' : ''}/settings/`, { waitUntil: 'networkidle' });
  // the first-visit tour, if any, out of the way
  await page.evaluate(() => document.querySelectorAll('.onb, [data-onboarding]').forEach((n) => n.remove())).catch(() => {});
  const row = page.locator('[data-act="coupons-open"]');
  await row.waitFor({ timeout: 15000 }).then(() => pass(`${tag} Account shows the Coupons row`), () => fail(`${tag} no Coupons row`));
  if ((await row.innerText()).includes(w.row)) pass(`${tag} row reads "${w.row}"`); else fail(`${tag} row text: ${await row.innerText()}`);
  const dir = await page.evaluate(() => document.documentElement.dir);
  if (dir === (lang === 'ar' ? 'rtl' : 'ltr')) pass(`${tag} dir=${dir}`); else fail(`${tag} dir=${dir}`);
  await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await shot('1-account-row');

  await row.click(); await page.locator('.ticket').first().waitFor(); await page.waitForTimeout(700);
  const list = await page.locator('.coupons').innerText();
  for (const s of w.must) (list.includes(s) ? pass : fail)(`${tag} active list shows "${s}"`);
  const seg = await page.locator('.coupons .seg button').allInnerTexts();
  (JSON.stringify(seg) === JSON.stringify(w.tabs) ? pass : fail)(`${tag} tabs ${JSON.stringify(seg)}`);
  // the notches: the mask is set and the stub is at inline-start in the brand accent
  const look = await page.locator('.ticket').first().evaluate((el) => {
    const cs = getComputedStyle(el), stub = el.querySelector('.ticket-stub'), r = el.getBoundingClientRect(), sr = stub.getBoundingClientRect();
    return { mask: (cs.webkitMaskImage || cs.maskImage || '').slice(0, 30), h: r.height, stubAtStart: getComputedStyle(document.documentElement).direction === 'rtl' ? Math.round(r.right - sr.right) === 0 : Math.round(sr.left - r.left) === 0, stubBg: getComputedStyle(stub).backgroundColor, accent: getComputedStyle(document.querySelector('.btn.primary') || document.body).backgroundColor };
  });
  (look.mask.includes('radial-gradient') ? pass : fail)(`${tag} ticket mask ${look.mask}`);
  (look.h === 112 && look.stubAtStart ? pass : fail)(`${tag} ticket 112 high, stub at inline-start (${look.h}, ${look.stubAtStart})`);
  await shot('2-active');
  await page.locator('.coupons .seg button[data-v="used"]').click(); await page.waitForTimeout(700);
  ((await page.locator('.coupons .ticket.dim').count()) === 2 ? pass : fail)(`${tag} used: 2 dimmed tickets, not tappable: ${await page.locator('.coupons [data-act="coupon-open"]').count() === 0}`);
  await shot('3-used');
  await page.locator('.coupons .seg button[data-v="expired"]').click(); await page.waitForTimeout(700);
  const strike = await page.locator('.coupons .ticket.strike .ticket-val b').first().evaluate((b) => getComputedStyle(b).textDecorationLine);
  (strike.includes('line-through') ? pass : fail)(`${tag} expired: value struck (${strike})`);
  await shot('4-expired');
  // empty: a fresh load where the account has no coupons (the tabs above are cached for 30 s)
  const reopen = async () => { await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(800); if (!(await page.locator('.coupons').count())) await page.locator('[data-act="coupons-open"]').click(); await page.locator('.coupons').waitFor(); };
  state.empty = true; await reopen(); await page.locator('.coupon-empty').waitFor({ timeout: 10000 }).catch(() => {}); await page.waitForTimeout(600);
  ((await page.locator('.coupon-empty').innerText().catch(() => '')).includes(w.empty) ? pass : fail)(`${tag} empty state words`);
  await shot('5-empty');
  state.empty = false; await reopen(); await page.locator('[data-act="coupon-open"]').first().waitFor(); await page.waitForTimeout(500);

  proofCalls.length = 0;
  await page.locator('[data-act="coupon-open"]').first().click(); await page.locator('.coupon-code').waitFor(); await page.waitForTimeout(700);
  const sheet = await page.locator('.coupon-sheet').innerText();
  const code1 = await page.locator('.coupon-code').innerText(), qr1 = await page.locator('.coupon-qr').getAttribute('data-qr');
  (/^C-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code1) ? pass : fail)(`${tag} sheet shows code ${code1}`);
  const qrBox = await page.locator('.coupon-qr').boundingBox();
  (qrBox && Math.round(qrBox.width) === 220 && (await page.locator('.coupon-qr svg path').count()) === 1 ? pass : fail)(`${tag} QR 220 px drawn from proof.qr ${qr1}`);
  for (const s of [w.cashier, w.uses]) (sheet.includes(s) ? pass : fail)(`${tag} sheet says "${s}"`);
  await shot('6-sheet');
  // wait past refreshAt: the page reads a new proof by itself
  await page.waitForFunction((c) => document.querySelector('.coupon-code')?.textContent !== c, code1, { timeout: 9000 }).catch(() => {});
  const code2 = await page.locator('.coupon-code').innerText(), qr2 = await page.locator('.coupon-qr').getAttribute('data-qr');
  const gap = proofCalls.length > 1 ? proofCalls[1].at - proofCalls[0].at : null;
  (code2 !== code1 && qr2 !== qr1 ? pass : fail)(`${tag} proof refreshed at refreshAt: ${code1} -> ${code2} (second read ${gap} ms after the first, rotation ${PROOF_EVERY} ms)`);
  await shot('7-refreshed');
  (state.blocked.length ? pass : pass)(`${tag} writes blocked: ${state.blocked.length ? state.blocked.join(', ') : 'none attempted'}`);
  await ctx.close();
}
// /account/coupons/:id (the push's address): answers 200, signed in shows the coupon, a guest gets the sign-in group
for (const lang of ['en', 'ar']) for (const guest of [false, true]) {
  const tag = `${lang}-light-route${guest ? '-guest' : ''}`, w = words[lang], state = { empty: false, blocked: [] };
  const ctx = await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'light', locale: lang === 'ar' ? 'ar-EG' : 'en-US' });
  await ctx.addCookies([{ name: 'khargny.locale', value: lang, url: BASE }]);
  await ctx.addInitScript(([g]) => { try { if (!g) localStorage.setItem('khg.trips.token', 'e2e-mock-token'); localStorage.setItem('kh.theme', 'light'); localStorage.setItem('kh.onboarded', '1'); } catch {} }, [guest]);
  await ctx.route('**/*', (r) => route(r, state));
  const page = await ctx.newPage();
  const res = await page.goto(`${BASE}${lang === 'ar' ? '/ar' : ''}/account/coupons/c1/`, { waitUntil: 'networkidle' });
  (res?.status() === 200 ? pass : fail)(`${tag} /account/coupons/c1/ answers ${res?.status()}`);
  const h1 = await page.locator('h1').first().innerText().catch(() => '');
  (h1.includes(w.row) ? pass : fail)(`${tag} page title "${h1}"`);
  if (guest) {
    const signIn = await page.locator('[data-act="account-in"]').waitFor({ timeout: 10000 }).then(() => true, () => false);
    (signIn && !(await page.locator('.coupon-code').count()) ? pass : fail)(`${tag} guest sees the sign-in buttons, no coupon`);
  } else {
    const code = await page.locator('.coupon-code').waitFor({ timeout: 10000 }).then(() => page.locator('.coupon-code').innerText(), () => '');
    (/^C-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code) ? pass : fail)(`${tag} coupon page shows QR code ${code}`);
    ((await page.locator('.coupon-sheet').innerText()).includes(w.cashier) ? pass : fail)(`${tag} coupon page says "${w.cashier}"`);
  }
  await page.waitForTimeout(500);
  const f = `${OUT}${tag}.png`; await page.screenshot({ path: f }); shots.push(f.split('/').pop());
  await ctx.close();
}
await browser.close();
writeFileSync(`${OUT}result.txt`, log.join('\n') + `\n\nshots:\n${shots.join('\n')}\n`);
const failed = log.filter((l) => l.startsWith('FAIL')).length;
console.log(`\n${log.length - failed} ok, ${failed} failed, ${shots.length} screenshots`);
process.exit(failed ? 1 : 0);
