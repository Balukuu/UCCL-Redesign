// HTML generators and SEO helpers used by build.mjs. Everything user-facing is escaped here.
import { esc, cap, fit, formatBytes, waLink } from './util.mjs';

export const use = (id, cls = 'icon') =>
  `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#${id}"/></svg>`;
export const CAT_ICON = {
  fungicide: 'i-shield',
  herbicide: 'i-grass',
  insecticide: 'i-bug',
  fertilizer: 'i-drop',
  seed: 'i-seed',
  biological: 'i-flask',
  equipment: 'i-tool',
};
export const GHS = {
  GHS01: 'Explosive',
  GHS02: 'Flammable',
  GHS03: 'Oxidising',
  GHS04: 'Gas under pressure',
  GHS05: 'Corrosive',
  GHS06: 'Toxic',
  GHS07: 'Harmful or irritant',
  GHS08: 'Health hazard',
  GHS09: 'Harmful to the environment',
};
export const SAFE_USE =
  'Always read and follow the product label before use. Wear the recommended protective equipment. Store out of reach of children and away from food and animal feed. Do not reuse empty containers.';
export const FIRST_AID =
  'In case of poisoning, stop exposure, and take the person and the product label to the nearest health facility immediately.';

export function makeCtx(data) {
  const { taxonomy: tax, site } = data;
  const cats = new Map(tax.categories.map((c, i) => [c.id, { ...c, rank: i }]));
  const crops = new Map(tax.crops.map((c) => [c.slug, c]));
  const targets = new Map(tax.targets.map((t) => [t.slug, t]));
  const pages = new Map(tax.crop_pages.map((c) => [c.slug, c]));
  const products = data.products.map((p) => decorate(p, { cats, crops, targets, site }));
  return { data, tax, site, cats, crops, targets, pages, products, bySlug: new Map(products.map((p) => [p.slug, p])) };
}

function decorate(p, { cats, crops, targets, site }) {
  const cat = cats.get(p.category);
  const sub = cat.subgroups.find((s) => s.id === p.subgroup) || null;
  const pairsSrc = p.uses && p.uses.length ? p.uses : [{ crops: p.crops, targets: p.targets }];
  const groupsOf = (list_) => [...new Set(list_.map((c) => crops.get(c).group).filter(Boolean))];
  const cropGroups = groupsOf(p.crops);
  const pairs = p.uses
    ? [...new Set(p.uses.flatMap((u) => groupsOf(u.crops).flatMap((g) => u.targets.map((t) => `${g}:${t}`))))]
    : null;
  const ai = p.active_ingredients.map((a) => a.name).join(', ');
  return {
    ...p,
    cat,
    sub,
    typeLabel: (sub && sub.type) || cat.type,
    cropGroups,
    pairs,
    pairsSrc,
    ai,
    cropLabels: p.crops.map((c) => crops.get(c).label),
    targetLabels: p.targets.map((t) => targets.get(t).label),
    aiShort: p.active_ingredients.map((a) => (a.concentration ? `${a.name} ${a.concentration}` : a.name)).join(' + '),
    restricted: p.safety.restricted_use,
    pesticide: cat.pesticide,
    waText: `Hello Uganda Crop Care, is ${p.name} available, and what is the price?`,
    wa: waLink(site.whatsapp.e164, `Hello Uganda Crop Care, is ${p.name} available, and what is the price?`),
    url: `/products/${p.slug}/`,
  };
}

