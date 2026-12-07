#!/usr/bin/env node
// QA audit of dist/ (spec §15). Exits 1 on any failure. `npm run check`
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { loadData, ROOT } from './lib/data.mjs';
import { prepare, search } from '../src/assets/js/search-core.js';
import { makeCtx } from './lib/components.mjs';

const dist = join(ROOT, 'dist');
if (!existsSync(dist)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}
const fails = [],
  warns = [];
const fail = (area, msg) => fails.push(`[${area}] ${msg}`);
const warn = (area, msg) => warns.push(`[${area}] ${msg}`);
const section = (t) => console.log(`\n── ${t}`);
const ok = (t) => console.log(`  ✔ ${t}`);
const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    e.isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};
const gz = (b) => gzipSync(b).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

/* ---------------------------------------------------------------- data */
section('Data integrity');
const { data, errors } = loadData();
errors.forEach((e) => fail('data', e));
const ctx = makeCtx(data);
const usedTargets = new Set(data.products.flatMap((p) => p.targets)),
  usedCrops = new Set(data.products.flatMap((p) => p.crops));
for (const t of data.taxonomy.targets)
  if (!usedTargets.has(t.slug)) warn('data', `orphan target "${t.slug}" (no product uses it)`);
for (const c of data.taxonomy.crops)
  if (!usedCrops.has(c.slug)) warn('data', `orphan crop "${c.slug}" (no product uses it)`);
for (const [slug, c] of Object.entries(data.crops.crops))
  for (const g of c.groups)
    for (const pr of g.problems) {
      if (
        !data.products.some((p) =>
          (p.uses?.length ? p.uses : [{ crops: p.crops, targets: p.targets }]).some(
            (u) => u.targets.includes(pr.target) && u.crops.some((cr) => ctx.crops.get(cr).group === slug),
          ),
        )
      )
        fail('data', `crop page "${slug}" lists problem "${pr.target}" with no products`);
    }
if (!errors.length)
  ok(
    `${data.products.length} products, ${data.news.length} news items, ${data.dealers.length} dealer(s) valid against schemas`,
  );

