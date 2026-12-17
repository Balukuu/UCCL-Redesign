#!/usr/bin/env node
// Zero-dependency static site build (Node >= 20). `npm run build` → dist/
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { loadData, ROOT, SRC } from './lib/data.mjs';
import { makeRenderer } from './lib/template.mjs';
import { minifyCSS, minifyJS, minifyHTML } from './lib/minify.mjs';
import { esc, hash, sri, waLink, fit, formatBytes } from './lib/util.mjs';
import * as C from './lib/components.mjs';

const t0 = Date.now();
const OUT = join(ROOT, 'dist');
const { data, errors } = loadData();
if (errors.length) {
  console.error(`\n✖ Data validation failed (${errors.length}):\n` + errors.map((e) => '  - ' + e).join('\n') + '\n');
  process.exit(1);
}
const ctx = C.makeCtx(data);
const { site, tax, products, bySlug } = ctx;
const BASE_PATH = (process.env.BASE_PATH || '').replace(/\/$/, '');
const BASE = (process.env.SITE_URL || site.url).replace(/\/$/, '');
const TODAY = new Date().toISOString().slice(0, 10);
const cfg = { ...site.config, ...(process.env.FORM_ENDPOINT ? { FORM_ENDPOINT: process.env.FORM_ENDPOINT } : {}) };
const { render, readInc } = makeRenderer(SRC);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const write = (rel, content) => {
  const f = join(OUT, rel);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, content);
};
const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    e.isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};

/* ================================================================== assets */
// ---- CSS
const cssDir = join(SRC, 'assets/css');
const cssOrder = [
  'layers.css',
  'tokens.css',
  'reset.css',
  'base.css',
  'layout.css',
  'utilities.css',
  'components/button.css',
  'components/badge.css',
  'components/header.css',
  'components/sheet.css',
  'components/hero.css',
  'components/card.css',
  'components/product.css',
  'components/catalogue.css',
  'components/form.css',
  'components/section.css',
  'components/motion.css',
];
const CRITICAL = new Set([
  'layers.css',
  'tokens.css',
  'reset.css',
  'base.css',
  'layout.css',
  'utilities.css',
  'components/button.css',
  'components/badge.css',
  'components/header.css',
  'components/hero.css',
  'components/form.css',
  'components/motion.css',
]);
for (const f of walk(join(cssDir, 'components')).map((p) => relative(cssDir, p).replace(/\\/g, '/')))
  if (!cssOrder.includes(f)) throw new Error(`CSS file ${f} is not listed in tools/build.mjs cssOrder`);
const cssFiles = cssOrder.map((f) => [f, readFileSync(join(cssDir, f), 'utf8')]);
const spriteCss =
  '@layer components{.sprite{position:absolute;inline-size:0;block-size:0;overflow:hidden}.nav-fallback{padding-block:.5rem}.nav-fallback ul{display:flex;flex-wrap:wrap;gap:.5rem 1rem;list-style:none;padding:0}}';
const appCss = minifyCSS(cssFiles.map(([, c]) => c).join('\n') + spriteCss);
const criticalCss = minifyCSS(
  cssFiles
    .filter(([f]) => CRITICAL.has(f))
    .map(([, c]) => c)
    .join('\n') + spriteCss,
);
const cssName = `app.${hash(appCss)}.css`;
write(`assets/css/${cssName}`, appCss);
const noJsName = `nojs.${hash(readFileSync(join(cssDir, 'nojs.css')))}.css`;
write(`assets/css/${noJsName}`, minifyCSS(readFileSync(join(cssDir, 'nojs.css'), 'utf8')));
const criticalHash = sri(criticalCss);

// ---- JS: dependency-ordered content hashing so long-lived caching is safe
const jsDir = join(SRC, 'assets/js');
const mods = new Map(
  readdirSync(jsDir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => [f, readFileSync(join(jsDir, f), 'utf8')]),
);
mods.set('strings.js', `export const S = ${JSON.stringify(data.strings)};\n`);
const jsOut = new Map(),
  deps = new Map(),
  visiting = new Set();
