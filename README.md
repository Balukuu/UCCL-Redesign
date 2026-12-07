# Uganda Crop Care Limited — website

A static, mobile-first, search-led product catalogue and order front-end for UCCL (Kampala).
**Find → Check → Order → Pay → Collect.** Semantic HTML, modern CSS and vanilla ES modules.
No framework, no runtime dependencies, no third-party scripts (Leaflet loads only when a visitor asks for a map).

Spec: `UCCL-WEB-SPEC-001 v2.0`. Anything the spec could not supply is logged in [`CONTENT_TODO.md`](CONTENT_TODO.md).

## Requirements

Node.js **20 or newer**. The build and the QA script have **zero npm dependencies**; `npm install` is only needed for the optional linters.

## Quick start

```bash
npm run build      # src/ → dist/ (validates all data first; fails loudly on any error)
npm run check      # audits dist/: links, SEO, content rules, search tests, budgets, contrast
npm run serve      # http://localhost:4173 with the real CSP and the legacy 301 redirects
npm start          # build + serve
```

`node tools/serve.mjs --mock-forms` also exposes `POST /__mock/forms`, for testing form success states locally
(point `FORM_ENDPOINT` at it; set `MOCK_FAIL=1` to test the failure path).

## Layout

```
src/
  pages/        hand-written pages (first line: <!--meta {…} --> with path, title, description…)
  templates/    product, category, crop and article templates (one page per record)
  partials/     header, footer, drawers, icon sprite, forms, anti-counterfeit module
  assets/       css/ (layered, tokens first), js/ (ES modules), img/, docs/ (label and SDS PDFs)
  data/         ALL content: products, taxonomy, crops, news, dealers, site settings, UI strings
  data/schema/  JSON Schemas; the build validates every data file against them
  sw.js         service-worker template (build fills in the version and shell list)
tools/          build.mjs, check.mjs, serve.mjs and lib/
dist/           build output: upload this folder
```

Nothing under `src/pages` needs editing to change a product: pages are generated from `src/data/*.json`.

## Editing content

| To change…                                               | Edit                                            |
| -------------------------------------------------------- | ----------------------------------------------- |
| A product, its crops/targets, pack sizes, safety fields  | `src/data/products.json`                        |
| Categories, crops, problems (targets), brands            | `src/data/taxonomy.json`, `src/data/crops.json` |
| News and farm tips                                       | `src/data/news.json`                            |
| Dealers (add lat/lng to enable the map)                  | `src/data/dealers.json`                         |
| Phones, address, hours, social links, partners, switches | `src/data/site.json`                            |
| Button, toast and error wording used by JavaScript       | `src/data/strings.en.json`                      |
| Synonyms for search ("cbd", "faw", "weedkiller"…)        | `src/data/synonyms.json`                        |

After editing, run `npm run build && npm run check`. The build refuses to produce output if any record breaks its schema,
references an unknown crop/target/brand, or if any internal link would be dead.

**Adding a label or SDS:** put the PDF in `src/assets/docs/`, then set `documents.label` / `documents.sds` on the product to
`/assets/docs/<file>.pdf`. The page switches from a "Request" button to a "Download" button (with file size) automatically.
Until then, the button opens the enquiry form pre-filled for that product, so there are no dead buttons.

**Adding a product photo:** save two or three WebP renditions in `src/assets/img/products/` (about 520 px and 1000 px on the long side),
then fill the product's `images` list with the large one as `src`, the smaller ones under `variants` (with their widths), an `alt` that
describes what the photo shows, and the pixel size of the large file. Cards use the small file, the product page the large one, and
products without a photo keep the "Pack photo coming soon" tile. `npm run check` fails if a listed file is missing.

**Never invent product facts.** Leave a field `null` and it is simply not rendered (the page never prints "null").
Flag anything uncertain with `"review": ["…"]` on the record; the build keeps a list of them.

## Configuration (`src/data/site.json` → `config`)