/* ------------------------------------------------------------------ SEO */
export function productSeo(p) {
  const suffix = ' | Uganda Crop Care';
  const clean = (x) => cap(x.replace(/ \(.*/, ''));
  const type = p.typeLabel.replace(/ \(.*/, '');
  const cands = [];
  if (p.category === 'herbicide') {
    if (p.crops[0] && p.crops[0] !== 'all-crops') cands.push(`${clean(p.cropLabels[0])} Weed Control`);
    cands.push('Weed Control');
  } else {
    if (p.targets[0] && !['nutrition', 'hybrid-seed'].includes(p.targets[0])) cands.push(clean(p.targetLabels[0]));
    if (p.crops[0] && p.crops[0] !== 'all-crops') cands.push(clean(p.cropLabels[0]));
    if (p.targets[0] === 'nutrition') cands.push('Crop Nutrition');
  }
  let title = `${p.name} ${type}`;
  const base = title.toLowerCase();
  for (const c of cands)
    if (!base.includes(c.toLowerCase()) && `${title} for ${c}${suffix}`.length <= 60) {
      title += ` for ${c}`;
      break;
    }
  if ((title + suffix).length > 60) title = `${p.name} ${type}`;
  if ((title + suffix).length > 60) title = `${p.name} ${p.cat.type}`;
  if ((title + suffix).length > 60) title = p.name;
  const description = fit([
    `${p.name}: ${p.summary}`,
    p.restricted
      ? 'Sold to trained and certified users only.'
      : 'Request the label and safety data sheet, or order on WhatsApp.',
    'Uganda Crop Care, Kampala. Genuine products, agronomy support countrywide.',
  ]);
  return { title: title + suffix, description };
}

/* ------------------------------------------------------------------ components */
/* Product photo, if the product has one. Cards use the smallest rendition (srcset picks up the larger
   one on dense screens); the product page uses the large one, eagerly, because it is the LCP element. */
const IMG_SIZES = {
  card: '(min-width: 1100px) 22vw, (min-width: 700px) 32vw, (min-width: 600px) 48vw, 104px',
  page: '(min-width: 900px) 46vw, 100vw',
};
export function productPhoto(p, big = false) {
  const im = p.images && p.images[0];
  if (!im) return null;
  const set = [...(im.variants || []), { src: im.src, width: im.width }].sort((a, b) => a.width - b.width);
  const srcset = set.map((v) => `${v.src} ${v.width}w`).join(', ');
  const dims = `width="${im.width}" height="${im.height}"`;
  return big
    ? `<figure class="product__photo"><img class="product__img" src="${im.src}" srcset="${srcset}" sizes="${IMG_SIZES.page}" ${dims} alt="${esc(im.alt)}" fetchpriority="high" decoding="async"><figcaption class="product__photo-note">Product photo. Pack size and artwork may differ.</figcaption></figure>`
    : `<img class="product-card__img" src="${set[0].src}" srcset="${srcset}" sizes="${IMG_SIZES.card}" ${dims} alt="" loading="lazy" decoding="async">`;
}

export const packTile = (p, big = false) =>
  `<div class="pack pack--${p.category}${big ? ' pack--lg' : ''}" aria-hidden="true">${use(CAT_ICON[p.category])}<span class="pack__name">${esc(p.name)}</span>${big ? '<span class="pack__soon">Pack photo coming soon</span>' : ''}</div>`;

export function productCard(p, ctx) {
  const attrs = [
    `data-slug="${p.slug}"`,
    `data-name="${esc(p.name)}"`,
    `data-cat="${p.category}"`,
    `data-cat-rank="${p.cat.rank}"`,
    `data-sub="${p.subgroup || ''}"`,
    `data-brand="${esc(brandSlug(p.brand))}"`,
    `data-crops="${p.cropGroups.join(' ')}"`,
    `data-targets="${p.targets.join(' ')}"`,
    p.pairs ? `data-pairs="${p.pairs.join(' ')}"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `<article class="product-card" ${attrs}>
<a class="product-card__media" href="${p.url}" tabindex="-1" aria-hidden="true">${productPhoto(p) || packTile(p)}</a>
<div class="product-card__body">
<p class="product-card__meta"><span class="badge badge--${p.category}">${esc(p.typeLabel)}</span>${p.brand ? `<span class="badge badge--outline">${esc(p.brand)}</span>` : ''}</p>
<h3 class="product-card__title"><a href="${p.url}">${esc(p.name)}</a></h3>
${p.ai ? `<p class="product-card__ai">${esc(p.aiShort.length > 74 ? p.ai : p.aiShort)}</p>` : ''}
<p class="product-card__summary">${esc(p.summary)}</p>
</div>
<div class="product-card__actions">${
    p.restricted
      ? `<a class="btn btn--secondary btn--sm" href="${p.url}#enquire">Contact us</a>`
      : `<button class="btn btn--secondary btn--sm js-only" type="button" data-add="${p.slug}" data-name="${esc(p.name)}" data-cat="${esc(p.typeLabel)}">Add to list</button><a class="btn btn--ghost btn--sm" href="${p.url}">Details<span class="visually-hidden"> for ${esc(p.name)}</span></a>`
  }</div>
</article>`;
}
export const brandSlug = (b) => (b ? b.toLowerCase().replace(/[^a-z0-9]+/g, '-') : '');

export function rowItem(p) {
  return `<li class="row-item"><div class="row-item__main"><span class="row-item__cat">${esc(p.typeLabel)}</span><a class="row-item__name" href="${p.url}">${esc(p.name)}</a><span class="row-item__sub">${esc(p.ai || p.summary)}</span></div>${p.restricted ? '' : `<button class="btn btn--secondary btn--sm row-item__add js-only" type="button" data-add="${p.slug}" data-name="${esc(p.name)}" data-cat="${esc(p.typeLabel)}">+ Add<span class="visually-hidden"> ${esc(p.name)} to list</span></button>`}</li>`;
}

export function categoryTile(c, count) {
  return `<a class="tile" href="/products/${c.slug}/"><span class="tile__icon">${use(CAT_ICON[c.id])}</span><span class="tile__title">${esc(c.short)}</span><span class="tile__text">${count ? `${count} products` : 'Contact us for our range'}</span></a>`;
}
export const cropTile = (c, n, i = 4) =>
  `<a class="crop-card" href="/crops/${c.slug}/"><span class="crop-card__media"><img src="/assets/img/crops/${c.slug}.webp" width="480" height="360" alt="${esc(c.label)} crop"${i >= 4 ? ' loading="lazy"' : ''} decoding="async"><span class="crop-card__count">${n} products</span></span><span class="crop-card__body"><span class="crop-card__title">${esc(c.label)}</span><span class="crop-card__arrow" aria-hidden="true">${use('i-arrow-up-right', 'icon')}</span></span></a>`;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export function newsDate(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  return m ? `${day ? Number(day) + ' ' : ''}${MONTHS[Number(m) - 1]} ${y}` : y;
}
export function newsCard(n) {
  return `<article class="news-card"><p class="news-card__meta"><span class="badge badge--outline">${n.type === 'tips' ? 'Farm tips' : 'News'}</span>${n.date ? ` <time datetime="${n.date}">${newsDate(n.date)}</time>` : ''}</p><h3 class="news-card__title"><a href="/news/${n.slug}/">${esc(n.title)}</a></h3><p class="news-card__excerpt">${esc(n.excerpt)}</p><span class="news-card__more" aria-hidden="true"><span>Read guide</span><span class="news-card__arrow">${use('i-arrow-right', 'icon')}</span></span></article>`;
}

export function dealerCard(d) {
  const tel = d.phone
    ? `<a class="btn btn--outline btn--sm" href="tel:${d.phone}">${use('i-phone', 'icon icon--xs')} Call</a>`
    : '';
  const wa = d.whatsapp
    ? `<a class="btn btn--whatsapp btn--sm" href="https://wa.me/${d.whatsapp}?text=${encodeURIComponent('Hello, I found you on the Uganda Crop Care website.')}" data-wa-context="dealer">${use('i-whatsapp', 'icon icon--xs')} WhatsApp</a>`
    : '';
  return `<article class="dealer-card" data-filter-item data-text="${esc(`${d.name} ${d.district} ${d.region} ${d.address}`.toLowerCase())}" data-region="${d.region}" data-district="${esc(d.district)}"${d.lat != null ? ` data-lat="${d.lat}" data-lng="${d.lng}" data-name="${esc(d.name)}"` : ''}>
<h3>${esc(d.name)}</h3>${d.head_office ? '<p><span class="badge">Head office</span></p>' : ''}<p class="muted">${esc(d.address)}</p><p class="muted">${esc(d.district)} · ${esc(d.region)} region</p><div class="dealer-card__actions">${tel}${wa}</div></article>`;
}

export function breadcrumb(items) {
  return `<nav class="breadcrumb" aria-label="Breadcrumb"><ol>${items.map((it, i) => (i === items.length - 1 || !it[1] ? `<li><span aria-current="page">${esc(it[0])}</span></li>` : `<li><a href="${it[1]}">${esc(it[0])}</a></li>`)).join('')}</ol></nav>`;
}

export function keyFacts(p) {
  const rows = [];
  const isChem =
    p.category === 'fungicide' ||
    p.category === 'herbicide' ||
    p.category === 'insecticide' ||
    p.category === 'biological';
  if (p.active_ingredients.length) {
    rows.push([
      isChem
        ? p.active_ingredients.length > 1
          ? 'Active ingredients'
          : 'Active ingredient'
        : p.category === 'seed'
          ? 'Type'
          : 'Composition',
      `<ul>${p.active_ingredients.map((a) => `<li>${esc(a.name)}${a.concentration ? ` <span class="conc">${esc(a.concentration)}</span>` : ''}</li>`).join('')}</ul>`,
    ]);
  }
  if (p.formulation) rows.push(['Formulation', esc(p.formulation)]);
  if (p.brand) rows.push(['Brand', esc(p.brand)]);
  if (p.manufacturer) rows.push(['Manufacturer', esc(p.manufacturer)]);
  if (p.registration_no) rows.push(['Registration no.', esc(p.registration_no)]);
  if (p.pack_sizes.length) rows.push(['Pack sizes', esc(p.pack_sizes.join(', '))]);
  return rows.length
    ? `<dl class="facts">${rows.map(([k, v]) => `<div class="facts__row"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`
    : '';
}

export function safetyPanel(p) {
  const s = p.safety,
    rows = [];
  if (s.signal_word)
    rows.push([
      'Signal word',
      `<span class="safety__signal${s.signal_word === 'Danger' ? ' safety__signal--danger' : ''}">${s.signal_word}</span>`,
    ]);
  if (s.ghs_pictograms.length)
    rows.push([
      'Hazard pictograms',
      `<ul class="ghs">${s.ghs_pictograms.map((g) => `<li class="ghs__item"><span class="ghs__sym" aria-hidden="true"><span>${g.slice(3)}</span></span>${GHS[g]}</li>`).join('')}</ul>`,
    ]);
  if (s.who_class) rows.push(['WHO hazard class', esc(s.who_class)]);
  if (s.phi_days != null) rows.push(['Pre-harvest interval', `${s.phi_days} days`]);
  if (s.rei_hours != null) rows.push(['Re-entry interval', `${s.rei_hours} hours`]);
  const body = rows.length
    ? `<dl class="facts">${rows.map(([k, v]) => `<div class="facts__row"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`
    : '<p>The hazard details, protective equipment and waiting periods are on the product label. Request the label and safety data sheet below if you do not have them.</p>';
  return `<section class="panel safety${s.signal_word === 'Danger' ? ' safety--danger' : ''}" aria-labelledby="safety-h"><h2 class="panel__title" id="safety-h">Safety</h2>${body}</section>`;
}

export function docRows(p) {
  const row = (kind, label) => {
    const f = p.documents[kind];
    return f
      ? `<div class="doc"><span class="doc__name">${use('i-file')}<span>${label}<span class="doc__meta">PDF · ${formatBytes(p.documents[`${kind}_bytes`] || 0)}</span></span></span><a class="btn btn--outline btn--sm" href="${f}" download data-doc="${kind}" data-slug="${p.slug}">${use('i-download', 'icon icon--xs')} Download ${kind === 'sds' ? 'SDS' : 'label'}<span class="visually-hidden"> for ${esc(p.name)} (PDF)</span></a></div>`
      : `<div class="doc"><span class="doc__name">${use('i-file')}<span>${label}<span class="doc__meta">Not published online yet</span></span></span><a class="btn btn--secondary btn--sm" href="#enquire" data-enquiry="${kind}">Request ${kind === 'sds' ? 'SDS' : 'label'}<span class="visually-hidden"> for ${esc(p.name)}</span></a></div>`;
  };
  return row('label', 'Product label') + row('sds', 'Safety data sheet (SDS)');
}

export function chips(p, ctx) {
  const cropChip = (slug) => {
    const c = ctx.crops.get(slug);
    if (c.group && c.group !== 'all') return `<a class="chip" href="/products/?crop=${c.group}">${esc(c.label)}</a>`;
    return c.group === 'all'
      ? `<span class="chip">${esc(c.label)}</span>`
      : `<a class="chip" href="/products/?q=${encodeURIComponent(c.label)}">${esc(c.label)}</a>`;
  };
  const out = [];
  if (p.crops.length)
    out.push(
      `<div class="stack"><h3 class="panel__title">Crops</h3><div class="cluster">${p.crops.map(cropChip).join('')}</div></div>`,
    );
  if (p.targets.length)
    out.push(
      `<div class="stack"><h3 class="panel__title">Targets</h3><div class="cluster">${p.targets.map((t) => `<a class="chip" href="/products/?target=${t}">${esc(ctx.targets.get(t).label)}</a>`).join('')}</div></div>`,
    );
  return out.length
    ? `<section class="stack" aria-labelledby="ct-h"><h2 class="visually-hidden" id="ct-h">Crops and targets</h2>${out.join('')}</section>`
    : '';
}

export function related(p, ctx) {
  const score = (o) => {
    if (o.slug === p.slug) return 0;
    const t = o.targets.filter((x) => p.targets.includes(x)).length * 3,
      c = o.cropGroups.filter((x) => p.cropGroups.includes(x) && x !== 'all').length;
    return (
      (t && c ? t + c : t + c * 0.5) +
      (o.category === p.category ? 1 : 0.2) * (t || c ? 1 : 0.1) +
      (o.featured ? 0.1 : 0)
    );
  };
  return ctx.products
    .filter((o) => o.slug !== p.slug && !o.restricted)
    .map((o) => [o, score(o)])
    .filter(([, s]) => s > 0.6)
    .sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name))
    .slice(0, 4)
    .map(([o]) => o);
}

export const statement = () =>
  `<p class="statement">${use('i-alert')}<span><strong>Always read the label.</strong> ${esc(SAFE_USE.replace('Always read and follow the product label before use. ', ''))}</span></p>`;

/* ------------------------------------------------------------------ JSON-LD */
export function orgGraph(site, base) {
  const a = site.address;
  const hours = site.hours.map((h) => ({
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: h.schema_days,
    opens: h.opens,
    closes: h.closes,
  }));
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${base}/#org`,
        name: site.legal_name,
        alternateName: 'UCCL',
        url: `${base}/`,
        logo: `${base}/assets/img/brand/uccl-logo.png`,
        slogan: site.tagline,
        sameAs: Object.values(site.social),
        email: site.email.primary,
        telephone: site.phones.primary.e164,
      },
      {
        '@type': 'LocalBusiness',
        '@id': `${base}/#local`,
        name: site.legal_name,
        url: `${base}/`,
        image: `${base}/assets/img/brand/uccl-logo.png`,
        telephone: site.phones.primary.e164,
        email: site.email.primary,
        parentOrganization: { '@id': `${base}/#org` },
        address: {
          '@type': 'PostalAddress',
          streetAddress: a.street,
          addressLocality: a.locality,
          addressRegion: a.region,
          addressCountry: a.country_code,
        },
        ...(a.lat != null ? { geo: { '@type': 'GeoCoordinates', latitude: a.lat, longitude: a.lng } } : {}),
        openingHoursSpecification: hours,
      },
      {
        '@type': 'WebSite',
        '@id': `${base}/#site`,
        url: `${base}/`,
        name: site.legal_name,
        publisher: { '@id': `${base}/#org` },
        inLanguage: 'en-UG',
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${base}/products/?q={search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}
export const breadcrumbLd = (items, base) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: it[0],
    ...(it[1] ? { item: base + it[1] } : {}),
  })),
});
export function productLd(p, base, site) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.summary,
    sku: p.id,
    category: p.cat.label,
    url: `${base}${p.url}`,
    ...(p.images[0]
      ? { image: p.images.map((i) => base + i.src) }
      : { image: `${base}/assets/img/og/og-products.png` }),
    ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand } } : {}),
    ...(p.manufacturer ? { manufacturer: { '@type': 'Organization', name: p.manufacturer } } : {}),
  };
}
export const articleLd = (n, base, site) => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: n.title,
  description: n.excerpt,
  ...(n.date ? { datePublished: n.date } : {}),
  inLanguage: 'en-UG',
  mainEntityOfPage: `${base}/news/${n.slug}/`,
  image: `${base}/assets/img/og/og-news.png`,
  author: { '@type': 'Organization', name: site.legal_name },
  publisher: { '@id': `${base}/#org` },
});