const IMPORT_RE = /(\bfrom\s+['"])\.\/([\w.-]+\.js)(['"])/g,
  DYN_RE = /(\bimport\(\s*['"])\.\/([\w.-]+\.js)(['"]\s*\))/g;
function buildModule(name) {
  if (jsOut.has(name)) return jsOut.get(name);
  if (visiting.has(name)) throw new Error(`Circular import involving ${name}`);
  if (!mods.has(name)) throw new Error(`Import of missing module ${name}`);
  visiting.add(name);
  const d = { static: [], dynamic: [] };
  let code = mods.get(name);
  code = code.replace(IMPORT_RE, (m, a, dep, c) => {
    d.static.push(dep);
    return `${a}./${buildModule(dep)}${c}`;
  });
  code = code.replace(DYN_RE, (m, a, dep, c) => {
    d.dynamic.push(dep);
    return `${a}./${buildModule(dep)}${c}`;
  });
  code = minifyJS(code);
  const fname = name.replace(/\.js$/, `.${hash(code)}.js`);
  jsOut.set(name, fname);
  deps.set(name, d);
  write(`assets/js/${fname}`, code);
  visiting.delete(name);
  return fname;
}
for (const name of mods.keys()) buildModule(name);
const asset = {
  css: `/assets/css/${cssName}`,
  nojs: `/assets/css/${noJsName}`,
  main: `/assets/js/${jsOut.get('main.js')}`,
};
const staticClosure = (name, seen = new Set()) => {
  if (seen.has(name)) return seen;
  seen.add(name);
  deps.get(name).static.forEach((d) => staticClosure(d, seen));
  return seen;
};

// ---- Static assets copied as-is
for (const dir of ['img', 'docs', 'vendor', 'fonts'])
  if (existsSync(join(SRC, 'assets', dir)))
    cpSync(join(SRC, 'assets', dir), join(OUT, 'assets', dir), { recursive: true });

// ---- Data files the browser needs
const searchIndex = products.map((p) => ({
  s: p.slug,
  n: p.name,
  c: p.typeLabel,
  g: p.sub ? p.sub.label : '',
  b: p.brand || '',
  a: p.active_ingredients.map((a) => a.name).join(' '),
  k: [...p.cropLabels, ...p.cropGroups.map((g) => (ctx.pages.get(g) || {}).label || '')].join(' '),
  t: p.targetLabels.join(' '),
  d: p.summary,
  ...(p.featured ? { f: 1 } : {}),
}));
const idxJson = JSON.stringify(searchIndex),
  synJson = JSON.stringify(data.synonyms);
const idxName = `search-index.${hash(idxJson)}.json`,
  synName = `synonyms.${hash(synJson)}.json`;
write(`assets/data/${idxName}`, idxJson);
write(`assets/data/${synName}`, synJson);

/* ================================================================== shared HTML pieces */
const { use } = C;
const sortName = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' });
const alpha = [...products].sort(sortName);
const countByCat = Object.fromEntries(
  tax.categories.map((c) => [c.id, products.filter((p) => p.category === c.id).length]),
);
const productsOn = (slug, target) =>
  products.filter((p) =>
    p.pairsSrc.some((u) => u.targets.includes(target) && u.crops.some((c) => ctx.crops.get(c).group === slug)),
  );
const productsForCrop = (slug) => products.filter((p) => p.cropGroups.includes(slug));
const cropCounts = new Map(tax.crop_pages.map((c) => [c.slug, productsForCrop(c.slug).length]));
const newsSorted = [...data.news].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
const navItems = [
  ['Products', '/products/'],
  ['Crops', '/crops/'],
  ['Safety & labels', '/safety/'],
  ['Services', '/services/'],
  ['Dealers', '/dealers/'],
  ['About', '/about/'],
  ['Contact', '/contact/'],
];

const tel = site.phones.primary.e164;
const html = {
  sprite: readInc('partials/sprite.html'),
  mega: `<div class="mega__grid">${tax.categories.map((c) => `<div class="mega__cat"><a class="mega__title" href="/products/${c.slug}/">${esc(c.short)}</a>${c.subgroups.map((s) => `<a class="mega__sub" href="/products/${c.slug}/#${s.id}">${esc(s.label)}</a>`).join('')}</div>`).join('')}</div><div class="mega__foot"><span class="muted">${products.length} products from ${site.partners.length} global brands</span><span class="cluster"><a class="btn btn--secondary btn--sm" href="/crops/">Shop by crop</a><a class="btn btn--sm" href="/products/">Search all products</a></span></div>`,
  mobile_nav: `<ul class="drawer-nav" role="list">${navItems.map(([l, h]) => `<li><a class="drawer-nav__link" href="${h}">${esc(l)}</a></li>`).join('')}</ul>`,
  footer_cats: tax.categories.map((c) => `<li><a href="/products/${c.slug}/">${esc(c.short)}</a></li>`).join(''),
  footer_crops: tax.crop_pages.map((c) => `<li><a href="/crops/${c.slug}/">${esc(c.label)}</a></li>`).join(''),
  hours: site.hours.map((h) => `${h.days} ${h.opens}–${h.closes}`).join(' · ') + '. ' + site.hours_note + '.',
  category_tiles: tax.categories.map((c) => C.categoryTile(c, countByCat[c.id])).join(''),
  crop_tiles: tax.crop_pages.map((c, i) => C.cropTile(c, cropCounts.get(c.slug), i)).join(''),
  crop_chips: tax.crop_pages
    .slice(0, 8)
    .map((c) => `<a class="chip chip--on-dark" href="/crops/${c.slug}/">${esc(c.label)}</a>`)
    .join(''),
  featured_cards: (() => {
    const withPhotos = products.filter((p) => p.images?.length);
    const featured = products.filter((p) => p.featured);
    const ordered = [
      ...featured.filter((p) => p.images?.length),
      ...withPhotos.filter((p) => !p.featured),
      ...featured.filter((p) => !p.images?.length),
    ].slice(0, 4);
    return ordered.map((p) => C.productCard(p, ctx)).join('');
  })(),
  latest_news: newsSorted.slice(0, 3).map(C.newsCard).join(''),
  news_list: newsSorted.map(C.newsCard).join(''),
  partners: (() => {
    const PARTNER_LOGOS = {
      Bayer: { src: '/assets/img/partners/bayer.svg', w: 56, h: 56, alt: 'Bayer' },
      BASF: { src: '/assets/img/partners/basf.svg', w: 120, h: 48, alt: 'BASF' },
      Syngenta: { src: '/assets/img/partners/syngenta.svg', w: 136, h: 45, alt: 'Syngenta' },
      Chemtura: { src: '/assets/img/partners/chemtura.svg', w: 120, h: 55, alt: 'Chemtura' },
      Sumitomo: { src: '/assets/img/partners/sumitomo.svg', w: 156, h: 28, alt: 'Sumitomo Chemical' },
      Corteva: { src: '/assets/img/partners/corteva.svg', w: 136, h: 28, alt: 'Corteva Agriscience' },
      Arysta: { src: '/assets/img/partners/arysta.webp', w: 130, h: 50, alt: 'Arysta LifeScience' },
      Cheminova: { src: '/assets/img/partners/cheminova.svg', w: 148, h: 20, alt: 'Cheminova' },
    };
    return `<ul class="partners" role="list">${site.partners
      .map((p) => {
        const l = PARTNER_LOGOS[p];
        return l
          ? `<li class="partner-card"><img src="${l.src}" width="${l.w}" height="${l.h}" alt="${esc(l.alt)}" loading="lazy" decoding="async"></li>`
          : `<li class="partner-card"><span>${esc(p)}</span></li>`;
      })
      .join('')}</ul>`;
  })(),
  catalogue_cards: alpha.map((p) => C.productCard(p, ctx)).join(''),
  dealer_cards: data.dealers.map(C.dealerCard).join(''),
  dealer_regions: [...new Set(data.dealers.map((d) => d.region))]
    .sort()
    .map((r) => `<option value="${r}">${r}</option>`)
    .join(''),
  dealer_districts: [...new Set(data.dealers.map((d) => d.district))]
    .sort()
    .map((r) => `<option value="${esc(r)}">${esc(r)}</option>`)
    .join(''),
  sectors: site.sectors.map((s) => `<li class="chip">${esc(s)}</li>`).join(''),
  other_phones: [...site.phones.others, { ...site.phones.landline, note: 'Landline' }]
    .map(
      (p) =>
        `<li><a href="tel:${p.e164}">${esc(p.display).replace(/ /g, '\u00a0')}</a>${p.note ? ` <span class="muted">· ${esc(p.note)}</span>` : ''}</li>`,
    )
    .join(''),
  safe_use: esc(C.SAFE_USE),
  first_aid: esc(C.FIRST_AID),
  anticounterfeit: readInc('partials/anticounterfeit.html'),
};
// Finder data: only problems that actually have products
const finderCrops = tax.crop_pages
  .map((cp) => ({
    slug: cp.slug,
    label: cp.label,
    count: cropCounts.get(cp.slug) || 0,
    problems: data.crops.crops[cp.slug].groups
      .flatMap((g) => g.problems)
      .filter((pr) => productsOn(cp.slug, pr.target).length)
      .map((pr) => ({
        slug: pr.target,
        label: ctx.targets.get(pr.target).label,
        count: productsOn(cp.slug, pr.target).length,
      })),
  }))
  .filter((c) => c.problems.length);
html.alert_crops = tax.crop_pages
  .map(
    (c) =>
      `<label class="pill"><input type="checkbox" name="crops" value="${c.slug}" data-multi><span>${esc(c.label)}</span></label>`,
  )
  .join('');
html.finder_json = JSON.stringify({ crops: finderCrops }).replace(/</g, '\\u003c');
html.finder_crop_options = finderCrops.map((c) => `<option value="${c.slug}">${esc(c.label)}</option>`).join('');
html.finder_problem_options = finderCrops
  .map(
    (c) =>
      `<optgroup label="${esc(c.label)}">${c.problems.map((p) => `<option value="${p.slug}">${esc(p.label)}</option>`).join('')}</optgroup>`,
  )
  .join('');

// Facets (static HTML; JS fills in live counts)
{
  const check = (facet, value, label) =>
    `<label class="check"><input type="checkbox" name="${facet}" value="${esc(value)}" data-facet="${facet}" data-label="${esc(label)}"><span>${esc(label)}</span><span class="check__count" data-count></span></label>`;
  const det = (title, body, open = true) =>
    `<details class="facet"${open ? ' open' : ''}><summary>${title}</summary><div class="facet__body">${body}</div></details>`;
  const usedCats = tax.categories.filter((c) => countByCat[c.id]);
  const brandSet = [...new Set(products.map((p) => p.brand).filter(Boolean))];
  const usedTargets = new Set(products.flatMap((p) => p.targets));
  html.facets =
    `<form class="facets" id="facets" action="/products/" method="get"><div class="facets__head"><h2 class="panel__title mb-0">Filters</h2><button class="btn btn--ghost btn--sm" type="button" data-clear-filters hidden>Clear all</button></div>` +
    det('Category', usedCats.map((c) => check('category', c.id, c.short)).join('')) +
    det(
      'Sub-group',
      usedCats
        .filter((c) => c.subgroups.length)
        .map(
          (c) =>
            `<span class="facet__group">${esc(c.short)}</span>` +
            c.subgroups
              .filter((s) => products.some((p) => p.subgroup === s.id))
              .map((s) => check('sub', s.id, s.label))
              .join(''),
        )
        .join(''),
      false,
    ) +
    det(
      'Crop',
      tax.crop_pages
        .filter((c) => cropCounts.get(c.slug))
        .map((c) => check('crop', c.slug, c.label))
        .join(''),
    ) +
    det(
      'Problem',
      tax.target_types
        .map((t) => {
          const items = tax.targets.filter((x) => x.type === t.id && usedTargets.has(x.slug));
          return items.length
            ? `<span class="facet__group">${esc(t.label)}</span>` +
                items.map((x) => check('target', x.slug, x.label)).join('')
            : '';
        })
        .join(''),
      false,
    ) +
    (brandSet.length
      ? det(
          'Brand',
          tax.brands
            .filter((b) => brandSet.includes(b.label))
            .map((b) => check('brand', C.brandSlug(b.label), b.label))
            .join(''),
          false,
        )
      : '') +
    '</form>';
}
// Safety library rows
const docsOnline = products.filter((p) => p.documents.label || p.documents.sds).length;
html.safety_rows = alpha
  .map((p) => {
    const cell = (kind) =>
      p.documents[kind]
        ? `<a class="btn btn--outline btn--sm" href="${p.documents[kind]}" download data-doc="${kind}" data-slug="${p.slug}">Download<span class="visually-hidden"> ${kind === 'sds' ? 'SDS' : 'label'} for ${esc(p.name)}</span> <span class="muted">(${formatBytes(p.documents[`${kind}_bytes`] || 0)})</span></a>`
        : `<a class="btn btn--secondary btn--sm" href="${p.url}?enquiry=${kind}#enquire">Request<span class="visually-hidden"> ${kind === 'sds' ? 'SDS' : 'label'} for ${esc(p.name)}</span></a>`;
    return `<tr data-filter-item data-text="${esc(`${p.name} ${p.typeLabel} ${p.ai}`.toLowerCase())}"><th scope="row"><a href="${p.url}">${esc(p.name)}</a><span class="muted doc-table__type"><span class="doc-table__sep"> · </span>${esc(p.typeLabel)}</span></th><td>${cell('label')}</td><td>${cell('sds')}</td></tr>`;
  })
  .join('');
html.docs_online = String(docsOnline);

const x = {
  year: new Date().getFullYear(),
  product_count: products.length,
  product_label: `${Math.floor(products.length / 10) * 10}+`,
  partner_count: site.partners.length,
  crop_count: tax.crop_pages.length,
  tel: `tel:${tel}`,
  phone: site.phones.primary.display.replace(/ /g, '\u00a0'),
  e164: tel,
  email: site.email.primary,
  wa: waLink(site.whatsapp.e164, 'Hello Uganda Crop Care, I would like some help.'),
  address_line: [site.address.street, site.address.locality, site.address.country].join(', '),
  osm: `https://www.openstreetmap.org/search?query=${encodeURIComponent('Bata Compound Plot 92/94 5th Street Industrial Area Kampala')}`,
  has_coords: data.dealers.some((d) => d.lat != null) || site.address.lat != null,
  form_attrs: cfg.FORM_ENDPOINT
    ? `action="${esc(cfg.FORM_ENDPOINT)}" method="post"`
    : `action="mailto:${esc(site.email.primary)}" method="post" enctype="text/plain"`,
  today: TODAY,
};
const runtimeConfig = (page) =>
  JSON.stringify({
    FORM_ENDPOINT: cfg.FORM_ENDPOINT,
    PAYMENTS_ENABLED: !!cfg.PAYMENTS_ENABLED,
    SHOW_PRICES: !!cfg.SHOW_PRICES,
    ANALYTICS_PROVIDER: cfg.ANALYTICS_PROVIDER,
    ANALYTICS_DOMAIN: cfg.ANALYTICS_DOMAIN,
    ANALYTICS_SCRIPT: cfg.ANALYTICS_SCRIPT,
    ANALYTICS_INTEGRITY: cfg.ANALYTICS_INTEGRITY,
    phone: { display: site.phones.primary.display, e164: tel },
    whatsapp: site.whatsapp.e164,
    formRoutes: site.form_routes,
    basePath: BASE_PATH,
    searchIndex: `${BASE_PATH}/assets/data/${idxName}`,
    synonyms: `${BASE_PATH}/assets/data/${synName}`,
    assets: {
      leafletJs: `${BASE_PATH}/assets/vendor/leaflet/leaflet.js`,
      leafletCss: `${BASE_PATH}/assets/vendor/leaflet/leaflet.css`,
      leafletImages: `${BASE_PATH}/assets/vendor/leaflet/images/`,
    },
  }).replace(/</g, '\\u003c');

/* ================================================================== page emitter */
const outputs = new Map(); // url path -> { html, meta }
const emit = (meta, body, extra = {}) => {
  const m = {
    og: 'og-default',
    noindex: false,
    crumbs: [],
    critical: false,
    bodyClass: '',
    jsonld: [],
    updated: TODAY,
    ...meta,
  };
  if (!m.path || !m.title || !m.description)
    throw new Error(`Page missing path/title/description: ${JSON.stringify(m.path)}`);
  const crumbsFull = [['Home', '/'], ...m.crumbs];
  const ld = [C.orgGraph(site, BASE), ...(m.crumbs.length ? [C.breadcrumbLd(crumbsFull, BASE)] : []), ...m.jsonld];
  const canonical = m.path === '/404.html' ? '' : BASE + (m.path.endsWith('/') || m.path === '/' ? m.path : m.path);
  const cssTags = m.critical
    ? `<style>${criticalCss}</style><link rel="stylesheet" href="${asset.css}" media="print" data-async><noscript><link rel="stylesheet" href="${asset.css}"></noscript>`
    : `<link rel="stylesheet" href="${asset.css}">`;
  const vars = {
    site,
    tax,
    x,
    html,
    asset,
    meta: {
      ...m,
      canonical,
      robots: m.noindex ? '<meta name="robots" content="noindex,follow">' : '',
      og_image: `${BASE}/assets/img/og/${m.og}.png`,
      css: cssTags,
      nojs: asset.nojs,
      jsonld: ld
        .map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`)
        .join(''),
      bodyClass: `page ${m.bodyClass}`.trim(),
      verify: cfg.GOOGLE_SITE_VERIFICATION
        ? `<meta name="google-site-verification" content="${esc(cfg.GOOGLE_SITE_VERIFICATION)}">`
        : '',
    },
    breadcrumb: C.breadcrumb(crumbsFull),
    config_json: runtimeConfig(m),
    ...extra,
  };
  const body2 = render(body, vars);
  const page = render(readInc('partials/layout.html'), { ...vars, body: body2 });
  outputs.set(m.path, { html: minifyHTML(page), meta: m });
};
const parsePage = (file) => {
  const src = readFileSync(file, 'utf8');
  const m = src.match(/^<!--meta\s*([\s\S]*?)-->\s*/);
  if (!m) throw new Error(`${file}: missing <!--meta {...} --> header`);
  return [JSON.parse(m[1]), src.slice(m[0].length)];
};

/* ---- hand-authored pages */
const pagesDir = join(SRC, 'pages');
const hand = new Map();
for (const f of readdirSync(pagesDir).filter((f) => f.endsWith('.html'))) {
  const [meta, body] = parsePage(join(pagesDir, f));
  hand.set(f, [meta, body]);
}
const handPage = (file, extra = {}, metaOver = {}) => {
  const [meta, body] = hand.get(file);
  emit({ ...meta, ...metaOver }, body, extra);
};
for (const [f] of hand) {
  if (['news.html', 'crops.html', 'products.html'].includes(f)) continue; // emitted below with extras
  handPage(f);
}
handPage('crops.html');
handPage('products.html', { total: products.length });
handPage('news.html');

/* ---- category pages */
for (const c of tax.categories) {
  const items = products.filter((p) => p.category === c.id).sort(sortName);
  const subs = c.subgroups.map((s) => ({ s, items: items.filter((p) => p.subgroup === s.id) }));
  const rest = items.filter((p) => !p.subgroup);
  const section = (id, title, list) =>
    `<section class="section--tight" id="${id}" aria-labelledby="${id}-h"><h2 class="section__title" id="${id}-h">${esc(title)} <span class="muted">(${list.length})</span></h2><div class="grid grid--cards mt-4">${list.map((p) => C.productCard(p, ctx)).join('')}</div></section>`;
  let sections = '';
  if (rest.length)
    sections += section(
      'all',
      subs.some((s) => s.items.length) ? 'Other products' : `All ${c.short.toLowerCase()}`,
      rest,
    );
  for (const { s, items: it } of subs)
    sections += it.length
      ? section(s.id, s.label, it)
      : `<section class="section--tight" id="${s.id}"><h2 class="section__title">${esc(s.label)}</h2><p class="muted mt-4">Contact us for our current range.</p></section>`;
  const note = c.range_note.length
    ? `<aside class="callout" aria-labelledby="range-h"><h2 class="panel__title mb-0" id="range-h">Also available. Contact us for our current range.</h2><ul class="ticks">${c.range_note.map((n) => `<li>${use('i-check')}${esc(n)}</li>`).join('')}</ul><p><a class="btn btn--whatsapp btn--sm" href="${x.wa}" data-wa-context="category">${use('i-whatsapp', 'icon icon--xs')} Ask on WhatsApp</a></p></aside>`
    : '';
  const empty = !items.length
    ? `<div class="empty"><p><strong>Contact us for our current range.</strong></p><p class="muted">Tell us what you need and we will confirm what we can supply.</p><a class="btn" href="/contact/">Contact us</a></div>`
    : '';
  const subnav =
    subs.filter((s) => s.items.length).length > 1
      ? `<nav class="cluster" aria-label="Sub-groups">${subs.map(({ s, items: it }) => `<a class="chip" href="#${s.id}">${esc(s.label)} (${it.length})</a>`).join('')}</nav>`
      : '';
  const wc = intro_words(c.intro);
  if (wc > 60) throw new Error(`Category intro for ${c.id} is ${wc} words (limit 60)`);
  const meta = {
    path: `/products/${c.slug}/`,
    title: [`${c.short} in Uganda | Uganda Crop Care`, `${c.short} | Uganda Crop Care`].find((t) => t.length <= 60),
    description: fit([
      c.intro,
      'Buy from Uganda Crop Care in Kampala. Request labels and safety data sheets.',
      'Order on WhatsApp.',
    ]),
    crumbs: [
      ['Products', '/products/'],
      [c.label, null],
    ],
    og: 'og-products',
    bodyClass: 'page--category',
  };
  emit(meta, readInc('templates/category.html'), {
    category: c,
    count: items.length,
    cat_html: { subnav, sections, note, empty, link: `/products/?category=${c.id}` },
  });
}
function intro_words(s) {
  return s.trim().split(/\s+/).length;
}

/* ---- product pages */
const actionsHtml = (p) => {
  if (p.restricted)
    return `<p class="restricted">Sold to trained and certified users only. Contact us.</p><div class="actions__row"><a class="btn" href="#enquire" data-enquiry="price">Contact us</a></div>`;
  const price =
    cfg.SHOW_PRICES && p.price_ugx
      ? `<p class="product__lead"><strong>UGX ${new Intl.NumberFormat('en-UG').format(p.price_ugx)}</strong></p>`
      : '';
  return `${price}<div class="actions" data-product-actions>
<div class="actions__row"><div class="qty js-only"><button class="qty__btn" type="button" data-qty-step="-1" aria-label="Decrease quantity">−</button><input class="qty__input" type="number" min="1" max="999" value="1" inputmode="numeric" data-qty-input="__new" aria-label="Quantity"><button class="qty__btn" type="button" data-qty-step="1" aria-label="Increase quantity">+</button></div><button class="btn js-only" type="button" data-add="${p.slug}" data-name="${esc(p.name)}" data-cat="${esc(p.typeLabel)}">${use('i-bag', 'icon icon--xs')} Add to order list</button></div>
<div class="actions__row"><a class="btn btn--secondary" href="#enquire" data-enquiry="price">Request quote</a><a class="btn btn--whatsapp" href="${p.wa}" data-wa-context="product">${use('i-whatsapp', 'icon icon--xs')} Order on WhatsApp</a></div>
<p><a class="link-arrow" href="#enquire">Ask about this product</a></p></div>`;
};
for (const p of products) {
  const seo = C.productSeo(p);
  const rel = C.related(p, ctx);
  const crumbs = [
    ['Products', '/products/'],
    [p.cat.label, `/products/${p.cat.slug}/`],
    [p.name, null],
  ];
  const about = `<p class="product__lead">${esc(p.summary)}</p>${p.highlights ? `<ul class="ticks">${p.highlights.map((h) => `<li>${use('i-check')}${esc(h)}</li>`).join('')}</ul>` : ''}${(p.claims || []).map((c) => `<blockquote class="quote"><p>“${esc(c.text)}”</p><cite>${esc(c.attribution)}. Not a label claim, and results vary by farm.</cite></blockquote>`).join('')}`;
  const relHtml = rel.length
    ? `<section class="section section--alt" aria-labelledby="rel-h"><div class="container"><div class="section__head"><h2 id="rel-h">Related products</h2><p>Others used for the same crop or problem.</p></div><div class="grid grid--cards">${rel.map((r) => C.productCard(r, ctx)).join('')}</div></div></section>`
    : '';
  const pesticide = p.pesticide
    ? `<p class="statement">${use('i-alert')}<span><strong>Always read the label.</strong> ${esc(C.SAFE_USE.replace('Always read and follow the product label before use. ', ''))}</span></p>`
    : `<p class="statement">${use('i-info')}<span>Read the pack instructions before use. Store out of reach of children and away from food and animal feed.</span></p>`;
  const meta = {
    path: p.url,
    title: seo.title,
    description: seo.description,
    crumbs,
    og: 'og-products',
    bodyClass: 'page--product',
    updated: p.updated,
    jsonld: [C.productLd(p, BASE, site)],
  };
  emit(meta, readInc('templates/product.html'), {
    product: p,
    ph: {
      pack: C.productPhoto(p, true) || C.packTile(p, true),
      keyfacts: C.keyFacts(p),
      safety: C.safetyPanel(p),
      chips: C.chips(p, ctx),
      docs: C.docRows(p),
      actions: actionsHtml(p),
      about,
      related: relHtml,
      pesticide,
      restricted: p.restricted ? '1' : '',
    },
  });
}

/* ---- crop pages */
const TYPE_LABEL = Object.fromEntries(tax.target_types.map((t) => [t.id, t.label]));
const GROUP_ICON = { disease: 'i-shield', pest: 'i-bug', weed: 'i-grass', nutrition: 'i-drop', other: 'i-sprout' };
for (const cp of tax.crop_pages) {
  const def = data.crops.crops[cp.slug];
  const shown = new Set();
  const jumpLinks = [];
  const groupsHtml = def.groups
    .map((g) => {
      const probs = g.problems
        .map((pr) => {
          const feats = pr.featured.map((s) => bySlug.get(s)).filter(Boolean);
          const list = productsOn(cp.slug, pr.target).sort(
            (a, b) =>
              (feats.includes(b) ? 1 : 0) - (feats.includes(a) ? 1 : 0) ||
              feats.indexOf(a) - feats.indexOf(b) ||
              sortName(a, b),
          );
          if (!list.length) return '';
          list.forEach((p) => shown.add(p.slug));
          return `<div class="problem" id="${pr.target}"><div class="problem__head"><h3>${esc(ctx.targets.get(pr.target).label)}</h3><a class="link-arrow" href="/products/?crop=${cp.slug}&amp;target=${pr.target}">Filter in catalogue</a></div><ul class="row-list" role="list">${list.map(C.rowItem).join('')}</ul></div>`;
        })
        .join('');
      if (!probs) return '';
      jumpLinks.push({ id: `g-${g.type}`, label: TYPE_LABEL[g.type] });
      const ico = GROUP_ICON[g.type] || 'i-sprout';
      return `<section class="crop-group" aria-labelledby="g-${g.type}"><div class="crop-group__head"><span class="crop-group__icon" aria-hidden="true"><svg class="icon"><use href="#${ico}"/></svg></span><h2 class="section__title" id="g-${g.type}">${esc(TYPE_LABEL[g.type])}</h2></div><div class="crop-group__list">${probs}</div></section>`;
    })
    .join('');
  const left = productsForCrop(cp.slug)
    .filter((p) => !shown.has(p.slug))
    .sort(sortName);
  const allCrops = products.filter((p) => p.crops.includes('all-crops') && p.category !== 'herbicide').sort(sortName);
  const others = [...left, ...allCrops.filter((p) => !left.includes(p) && !shown.has(p.slug))];
  if (others.length) jumpLinks.push({ id: 'g-other', label: `More for ${def.phrase}` });
  const othersHtml = others.length
    ? `<section class="crop-group" aria-labelledby="g-other"><div class="crop-group__head"><span class="crop-group__icon" aria-hidden="true"><svg class="icon"><use href="#i-sprout"/></svg></span><h2 class="section__title" id="g-other">More for ${esc(def.phrase)}</h2></div><div class="problem"><ul class="row-list" role="list">${others.map(C.rowItem).join('')}</ul></div></section>`
    : '';
  const jumpHtml =
    jumpLinks.length > 1
      ? `<nav class="crop-jump" aria-label="Jump to problem type"><span class="crop-jump__label">Jump to:</span><div class="crop-jump__links">${jumpLinks.map((j) => `<a class="crop-jump__pill" href="#${j.id}">${esc(j.label)}</a>`).join('')}</div></nav>`
      : '';
  const tipsArt = def.tips ? data.news.find((n) => n.slug === def.tips) : null;
  const tips = tipsArt
    ? `<aside class="tips" aria-labelledby="tips-h"><h2 class="section__title" id="tips-h">${esc(tipsArt.title)}</h2>${tipsArt.body
        .filter((b) => b.type === 'p')
        .slice(0, 1)
        .map((b) => `<p>${esc(b.text)}</p>`)
        .join('')}${tipsArt.body
        .filter((b) => b.type === 'ol')
        .map((b) => `<ol>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`)
        .join('')}<p><a class="link-arrow" href="/news/${tipsArt.slug}/">Read the full guide</a></p></aside>`
    : '';
  const meta = {
    path: `/crops/${cp.slug}/`,
    title: `Crop Protection for ${cp.label} | Uganda Crop Care`.slice(0, 60),
    description: fit([
      `Find products for ${def.phrase}: diseases, pests, weeds and nutrition.`,
      `Choose your problem, check the label, and order from Uganda Crop Care in Kampala.`,
      'Agronomy support countrywide.',
    ]),
    crumbs: [
      ['Crops', '/crops/'],
      [cp.label, null],
    ],
    og: 'og-crops',
    bodyClass: 'page--crop',
  };
  emit(meta, readInc('templates/crop.html'), {
    crop: { ...cp, intro: def.intro, count: cropCounts.get(cp.slug) },
    ch: { groups: groupsHtml, others: othersHtml, tips, jump: jumpHtml },
  });
}

/* ---- news articles */
for (const n of data.news) {
  const body = n.body
    .map((b) =>
      b.type === 'p'
        ? `<p>${esc(b.text)}</p>`
        : b.type === 'h2'
          ? `<h2>${esc(b.text)}</h2>`
          : `<${b.type}>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</${b.type}>`,
    )
    .join('');
  const relP = (n.related_products || []).map((s) => bySlug.get(s)).filter(Boolean);
  const rel = relP.length
    ? `<section class="mt-8" aria-labelledby="rp-h"><h2 id="rp-h">Products mentioned</h2><div class="grid grid--cards mt-4">${relP.map((p) => C.productCard(p, ctx)).join('')}</div></section>`
    : '';
  const meta = {
    path: `/news/${n.slug}/`,
    title:
      `${n.title} | Uganda Crop Care`.length <= 60
        ? `${n.title} | Uganda Crop Care`
        : `${n.title.slice(0, 40).replace(/\s+\S*$/, '')}… | Uganda Crop Care`,
    description: fit([
      n.excerpt,
      'News and farm tips from Uganda Crop Care, Kampala.',
      `${site.tagline}.`,
    ]),
    crumbs: [
      ['News & tips', '/news/'],
      [n.title.length > 40 ? n.title.slice(0, 38).trim() + '…' : n.title, null],
    ],
    og: 'og-news',
    bodyClass: 'page--article',
    jsonld: [C.articleLd(n, BASE, site)],
  };
  emit(meta, readInc('templates/article.html'), {
    n,
    nh: { body, date: n.date ? C.newsDate(n.date) : '', related: rel, type: n.type === 'tips' ? 'Farm tips' : 'News' },
  });
}

/* ================================================================== verify links, then write */
const publicPaths = new Set([...outputs.keys()]);
const assetFiles = new Set(walk(OUT).map((f) => '/' + relative(OUT, f).replace(/\\/g, '/')));
const broken = [];
const exists = (p) => publicPaths.has(p) || assetFiles.has(p) || publicPaths.has(p.endsWith('/') ? p : p + '/');
for (const [path, { html: h }] of outputs) {
  for (const m of h.matchAll(/\b(?:href|src|action)="(\/[^"#?]*)/g)) {
    const t = m[1];
    if (t.startsWith('//') || t.startsWith('/api/')) continue;
    if (!exists(t) && !['/sw.js', '/manifest.webmanifest', '/sitemap.xml', '/robots.txt'].includes(t))
      broken.push(`${path} → ${t}`);
  }
}
if (broken.length) {
  console.error('\n✖ Broken internal links:\n' + [...new Set(broken)].map((b) => '  - ' + b).join('\n'));
  process.exit(1);
}

const prefixHtml = (htmlStr) => {
  if (!BASE_PATH) return htmlStr;
  return htmlStr
    .replace(/\b(href|src|action)="\/(?!\/)/g, `$1="${BASE_PATH}/`)
    .replace(/\bsrcset="([^"]+)"/g, (_, v) => `srcset="${v.replace(/(^|,\s*)\/(?!\/)/g, `$1${BASE_PATH}/`)}"`);
};

for (const [path, { html: h }] of outputs)
  write(
    path === '/' ? 'index.html' : path.endsWith('.html') ? path.slice(1) : `${path.slice(1)}index.html`,
    '<!DOCTYPE html>' + prefixHtml(h.replace(/^<!DOCTYPE html>/i, '')),
  );

if (BASE_PATH) write('.nojekyll', '');

/* ---- sitemap, robots, manifest, service worker, .htaccess */
const indexable = [...outputs].filter(([, v]) => !v.meta.noindex && v.meta.path !== '/404.html');
write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexable.map(([p, v]) => `<url><loc>${BASE}${p}</loc><lastmod>${v.meta.updated}</lastmod></url>`).join('\n')}\n</urlset>\n`,
);
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${BASE}/sitemap.xml\n`);
write(
  'manifest.webmanifest',
  JSON.stringify(
    {
      name: site.legal_name,
      short_name: 'UCCL',
      description: 'Find, check and order crop-care products from Uganda Crop Care.',
      lang: 'en-UG',
      start_url: `${BASE_PATH}/?source=pwa`,
      scope: `${BASE_PATH}/`,
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#0d3a21',
      icons: [
        { src: `${BASE_PATH}/assets/img/brand/icon-192.png`, sizes: '192x192', type: 'image/png' },
        { src: `${BASE_PATH}/assets/img/brand/icon-512.png`, sizes: '512x512', type: 'image/png' },
        { src: `${BASE_PATH}/assets/img/brand/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    null,
    2,
  ),
);
const shell = [
  `${BASE_PATH}/`,
  `${BASE_PATH}/offline.html`,
  `${BASE_PATH}${asset.css}`,
  ...[...staticClosure('main.js')].map((m) => `${BASE_PATH}/assets/js/${jsOut.get(m)}`),
  `${BASE_PATH}/assets/img/brand/uccl-emblem.webp`,
  `${BASE_PATH}/assets/img/brand/uccl-emblem.png`,
];
const version = hash(shell.join() + idxName + [...outputs.values()].map((v) => v.html.length).join());
write(
  'sw.js',
  readFileSync(join(SRC, 'sw.js'), 'utf8')
    .replace('__VERSION__', version)
    .replace('"__SHELL__"', JSON.stringify(shell)),
);

const endpointOrigin = cfg.FORM_ENDPOINT ? new URL(cfg.FORM_ENDPOINT).origin : '';
const analyticsOrigin = cfg.ANALYTICS_SCRIPT ? new URL(cfg.ANALYTICS_SCRIPT).origin : '';
const csp = [
  `default-src 'self'`,
  `script-src 'self'${analyticsOrigin ? ' ' + analyticsOrigin : ''}`,
  `style-src 'self' '${criticalHash}'`,
  `img-src 'self' data: https://tile.openstreetmap.org`,
  `font-src 'self'`,
  `connect-src 'self'${endpointOrigin ? ' ' + endpointOrigin : ''}${analyticsOrigin ? ' ' + analyticsOrigin : ''}`,
  `form-action 'self' mailto:${endpointOrigin ? ' ' + endpointOrigin : ''}`,
  `frame-ancestors 'self'`,
  `base-uri 'self'`,
  `object-src 'none'`,
  `upgrade-insecure-requests`,
].join('; ');
const redirects = [
  ['/about-us/', '/about/'],
  ['/contact-us/', '/contact/'],
  ['/fungicides/', '/products/fungicides/'],
  ['/herbicides/', '/products/herbicides/'],
  ['/insecticides/', '/products/insecticides/'],
  ['/foliar/', '/products/fertilizers/'],
  ['/other-products/', '/products/biologicals-seed-treatment/'],
];
const hsts = process.env.HSTS === '1';
write(
  '.htaccess',
  `# Generated by tools/build.mjs. Apache / LiteSpeed, cPanel compatible. Do not edit on the server.
Options -Indexes
DirectoryIndex index.html
ErrorDocument 404 /404.html
AddType application/manifest+json .webmanifest
AddType image/webp .webp
AddType image/avif .avif

<IfModule mod_rewrite.c>
RewriteEngine On
# Force HTTPS
RewriteCond %{HTTPS} !=on
RewriteCond %{HTTP:X-Forwarded-Proto} !https [NC]
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
# Legacy URLs (301). Trailing slash optional.
${redirects.map(([from, to]) => `RewriteRule ^${from.replace(/^\//, '').replace(/\/$/, '')}/?$ ${to} [R=301,L]`).join('\n')}
# Never serve source, tooling or dotfiles
RewriteRule ^(tools|src|node_modules)(/|$) - [F,L]
RewriteRule (^|/)\\.(?!well-known) - [F,L]
</IfModule>

<IfModule mod_headers.c>
${hsts ? 'Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"' : '# Enable only after SSL is confirmed on the live domain, then rebuild with HSTS=1:\n# Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"'}
Header always set Content-Security-Policy "${csp}"
Header always set X-Content-Type-Options "nosniff"
Header always set Referrer-Policy "strict-origin-when-cross-origin"
Header always set X-Frame-Options "SAMEORIGIN"
Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"
<If "%{REQUEST_URI} =~ m#^/dealers/#">
Header always set Permissions-Policy "camera=(), microphone=(), geolocation=(self)"
</If>
# Caching: fingerprinted assets are immutable; HTML is always revalidated
<FilesMatch "\\.[0-9a-f]{8}\\.(css|js|json)$">
Header set Cache-Control "public, max-age=31536000, immutable"
</FilesMatch>
<FilesMatch "\\.(html|xml|txt|webmanifest)$">
Header set Cache-Control "no-cache"
</FilesMatch>
<FilesMatch "^sw\\.js$">
Header set Cache-Control "no-cache"
</FilesMatch>
<FilesMatch "\\.(png|webp|avif|svg|ico|pdf|woff2)$">
Header set Cache-Control "public, max-age=2592000"
</FilesMatch>
</IfModule>

<IfModule mod_deflate.c>
AddOutputFilterByType DEFLATE text/html text/css application/javascript text/javascript application/json application/manifest+json application/xml image/svg+xml
</IfModule>
<IfModule mod_brotli.c>
AddOutputFilterByType BROTLI_COMPRESS text/html text/css application/javascript text/javascript application/json application/manifest+json application/xml image/svg+xml
</IfModule>
`,
);

/* ---- report */
const gz = (s) => gzipSync(s).length;
console.log(`\n✔ Built ${outputs.size} pages in ${((Date.now() - t0) / 1000).toFixed(1)}s → dist/`);
console.log(
  `  products: ${products.length} · category pages: ${tax.categories.length} · crop pages: ${tax.crop_pages.length} · news: ${data.news.length}`,
);
console.log(
  `  CSS ${formatBytes(appCss.length)} (${formatBytes(gz(appCss))} gzip) · critical ${formatBytes(criticalCss.length)} (${formatBytes(gz(criticalCss))} gzip)`,
);
console.log(
  `  JS main closure: ${formatBytes([...staticClosure('main.js')].reduce((n, m) => n + gz(readFileSync(join(OUT, 'assets/js', jsOut.get(m)))), 0))} gzip · search index ${formatBytes(gz(idxJson))} gzip`,
);
if (!cfg.FORM_ENDPOINT)
  console.log(
    '  ! FORM_ENDPOINT is empty: forms will show the WhatsApp/phone fallback until it is set in src/data/site.json',
  );
