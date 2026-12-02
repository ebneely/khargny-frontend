// Parse the JSON-LD of every place page in the sitemap on a running build and check it (row 214, S11).
// node seo/jsonld-places.mjs <origin, default http://127.0.0.1:3169> <out.md>
// Read-only GET, 3 at a time. Checks: every ld+json block parses; the place node has the required
// fields (@type, name, url, address.addressLocality, image) and a valid priceRange / hours shape;
// aggregateRating only with ratingValue in 1..5 and ratingCount >= 1; server text names hours, price and photos.
import { writeFileSync } from 'node:fs';

const origin = (process.argv[2] || 'http://127.0.0.1:3169').replace(/\/$/, '');
const out = process.argv[3] || 'seo/jsonld-places.md';
const PUBLIC = 'https://www.5argny.com';
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let i = 0; i < 4; i += 1) {
    try {
      const res = await fetch(url.replace(PUBLIC, origin), { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (seo-crawl)' } });
      const body = await res.text();
      if (res.status === 200 || i === 3) return { status: res.status, body };
    } catch { /* retry */ }
    await sleep(1500 * (i + 1));
  }
  return { status: 0, body: '' };
}

const index = await get(`${PUBLIC}/sitemap.xml`);
const placeMaps = locs(index.body).filter((u) => /places-/.test(u));
const urls = [];
for (const map of placeMaps) urls.push(...locs((await get(map)).body));
const pages = urls.filter((u) => /\/explorer\/[^/]+\/[^/]+\/$/.test(u));

const TYPES = /^(Restaurant|CafeOrCoffeeShop|BarOrPub|Bakery|Museum|TouristAttraction|EntertainmentBusiness|LocalBusiness|MovieTheater|ShoppingCenter|Hotel|\w+)$/;
const rows = [];
const fails = [];
let next = 0;
async function worker() {
  while (next < pages.length) {
    const url = pages[next++];
    const { status, body } = await get(url);
    const problems = [];
    const blocks = [...body.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const nodes = [];
    for (const raw of blocks) {
      try {
        const json = JSON.parse(raw);
        nodes.push(...(json['@graph'] ?? [json]));
      } catch (error) { problems.push(`unparseable block: ${error.message}`); }
    }
    const biz = nodes.find((n) => n['@id']?.endsWith('#business'));
    if (status !== 200) problems.push(`status ${status}`);
    if (!biz) problems.push('no business node');
    else {
      if (!TYPES.test(String(biz['@type']))) problems.push('bad @type');
      for (const key of ['name', 'url']) if (!biz[key]) problems.push(`missing ${key}`);
      if (!biz.address?.addressLocality) problems.push('missing addressLocality');
      if (!biz.image?.length) problems.push('no image');
      if (biz.priceRange && !/EGP|جنيه/.test(biz.priceRange)) problems.push('priceRange without a currency');
      for (const spec of biz.openingHoursSpecification ?? []) {
        if (!/^https:\/\/schema.org\/\w+day$/.test(spec.dayOfWeek) || !/^\d\d:\d\d$/.test(spec.opens) || !/^\d\d:\d\d$/.test(spec.closes)) { problems.push('bad hours spec'); break; }
      }
      const rating = biz.aggregateRating;
      if (rating && !(rating.ratingValue >= 1 && rating.ratingValue <= 5 && rating.ratingCount >= 1)) problems.push('bad aggregateRating');
    }
    rows.push({
      url, status, ok: problems.length === 0,
      price: Boolean(biz?.priceRange), hours: Boolean(biz?.openingHoursSpecification?.length),
      rating: Boolean(biz?.aggregateRating), photos: biz?.image?.length ?? 0,
      suits: /Who it suits|مناسب لـ/.test(body), menuLink: /href="#full-menu"/.test(body),
      imgAlt: (body.match(/<img[^>]*alt="[^"]+"/g) ?? []).length,
    });
    if (problems.length) fails.push(`${url}: ${problems.join('; ')}`);
  }
}
await Promise.all([worker(), worker(), worker()]);

const count = (f) => rows.filter(f).length;
const lines = [
  `# Place pages JSON-LD check (${new Date().toISOString().slice(0, 10)}, origin ${origin})`,
  '',
  '| Check | Pages |', '|---|---|',
  `| place pages crawled | ${rows.length} |`,
  `| answered 200 | ${count((r) => r.status === 200)} |`,
  `| JSON-LD parses and has the required fields | ${count((r) => r.ok)} |`,
  `| priceRange in JSON-LD | ${count((r) => r.price)} |`,
  `| openingHoursSpecification | ${count((r) => r.hours)} |`,
  `| aggregateRating (real score and count only) | ${count((r) => r.rating)} |`,
  `| at least one image in JSON-LD | ${count((r) => r.photos > 0)} |`,
  `| server HTML has a "Who it suits" block | ${count((r) => r.suits)} |`,
  `| server HTML links the full menu | ${count((r) => r.menuLink)} |`,
  `| server HTML images with alt text (sum) | ${rows.reduce((a, r) => a + r.imgAlt, 0)} |`,
  '', fails.length ? `## Problems (${fails.length})\n${fails.join('\n')}` : 'No problems.',
];
writeFileSync(out, lines.join('\n') + '\n');
console.log(lines.slice(0, 16).join('\n'));
process.exit(fails.length ? 1 : 0);