/* ---------------------------------------------------------------- pages */
const files = walk(dist).filter((f) => f.endsWith('.html'));
const rel = (f) => '/' + f.slice(dist.length + 1);
const urlOf = (f) => {
  const r = rel(f);
  return r === '/index.html' ? '/' : r.endsWith('/index.html') ? r.slice(0, -10) : r;
};
const pages = files.map((f) => ({ f, url: urlOf(f), html: readFileSync(f, 'utf8') }));
const pageSet = new Set(pages.map((p) => p.url));
const txt = (h) =>
  h
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const one = (h, re) => (h.match(re) || [])[1];
const unesc = (s) =>
  (s || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'");

section('SEO, structure and accessibility basics');
const titles = new Map(),
  descs = new Map();
let nIndexable = 0;
const idsByPage = new Map();
for (const p of pages) {
  const h = p.html,
    noindex = /<meta name="robots" content="noindex/.test(h);
  idsByPage.set(p.url, new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  if (!/<html lang="en-UG"/.test(h)) fail('html', `${p.url}: missing lang="en-UG"`);
  const title = unesc(one(h, /<title>([\s\S]*?)<\/title>/)),
    desc = unesc(one(h, /<meta name="description" content="([^"]*)"/));
  if (!title) fail('seo', `${p.url}: no <title>`);
  else if (title.length > 60) fail('seo', `${p.url}: title is ${title.length} chars (max 60): ${title}`);
  if (!desc) fail('seo', `${p.url}: no meta description`);
  else if (!noindex && (desc.length < 120 || desc.length > 155))
    fail('seo', `${p.url}: description is ${desc.length} chars (120–155): ${desc}`);
  if (!noindex) {
    nIndexable++;
    (titles.get(title) || titles.set(title, []).get(title)).push(p.url);
    (descs.get(desc) || descs.set(desc, []).get(desc)).push(p.url);
  }
  const h1 = (h.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) fail('html', `${p.url}: ${h1} h1 elements (need exactly 1)`);
  let prev = 0;
  for (const m of h.matchAll(/<h([1-6])[\s>]/g)) {
    const l = Number(m[1]);
    if (prev && l > prev + 1) {
      fail('a11y', `${p.url}: heading level jumps from h${prev} to h${l}`);
      break;
    }
    prev = l;
  }
  for (const m of h.matchAll(/<img\b[^>]*>/g)) {
    if (!/\balt="/.test(m[0])) fail('a11y', `${p.url}: <img> without alt: ${m[0].slice(0, 80)}`);
    if (!/\bwidth="/.test(m[0]) || !/\bheight="/.test(m[0])) fail('perf', `${p.url}: <img> without width/height`);
  }
  const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dupe = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dupe) fail('html', `${p.url}: duplicate id "${dupe}"`);
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(m[1]);
    } catch {
      fail('seo', `${p.url}: invalid JSON-LD`);
    }
  }
  if (!/"@type":"LocalBusiness"/.test(h)) fail('seo', `${p.url}: missing LocalBusiness JSON-LD`);
  if (p.url !== '/' && !/\.html$/.test(p.url) && !noindex && !/"BreadcrumbList"/.test(h))
    fail('seo', `${p.url}: missing BreadcrumbList`);
  for (const m of h.matchAll(/<label[^>]*>[\s\S]*?<\/label>/g)) void m;
  for (const m of h.matchAll(/<input\b(?![^>]*type="(?:hidden|checkbox|radio|submit)")[^>]*\bid="([^"]+)"/g)) {
    if (!new RegExp(`for="${m[1]}"`).test(h) && !new RegExp(`id="${m[1]}"[^>]*aria-label`).test(h))
      warn('a11y', `${p.url}: input #${m[1]} has no <label for>`);
  }
  if (
    /\/products\/[a-z0-9-]+\/$/.test(p.url) &&
    !/^\/products\/(fungicides|herbicides|insecticides|fertilizers|seeds|biologicals-seed-treatment|equipment)\/$/.test(
      p.url,
    )
  ) {
    if (/"offers"|"aggregateRating"|"review"/.test(h))
      fail('seo', `${p.url}: Product JSON-LD contains offers/aggregateRating/review`);
    if (!/"@type":"Product"/.test(h)) fail('seo', `${p.url}: missing Product JSON-LD`);
  }
}
for (const [t, urls] of titles) if (urls.length > 1) fail('seo', `duplicate title "${t}": ${urls.join(', ')}`);
for (const urls of descs.values()) if (urls.length > 1) fail('seo', `duplicate description on ${urls.join(', ')}`);
ok(
  `${pages.length} pages checked (${nIndexable} indexable): titles, descriptions, h1, heading order, alt, ids, JSON-LD`,
);
for (const url of ['/styleguide.html', '/order/', '/thanks/', '/offline.html', '/404.html']) {
  const p = pages.find((x) => x.url === url);
  if (!p || !/content="noindex/.test(p.html)) fail('seo', `${url} must be noindex`);
}
const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
for (const url of ['/styleguide.html', '/order/', '/thanks/', '/404.html'])
  if (sitemap.includes(`<loc>https://www.uccl.co.ug${url}</loc>`)) fail('seo', `sitemap contains noindex page ${url}`);
if (!/lastmod/.test(sitemap) || !/Sitemap:/.test(readFileSync(join(dist, 'robots.txt'), 'utf8')))
  fail('seo', 'sitemap lastmod / robots Sitemap line missing');

/* ---------------------------------------------------------------- links */
section('Internal links, fragments, documents, sprite icons');
const assets = new Set(walk(dist).map((f) => rel(f)));
let linkCount = 0;
for (const p of pages) {
  for (const m of p.html.matchAll(/\b(?:href|src|action)="([^"]+)"/g)) {
    const u = m[1];
    if (/^(https?:|mailto:|tel:|data:|\/\/|javascript:)/.test(u)) continue;
    if (u.startsWith('#')) {
      linkCount++;
      if (!idsByPage.get(p.url).has(u.slice(1))) fail('links', `${p.url}: fragment ${u} has no matching id`);
      continue;
    }
    if (!u.startsWith('/')) {
      fail('links', `${p.url}: relative URL ${u}`);
      continue;
    }
    linkCount++;
    const [path, frag] = [u.split('#')[0].split('?')[0], u.split('#')[1]];
    const target = pageSet.has(path) || pageSet.has(path + '/') ? (pageSet.has(path) ? path : path + '/') : null;
    if (
      !target &&
      !assets.has(path) &&
      !['/sw.js', '/manifest.webmanifest', '/sitemap.xml', '/robots.txt'].includes(path)
    )
      fail('links', `${p.url}: broken link ${u}`);
    if (target && frag && !idsByPage.get(target).has(frag)) fail('links', `${p.url}: ${u} → no #${frag} on ${target}`);
  }
  for (const m of p.html.matchAll(/\bsrcset="([^"]+)"/g))
    for (const cand of m[1].split(',')) {
      const u = cand.trim().split(/\s+/)[0];
      linkCount++;
      if (!assets.has(u)) fail('links', `${p.url}: srcset image ${u} not found`);
    }
  const sprite = new Set([...p.html.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));
  for (const m of p.html.matchAll(/<use href="#([^"]+)"/g))
    if (!sprite.has(m[1])) fail('links', `${p.url}: icon #${m[1]} not in sprite`);
}
ok(`${linkCount} internal references resolved`);
const dead = pages.flatMap((p) =>
  [...p.html.matchAll(/href="([^"]+\.pdf)"/g)].filter((m) => !assets.has(m[1])).map((m) => `${p.url}: ${m[1]}`),
);
dead.forEach((d) => fail('docs', `dead document link ${d}`));
ok(
  `0 dead label/SDS links (${data.products.filter((p) => p.documents.label || p.documents.sds).length} products have documents online; the rest show Request buttons)`,
);
for (const p of ctx.products) {
  const pg = pages.find((x) => x.url === p.url);
  if (!pg) {
    fail('pages', `no page for ${p.slug}`);
    continue;
  }
  if (p.pesticide && !pg.html.includes('Always read the label'))
    fail('safety', `${p.url}: missing mandatory safe-use statement`);
  if (!p.documents.label && !/data-enquiry="label"/.test(pg.html))
    fail('docs', `${p.url}: missing Request label action`);
  if (!p.documents.sds && !/data-enquiry="sds"/.test(pg.html)) fail('docs', `${p.url}: missing Request SDS action`);
  if (p.restricted && /wa\.me/.test(pg.html.split('id="enquire"')[0]))
    fail('safety', `${p.url}: restricted product exposes quick WhatsApp order`);
}