| Key                                                            | Meaning                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FORM_ENDPOINT`                                                | HTTPS URL that accepts a JSON `POST` (Formspree, Basin, Getform, a small serverless function…). Also settable per build: `FORM_ENDPOINT=https://… npm run build`. **Empty by default:** forms then show a polite WhatsApp/phone fallback and never pretend to send. |
| `PAYMENTS_ENABLED`                                             | `false`. The payment interface is in place (`assets/js/payments.js`) but off; orders are confirmed by the team.                                                                                                                                                     |
| `SHOW_PRICES`                                                  | `false`. Prices render only when `SHOW_PRICES` is on **and** a product has `price_ugx`.                                                                                                                                                                             |
| `ANALYTICS_PROVIDER` / `ANALYTICS_SCRIPT` / `ANALYTICS_DOMAIN` | Cookieless, Plausible-style. No-op unless set. Names, phones and emails are never sent.                                                                                                                                                                             |
| `GOOGLE_SITE_VERIFICATION`                                     | Adds the Search Console meta tag.                                                                                                                                                                                                                                   |

The form payload is `{ form, route, _subject, _replyto, fields, meta }`. The Content-Security-Policy is generated at build time and
automatically includes the origin of `FORM_ENDPOINT` and `ANALYTICS_SCRIPT`, so setting them is enough.

## Deploying (Apache / cPanel)

1. `npm run build`, then upload the **contents of `dist/`** to the web root (including the dot-file `.htaccess`).
2. Confirm HTTPS works on the live domain. The `.htaccess` already redirects HTTP → HTTPS, sends the 7 legacy URLs
   (`/about-us`, `/contact-us`, `/fungicides`, `/herbicides`, `/insecticides`, `/foliar`, `/other-products`) to their new pages with a 301,
   sets the security headers and CSP, caches fingerprinted files for a year, and blocks `/tools`, `/src` and dot-files.
3. **Only after step 2**, rebuild with `HSTS=1 npm run build` and re-upload, to switch on `Strict-Transport-Security`.
   (HSTS is off by default because it cannot be undone quickly if HTTPS is misconfigured.)
4. If the host is not Apache, the same rules need translating (headers, redirects, `404.html`, `Cache-Control`). The CSP string is in the generated `.htaccess`.
5. Search Console: add the property, verify (`GOOGLE_SITE_VERIFICATION` or DNS), submit `https://www.uccl.co.ug/sitemap.xml`,
   then use _URL inspection_ on `/`, `/products/` and one product page.

The service worker (`/sw.js`) caches the app shell and recently viewed pages for offline reading. Forms are never queued.
Its cache version changes with every build, so returning visitors always pick up new content.

## Quality gates

`npm run check` fails the build on: schema errors, broken links or fragments, missing sprite icons, titles over 60 or descriptions outside
120–155 characters, duplicate titles, not exactly one `<h1>`, skipped heading levels, images without alt/dimensions, banned strings
(wrong country, known typos, `null`/`undefined` in text, market-share blocks), invalid JSON-LD (`offers`/`aggregateRating` are forbidden),
unsafe CSP or inline handlers, missing mandatory safe-use statement on any pesticide page, JS/CSS/page-weight budgets,
WCAG contrast of every colour pair in use, and the spec's search and finder acceptance tests.

Optional lint/format (needs `npm install`): `npm run lint`, `npm run format`.

## Design notes

- Mobile-first. 320 px up; the header collapses in stages (drawer < 1180 px, search icon < 1440 px).
- System font stack: zero font requests and no layout shift.
- Motion uses springs that start from the current value and carry the finger's velocity (`assets/js/motion.js`, `sheet.js`);
  every sheet is a native `<dialog>`, can be dragged and thrown, and falls back to a cross-fade for `prefers-reduced-motion`.
- Progressive enhancement: without JavaScript the finder is a normal GET form, catalogue cards are server-rendered, and forms fall back to `mailto:`.
- `/styleguide.html` (noindex) renders every component with the production CSS.

## Safety and compliance

Every pesticide page carries the mandatory "Always read the label" statement, links to `/safety/`, and shows the product's own safety fields only
when they exist. `restricted_use` products hide the quick WhatsApp order. First-aid text on `/safety/` is generic and **needs review by UCCL's
compliance lead before launch** (see `CONTENT_TODO.md`). The DK 777 "up to 25% more yield" line is shown as UCCL campaign wording and is flagged
`needs_confirmation`.
