// Loads and validates every data file. Shared by build.mjs and check.mjs.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { validate } from './schema.mjs';

export const ROOT = join(import.meta.dirname, '..', '..');
export const SRC = join(ROOT, 'src');
const read = (f) => JSON.parse(readFileSync(join(SRC, 'data', f), 'utf8'));
const schema = (f) => JSON.parse(readFileSync(join(SRC, 'data', 'schema', f), 'utf8'));

export function loadData() {
  const errors = [];
  const d = {
    products: read('products.json'),
    taxonomy: read('taxonomy.json'),
    crops: read('crops.json'),
    news: read('news.json'),
    synonyms: read('synonyms.json'),
    dealers: read('dealers.json'),
    site: read('site.json'),
    strings: read('strings.en.json'),
  };
  const check = (name, value, file) => validate(value, schema(file), name).forEach((e) => errors.push(`${name}: ${e}`));
  d.products.forEach((p, i) =>
    validate(p, schema('product.schema.json'), `products[${i}:${p.slug}]`).forEach((e) => errors.push(e)),
  );
  check('news', d.news, 'news.schema.json');
  check('dealers', d.dealers, 'dealers.schema.json');
  check('crops', d.crops, 'crops.schema.json');
  check('taxonomy', d.taxonomy, 'taxonomy.schema.json');
  check('site', d.site, 'site.schema.json');

  const tax = d.taxonomy;
  const cats = new Map(tax.categories.map((c) => [c.id, c]));
  const cropMap = new Map(tax.crops.map((c) => [c.slug, c]));
  const targetMap = new Map(tax.targets.map((t) => [t.slug, t]));
  const pageSlugs = new Set(tax.crop_pages.map((c) => c.slug));
  const seenSlug = new Set(),
    seenId = new Set();
  const reserved = new Set(['index', ...tax.categories.map((c) => c.slug)]);
  for (const p of d.products) {
    const w = `product "${p.slug}"`;
    if (seenSlug.has(p.slug)) errors.push(`${w}: duplicate slug`);
    seenSlug.add(p.slug);
    if (seenId.has(p.id)) errors.push(`${w}: duplicate id ${p.id}`);
    seenId.add(p.id);
    if (reserved.has(p.slug)) errors.push(`${w}: slug collides with a category page`);
    const cat = cats.get(p.category);
    if (p.subgroup && !(cat && cat.subgroups.some((s) => s.id === p.subgroup)))
      errors.push(`${w}: unknown subgroup "${p.subgroup}" for ${p.category}`);
    if (p.brand && !tax.brands.some((b) => b.label === p.brand))
      errors.push(`${w}: brand "${p.brand}" missing from taxonomy.brands`);
    for (const c of p.crops) if (!cropMap.has(c)) errors.push(`${w}: unknown crop "${c}" (add it to taxonomy.json)`);
    for (const t of p.targets)
      if (!targetMap.has(t)) errors.push(`${w}: unknown target "${t}" (add it to taxonomy.json)`);
    if (p.uses) {
      const uc = new Set(p.uses.flatMap((u) => u.crops)),
        ut = new Set(p.uses.flatMap((u) => u.targets));
      if ([...uc].sort().join() !== [...p.crops].sort().join())
        errors.push(`${w}: "crops" must equal the union of "uses[].crops"`);
      if ([...ut].sort().join() !== [...p.targets].sort().join())
        errors.push(`${w}: "targets" must equal the union of "uses[].targets"`);
    }
    for (const kind of ['label', 'sds']) {
      const f = p.documents[kind];
      if (f && !existsSync(join(SRC, f))) errors.push(`${w}: documents.${kind} points to a missing file (${f})`);
      else if (f) p.documents[`${kind}_bytes`] = statSync(join(SRC, f)).size;
    }
  }
  const slugSet = new Set(d.products.map((p) => p.slug));
  for (const [slug, c] of Object.entries(d.crops.crops)) {
    if (!pageSlugs.has(slug)) errors.push(`crops.json: "${slug}" is not a crop page in taxonomy.crop_pages`);
    for (const g of c.groups)
      for (const pr of g.problems) {
        if (!targetMap.has(pr.target)) errors.push(`crops.json ${slug}: unknown target "${pr.target}"`);
        for (const s of pr.featured)
          if (!slugSet.has(s)) errors.push(`crops.json ${slug}/${pr.target}: unknown product "${s}"`);
      }
    if (c.tips && !d.news.some((n) => n.slug === c.tips))
      errors.push(`crops.json ${slug}: tips article "${c.tips}" not found in news.json`);
  }
  for (const page of tax.crop_pages)
    if (!d.crops.crops[page.slug]) errors.push(`crops.json: missing entry for crop page "${page.slug}"`);
  const newsSlugs = new Set();
  for (const n of d.news) {
    if (newsSlugs.has(n.slug)) errors.push(`news "${n.slug}": duplicate slug`);
    newsSlugs.add(n.slug);
    for (const s of n.related_products || [])
      if (!slugSet.has(s)) errors.push(`news "${n.slug}": unknown related product "${s}"`);
    if (n.related_crop && !pageSlugs.has(n.related_crop))
      errors.push(`news "${n.slug}": unknown related crop page "${n.related_crop}"`);
  }
  for (const [word, syns] of Object.entries(d.synonyms))
    if (!Array.isArray(syns) || !syns.length) errors.push(`synonyms "${word}": must be a non-empty array`);
  return { data: d, errors };
}