/* ---------------------------------------------------------------- content */
section('Content standards (CONTENT-01…06)');
const banned = [
  [/Zambia/i, 'Zambia'],
  [/Uganda Care Crop/i, 'Uganda Care Crop'],
  [/\bfrom from\b/i, 'from from'],
  [/\bnull\b/, 'null'],
  [/\bundefined\b/, 'undefined'],
  [/\bNaN\b/, 'NaN'],
  [/\[object /, '[object'],
  [
    /Herbicides\s*99\s*%|Fungicides\s*\d+\s*%|visitor counter|Total visitors/i,
    'market-share % block / visitor counter',
  ],
  [/foshiazole|Intigrity|Fromtier/i, 'uncorrected ingredient/brand typo'],
  [/TODO/, 'visible TODO'],
];
for (const p of pages) {
  const t = txt(p.html);
  for (const [re, label] of banned) if (re.test(t)) fail('content', `${p.url}: contains "${label}"`);
}
for (const p of pages) if (/\{\{|\}\}/.test(txt(p.html))) fail('content', `${p.url}: unrendered template token`);
ok('no banned strings in rendered text');
const bad = pages.filter((p) => /Uganda Crop Care Limited \(UCCL\)|Uganda Crop Care/.test(p.html) === false);
if (bad.length) fail('content', `pages without the company name: ${bad.map((b) => b.url).join(', ')}`);

/* ---------------------------------------------------------------- search + finder */
section('Search and finder acceptance tests (§15)');
const idxFile = readdirSync(join(dist, 'assets/data')).find((f) => f.startsWith('search-index.')),
  synFile = readdirSync(join(dist, 'assets/data')).find((f) => f.startsWith('synonyms.'));
const idx = prepare(
  JSON.parse(readFileSync(join(dist, 'assets/data', idxFile))),
  JSON.parse(readFileSync(join(dist, 'assets/data', synFile))),
);
const names = (q) => search(idx, q).map((r) => r.rec.n);
const must = (q, expected, { only = false } = {}) => {
  const got = names(q),
    low = got.map((g) => g.toLowerCase());
  const missing = expected.filter((e) => !low.includes(e.toLowerCase()));
  if (missing.length)
    fail('search', `"${q}" is missing ${missing.join(', ')} (got ${got.length}: ${got.slice(0, 8).join(', ')})`);
  else if (only && got.length !== expected.length)
    fail('search', `"${q}" returned ${got.length}, expected ${expected.length}: ${got.join(', ')}`);
  else ok(`"${q}" → ${got.length} result(s)${expected.length < 8 ? ': ' + got.slice(0, 8).join(', ') : ''}`);
};
must('rust', ['ALTO', 'BLYTON', 'DELAN', 'FOLICUR', 'ZANTARA']);
must('coffee', ['ALTO', 'BLYTON', 'DELAN', 'NATIVO', 'THIOVIT JET', 'Wuxal Boron']);
must('glyphosate', ['Roundup', 'Roundup Turbo', 'Glycel', 'Speed'], { only: true });
must('dk777', ['DEKALB DK 777']);
must('DK 777', ['DEKALB DK 777']);
must('dk-777', ['DEKALB DK 777']);
must('ridomil', ['RIDOMIL GOLD'], { only: true });
must('RIDOMIL GOLD', ['RIDOMIL GOLD']);
must('tuta', ['PROBENZOATE', 'CROPFIT']);
must('armyworm', ['PROBENZOATE', 'CROPFIT', 'UPHOLD SC', 'LAMBDACEL']);
must('cbd', ['BLYTON', 'DELAN', 'NATIVO']);
must('faw', ['PROBENZOATE', 'CROPFIT', 'UPHOLD SC', 'LAMBDACEL']);
must('weedkiller', ['Roundup', 'Basagran']);
must('roses botrytis', ['CHORUS', 'SCALA', 'SWITCH', 'PICATINA FLORA', 'TECTO', 'TELDOR']);
const lowQ = names('roses botrytis');
if (lowQ.includes('ALTO')) fail('search', '"roses botrytis" should not return ALTO');
if (names('zzzzqq').length) fail('search', 'nonsense query returned results');
if (JSON.stringify(names('Ridomil').slice(0, 1)) !== JSON.stringify(names('RIDOMIL').slice(0, 1)))
  fail('search', 'case sensitivity');
const pairsFor = (crop, target) =>
  ctx.products
    .filter((p) =>
      p.pairsSrc.some((u) => u.targets.includes(target) && u.crops.some((c) => ctx.crops.get(c).group === crop)),
    )
    .map((p) => p.name);
const finder = (crop, target, expected) => {
  const got = pairsFor(crop, target);
  const miss = expected.filter((e) => !got.includes(e));
  miss.length
    ? fail('finder', `${crop}+${target} missing ${miss}`)
    : ok(`finder ${crop} + ${target} → ${got.join(', ')}`);
};
finder('coffee', 'coffee-leaf-rust', ['ALTO', 'BLYTON', 'DELAN']);
finder('potatoes', 'late-blight', ['CONSENTO', 'INFINITO', 'ORVEGO', 'REVUS', 'RIDOMIL GOLD', 'ACROBAT']);
finder('flowers-roses', 'powdery-mildew', ['BELLIS', 'COLLIS', 'DAGONIS', 'IMPULSE', 'SOLVIT 175 EW', 'ORTIVA']);
finder('maize', 'fall-armyworm', ['PROBENZOATE', 'CROPFIT', 'UPHOLD SC', 'LAMBDACEL']);
const wrongTeldor = pairsFor('flowers-roses', 'powdery-mildew').includes('TELDOR');
if (wrongTeldor) fail('finder', 'TELDOR wrongly listed for flower powdery mildew (pairing lost)');
else ok('crop/target pairings are exact (TELDOR is not offered for flower powdery mildew)');

/* ---------------------------------------------------------------- redirects, headers */
section('Redirects and security headers');
const ht = readFileSync(join(dist, '.htaccess'), 'utf8');
for (const [from, to] of [
  ['about-us', '/about/'],
  ['contact-us', '/contact/'],
  ['fungicides', '/products/fungicides/'],
  ['herbicides', '/products/herbicides/'],
  ['insecticides', '/products/insecticides/'],
  ['foliar', '/products/fertilizers/'],
  ['other-products', '/products/biologicals-seed-treatment/'],
]) {
  if (!ht.includes(`RewriteRule ^${from}/?$ ${to} [R=301,L]`)) fail('redirects', `missing 301 ${from} → ${to}`);
  if (!pageSet.has(to)) fail('redirects', `redirect target ${to} does not exist`);
}
ok('7 legacy URLs map to 301s with existing targets');
for (const h of [
  'Content-Security-Policy',
  'X-Content-Type-Options',
  'Referrer-Policy',
  'Permissions-Policy',
  'X-Frame-Options',
])
  if (!ht.includes(`Header always set ${h}`)) fail('security', `.htaccess missing ${h}`);
if (/unsafe-inline|unsafe-eval/.test(ht.match(/script-src[^;]*/)?.[0] || ''))
  fail('security', 'CSP script-src allows unsafe-inline/eval');
if (!/Options -Indexes/.test(ht) || !/RewriteRule \^\(tools\|src/.test(ht))
  fail('security', 'directory listing / tools & src blocking missing');
if (!/RewriteCond %\{HTTPS\} !=on/.test(ht)) fail('security', 'HTTPS redirect missing');
const inlineHandlers = pages.filter((p) => /\son[a-z]+="/.test(p.html) || /\sstyle="/.test(p.html));
inlineHandlers.forEach((p) => fail('security', `${p.url}: inline event handler or style attribute (blocked by CSP)`));
const inlineScripts = pages.filter((p) =>
  /<script(?![^>]*(?:type="application\/(?:ld\+)?json"|src=))[^>]*>/.test(p.html),
);
inlineScripts.forEach((p) => fail('security', `${p.url}: executable inline script`));
ok('CSP has no unsafe-inline scripts; no inline handlers or style attributes in any page');

/* ---------------------------------------------------------------- performance */
section('Performance budgets (§13.1)');
const jsDir = join(dist, 'assets/js');
const jsFiles = new Map(readdirSync(jsDir).map((f) => [f.replace(/\.[0-9a-f]{8}\.js$/, '.js'), f]));
const jsCode = (n) => readFileSync(join(jsDir, jsFiles.get(n)), 'utf8');
const closure = (n, seen = new Set()) => {
  if (seen.has(n)) return seen;
  seen.add(n);
  for (const m of jsCode(n).matchAll(/\bfrom\s*['"]\.\/([\w.-]+?)\.[0-9a-f]{8}\.js['"]/g)) closure(m[1] + '.js', seen);
  return seen;
};
const featureOf = [
  ['data-finder', 'finder.js'],
  ['data-catalogue', 'catalogue.js'],
  ['data-order-page', 'orderpage.js'],
  ['<form class="form"', 'forms.js'],
  ['data-filter-list', 'filterlist.js'],
];
const pageBytes = (p) => {
  const css = (p.html.match(/href="(\/assets\/css\/app\.[^"]+)"/) || [])[1];
  const mods = closure('main.js');
  for (const [needle, mod] of featureOf) if (p.html.includes(needle)) closure(mod, mods);
  const js = [...mods].reduce((n, m) => n + gz(readFileSync(join(jsDir, jsFiles.get(m)))), 0);
  const imgs = [
    ...new Set(
      [...p.html.matchAll(/<img[^>]*\bsrc="([^"]+)"[^>]*>/g)]
        .filter((m) => !/loading="lazy"/.test(m[0]))
        .map((m) => m[1]),
    ),
  ];
  const imgB = imgs.reduce((n, i) => n + (existsSync(join(dist, i)) ? statSync(join(dist, i)).size : 0), 0);
  const webp = existsSync(join(dist, 'assets/img/brand/uccl-emblem.webp'))
    ? statSync(join(dist, 'assets/img/brand/uccl-emblem.webp')).size
    : 0;
  // Product photos: worst case is the largest srcset candidate of each eager photo
  const photoB = [...p.html.matchAll(/<img[^>]*\bsrcset="([^"]+)"[^>]*>/g)]
    .filter((m) => !/loading="lazy"/.test(m[0]))
    .reduce(
      (n, m) =>
        n +
        Math.max(
          0,
          ...m[1].split(',').map((c) => {
            const f = join(dist, c.trim().split(/\s+/)[0]);
            return existsSync(f) ? statSync(f).size : 0;
          }),
        ),
      0,
    );
  const cssB = css ? gz(readFileSync(join(dist, css))) : 0;
  const crit = (p.html.match(/<style>([\s\S]*?)<\/style>/) || [])[1];
  return {
    html: gz(p.html),
    css: cssB,
    critical: crit ? gz(crit) : 0,
    js,
    img: (imgB ? webp : 0) + photoB,
    mods: mods.size,
    total: gz(p.html) + cssB + js + (imgB ? webp : 0) + photoB,
  };
};
const sample = [
  ['/', 600],
  ['/products/', 600],
  ['/products/blyton/', 350],
  ['/products/dekalb-dk-8031/', 350],
  ['/crops/maize/', 600],
  ['/order/', 600],
];
for (const [u, budget] of sample) {
  const p = pages.find((x) => x.url === u);
  const b = pageBytes(p);
  const line = `${u.padEnd(20)} total ${kb(b.total)} (html ${kb(b.html)}, css ${kb(b.css)}, js ${kb(b.js)} in ${b.mods} modules, img ${kb(b.img)})`;
  if (b.total > budget * 1024) fail('perf', `${u} transfer ${kb(b.total)} exceeds ${budget} KB`);
  else ok(`${line} ≤ ${budget} KB`);
  if (b.js > 50 * 1024) fail('perf', `${u} JS ${kb(b.js)} > 50 KB gzip`);
  if (b.css > 30 * 1024) fail('perf', `${u} CSS ${kb(b.css)} > 30 KB gzip`);
}
const fonts = walk(dist).filter((f) => /\.(woff2?|ttf|otf)$/.test(f));
fonts.length > 2
  ? fail('perf', `${fonts.length} font files (max 2)`)
  : ok(`${fonts.length} web fonts (system font stack)`);
const home = pages.find((x) => x.url === '/');
if (!/<style>/.test(home.html)) fail('perf', 'Home has no inlined critical CSS');
else ok(`Home inlines critical CSS (${kb(pageBytes(home).critical)} gzip)`);
const imgNoDims = pages.flatMap((p) => [...p.html.matchAll(/<img[^>]*>/g)].filter((m) => !/width=/.test(m[0])));
if (imgNoDims.length) fail('perf', 'images without dimensions');

/* ---------------------------------------------------------------- contrast */
section('Colour contrast (WCAG AA) for token pairs in use');
const tokens = readFileSync(join(ROOT, 'src/assets/css/tokens.css'), 'utf8');
const T = Object.fromEntries([...tokens.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const pairs = [
  ['ink on white', T['color-ink'], '#ffffff', 4.5],
  ['ink on surface-alt', T['color-ink'], T['color-surface-alt'] || '#f4f8f3', 4.5],
  ['ink-muted on white', T['color-ink-muted'], '#ffffff', 4.5],
  ['ink-muted on surface-alt', T['color-ink-muted'], '#f4f8f3', 4.5],
  ['white on primary-700 (buttons)', '#ffffff', T['color-primary-700'], 4.5],
  ['white on primary-900', '#ffffff', T['color-primary-900'], 4.5],
  ['primary-700 on white (links)', T['color-primary-700'], '#ffffff', 4.5],
  ['primary-700 on tint', T['color-primary-700'], '#e8f3ec', 4.5],
  ['primary-900 on accent-400 (gold CTA)', T['color-primary-900'], T['color-accent-400'], 4.5],
  ['primary-900 on tint (secondary btn)', T['color-primary-900'], '#e8f3ec', 4.5],
  ['white on whatsapp', '#ffffff', T['color-whatsapp'], 4.5],
  ['white on danger', '#ffffff', T['color-danger'], 4.5],
  ['danger on white', T['color-danger'], '#ffffff', 4.5],
  ['white on warning (signal word)', '#ffffff', T['color-warning'], 4.5],
  ['warning on white', T['color-warning'], '#ffffff', 4.5],
  ['white on success', '#ffffff', T['color-success'], 4.5],
  ['info on white', T['color-info'], '#ffffff', 4.5],
  ['#d6e8d0 on primary-900 (footer/dark text)', '#d6e8d0', T['color-primary-900'], 4.5],
  ['accent-400 on primary-900 (focus/links on dark)', T['color-accent-400'], T['color-primary-900'], 4.5],
  ['focus ring on white (UI 3:1)', T['color-focus'], '#ffffff', 3],
  ['primary-500 on white (large/UI only)', T['color-primary-500'], '#ffffff', 3],
  ['form border on white (UI 3:1)', T['color-ui-border'], '#ffffff', 3],
];
for (const [name, fg, bg, min] of pairs) {
  const r = ratio(fg, bg);
  r < min ? fail('contrast', `${name}: ${r.toFixed(2)}:1 < ${min}:1`) : ok(`${name}: ${r.toFixed(1)}:1`);
}

/* ---------------------------------------------------------------- audit trace */
section('Audit traceability (AUD-01…13)');
const A = [
  [
    'AUD-01',
    'Search and filters on the catalogue',
    /data-catalogue/.test(pages.find((p) => p.url === '/products/').html) &&
      /name="crop"/.test(pages.find((p) => p.url === '/products/').html),
  ],
  [
    'AUD-02',
    'Every product has a working Download or Request action for label and SDS',
    ctx.products.every((p) => {
      const h = pages.find((x) => x.url === p.url).html;
      return (
        (p.documents.label ? h.includes(p.documents.label) : /data-enquiry="label"/.test(h)) &&
        (p.documents.sds ? h.includes(p.documents.sds) : /data-enquiry="sds"/.test(h))
      );
    }),
  ],
  [
    'AUD-03',
    'Contact form exists',
    /<form[^>]*data-form="contact"/.test(pages.find((p) => p.url === '/contact/').html),
  ],
  [
    'AUD-04',
    'One H1 and a unique meta description per page',
    fails.every((f) => !/\[seo\].*description|\[html\].*h1/.test(f)),
  ],
  [
    'AUD-05',
    'Enquiry, quote and order paths on every product',
    ctx.products.every((p) => {
      const h = pages.find((x) => x.url === p.url).html;
      return h.includes('id="enquire"') && (p.restricted || (h.includes('data-add=') && h.includes('wa.me')));
    }),
  ],
  [
    'AUD-06',
    'Fertilizers cover foliar, water-soluble, field & greenhouse',
    ['foliar', 'water-soluble', 'field-greenhouse'].every((s) =>
      pages.find((p) => p.url === '/products/fertilizers/').html.includes(`id="${s}"`),
    ),
  ],
  [
    'AUD-07',
    'Header sticky without overlapping tables (scroll-padding-top, in-container sticky thead)',
    /scroll-padding-block-start/.test(readFileSync(join(ROOT, 'src/assets/css/base.css'), 'utf8')) &&
      /\.table-wrap thead th\{position:sticky/.test(
        readFileSync(
          join(
            dist,
            'assets/css',
            readdirSync(join(dist, 'assets/css')).find((f) => f.startsWith('app.')),
          ),
          'utf8',
        ),
      ),
  ],
  ['AUD-08', 'Unexplained percentage figures removed', fails.every((f) => !/market-share/.test(f))],
  ['AUD-09', 'No typos from the audit', fails.every((f) => !/typo|from from|Uganda Care Crop/.test(f))],
  [
    'AUD-10',
    'No embedded Twitter/Facebook widgets; plain follow links',
    pages.every((p) => !/platform\.twitter|connect\.facebook|facebook\.com\/plugins/.test(p.html)),
  ],
  ['AUD-11', 'No image lacks alt text', fails.every((f) => !/<img> without alt/.test(f))],
  [
    'AUD-12',
    'Training, visits and advice are bookable',
    /data-form="booking"/.test(pages.find((p) => p.url === '/services/').html),
  ],
  ['AUD-13', 'No reference to other countries in metadata', pages.every((p) => !/Zambia/i.test(p.html))],
];
for (const [id, what, pass] of A) {
  pass ? ok(`${id} ${what}`) : fail('audit', `${id} not resolved: ${what}`);
}

/* ---------------------------------------------------------------- summary */
console.log('\n' + '─'.repeat(60));
if (warns.length) {
  console.log(`\n${warns.length} warning(s):`);
  warns.slice(0, 25).forEach((w) => console.log('  ! ' + w));
  if (warns.length > 25) console.log(`  … and ${warns.length - 25} more`);
}
if (fails.length) {
  console.error(`\n✖ ${fails.length} failure(s):`);
  fails.slice(0, 60).forEach((f) => console.error('  - ' + f));
  if (fails.length > 60) console.error(`  … and ${fails.length - 60} more`);
  process.exit(1);
}
console.log('\n✔ All checks passed.');
