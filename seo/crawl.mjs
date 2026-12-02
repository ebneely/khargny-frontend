// Crawl every sitemap URL of a running build and write the proof table (row 214, S9-S16).
// node seo/crawl.mjs <origin, default http://127.0.0.1:3166> <out.md>
// Read-only: GET only, 3 requests at a time, a failed page is retried (the public API throttles one laptop).
import { writeFileSync } from 'node:fs';

const origin = (process.argv[2] || 'http://127.0.0.1:3166').replace(/\/$/, '');
const out = process.argv[3] || 'seo/crawl.md';
const PUBLIC = 'https://www.5argny.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const local = (url) => url.replace(PUBLIC, origin);

async function get(url, tries = 4) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(local(url), { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (seo-crawl)' } });
      const body = await res.text();
      if (res.status === 200 || i === tries - 1) return { status: res.status, body, headers: res.headers };
      last = res.status;
    } catch (error) {
      last = String(error);
      if (i === tries - 1) return { status: 0, body: '', headers: new Headers(), error: last };
    }
    await sleep(1500 * (i + 1));
  }
  return { status: 0, body: '', headers: new Headers(), error: String(last) };
}

const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const index = await get(`${PUBLIC}/sitemap.xml`);
if (index.status !== 200) throw new Error(`sitemap index ${index.status}`);
const children = locs(index.body);
const urls = [];
const byFile = {};
for (const child of children) {
  const res = await get(child);
  if (res.status !== 200) throw new Error(`${child} ${res.status}`);
  const found = locs(res.body).filter((u) => !child.includes('/images-') || true);
  // image sitemaps repeat the place URLs: count a page once
  byFile[child.replace(PUBLIC, '')] = found.length;
  if (!child.includes('/images-')) urls.push(...found);
}
const pages = [...new Set(urls)];

const rows = [];
let next = 0;
async function worker() {
  for (;;) {
    const i = next++;
    if (i >= pages.length) return;
    const url = pages[i];
    const res = await get(url);
    const html = res.body;
    const h1 = (html.match(/<h1[\s>]/g) || []).length;
    const canon = html.match(/<link[^>]+rel="canonical"[^>]*>/)?.[0].match(/href="([^"]+)"/)?.[1] ?? '';
    const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '');
    const desc = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '');
    const robots = html.match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? '';
    rows.push({ url, status: res.status, h1, canon, self: canon === url, title, desc, robots, noindex: /noindex/.test(robots) || /noindex/.test(res.headers.get('x-robots-tag') || '') });
  }
}
await Promise.all([worker(), worker(), worker()]);
rows.sort((a, b) => a.url.localeCompare(b.url));

const lang = (u) => (u.startsWith(`${PUBLIC}/ar/`) || u === `${PUBLIC}/ar/` ? 'ar' : 'en');
const dupes = (key) => {
  const seen = new Map();
  for (const r of rows) {
    const k = `${lang(r.url)}|${r[key]}`;
    seen.set(k, [...(seen.get(k) ?? []), r.url]);
  }
  return [...seen.entries()].filter(([, v]) => v.length > 1);
};
const bad = rows.filter((r) => r.status !== 200 || r.h1 !== 1 || !r.self || r.noindex || !r.title || r.title.length > 60 || !r.desc || r.desc.length > 155);
const md = [];
md.push(`# Crawl ${new Date().toISOString().slice(0, 10)}: sitemap URLs of the r66-seo production build`);
md.push('');
md.push(`Origin crawled: ${origin} (a local \`next build && next start\` of branch r66-seo, reading the live public API, GET only). Sitemap files: ${Object.entries(byFile).map(([k, v]) => `${k} ${v}`).join(', ')}.`);
md.push('');
md.push(`- URLs crawled: **${rows.length}**; status 200: **${rows.filter((r) => r.status === 200).length}**; exactly one H1: **${rows.filter((r) => r.h1 === 1).length}**; self-canonical: **${rows.filter((r) => r.self).length}**; indexable (no noindex): **${rows.filter((r) => !r.noindex).length}**`);
md.push(`- Titles: unique **${new Set(rows.map((r) => `${lang(r.url)}|${r.title}`)).size}** of ${rows.length}; longest ${Math.max(...rows.map((r) => r.title.length))} (limit 60); duplicates: ${dupes('title').length}`);
md.push(`- Descriptions: unique **${new Set(rows.map((r) => `${lang(r.url)}|${r.desc}`)).size}** of ${rows.length}; longest ${Math.max(...rows.map((r) => r.desc.length))} (limit 155); shortest ${Math.min(...rows.map((r) => r.desc.length))}; duplicates: ${dupes('desc').length}`);
md.push(`- Pages failing any check: **${bad.length}**`);
for (const [k, v] of dupes('title')) md.push(`  - duplicate title ${k}: ${v.join(' , ')}`);
for (const [k, v] of dupes('desc')) md.push(`  - duplicate description ${k.slice(0, 80)}...: ${v.join(' , ')}`);
for (const r of bad) md.push(`  - FAIL ${r.url}: status ${r.status}, h1 ${r.h1}, self-canonical ${r.self}, noindex ${r.noindex}, title ${r.title.length}, description ${r.desc.length}`);
md.push('');
md.push('| URL | status | H1 | self-canonical | title (chars) | description (chars) | title |');
md.push('|---|---|---|---|---|---|---|');
for (const r of rows) md.push(`| ${r.url.replace(PUBLIC, '')} | ${r.status} | ${r.h1} | ${r.self ? 'yes' : 'NO'} | ${r.title.length} | ${r.desc.length} | ${r.title.replace(/\|/g, '/')} |`);
writeFileSync(out, `${md.join('\n')}\n`);
console.log(md.slice(0, 12).join('\n'));
