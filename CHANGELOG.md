# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

### Changed

- Copy updates requested by UCCL: hero and stat text now say "foliar and granular fertilisers" instead of "foliar nutrition"; the home
  solutions heading reads "Crop Protection, Hybrid Seed & Field Agronomy"; the Crop Protection card covers plantation and field crops,
  vegetables and ornamentals; the Seeds & Plant Nutrition card adds vegetable seeds and granular fertilisers; the About intro says
  "genuine crop protection products".
- Partner brand DuPont replaced by Corteva Agriscience (logo and name).

### Removed

- 14 products UCCL does not deal in: ALTO, Atracel, Broadstrike, Bullet SC, CECECE, CHORUS, Command, CONSENTO, CROPFIT, Cropzine,
  CYPERCEL, Delfan Plus, DIVIDEND, El MCPA (111 → 97 products). Also removed the now-empty "Growth regulators" sub-group and the
  "Lodging control" target on the wheat page, and the matching QA expectations.

## [1.1.0] — 2026-12-07

### Added

- Product photos for 17 of the 111 products, taken from UCCL's own Facebook page photos (see `CONTENT_TODO.md` B7 for the list and the
  caveats). Catalogue cards use a square frame shared with the fallback tile so rows stay level; product pages show the photo large with a
  short "pack size and artwork may differ" note. Responsive `srcset`, intrinsic dimensions, lazy loading on cards and `fetchpriority="high"`
  on the product page photo.
- `images[].variants` and `images[].source` in the product schema.
- Audit: `srcset` files must exist, and the page-weight check now counts the largest photo candidate (new sample: `/products/dekalb-dk-8031/`).

### Fixed

- `npm run lint` skipped the `tools/` folder because ESLint 8 does not pick up `.mjs` without `--ext`.

## [1.0.0] — 2026-12-07

First production build of the redesigned UCCL website (spec UCCL-WEB-SPEC-001 v2.0).

### Added

- Static build pipeline with zero dependencies: template engine, JSON-Schema data validation, content-hashed CSS/JS, critical-CSS inlining,
  search index, sitemap, robots, web manifest, service worker and a generated `.htaccess` (HTTPS, 301 redirects, CSP, security headers, caching).
- 151 pages: Home, catalogue, 7 category pages, 111 product pages, 12 crop pages, 5 news items, Safety, Services, Dealers, Order list,
  About, Contact, Privacy, Terms, 404, Offline, Thanks and an internal style guide.
- Search-led catalogue: instant search with synonyms (`rust`, `cbd`, `dk777`…), crop/problem finder, live-count facets with shareable URLs,
  mobile bottom-sheet filters.
- Order list (kept in the visitor's browser) with a quote request form and a WhatsApp hand-off; payments interface present but switched off.
- Contact, enquiry, booking and season-alert forms with inline validation, honeypot, minimum fill time, rate limit and safe fallbacks.
- Safety library with searchable label/SDS table, anti-counterfeit module, mandatory safe-use statement on every pesticide page.
- Accessibility: WCAG 2.2 AA design, focus management for every dialog, 44 px touch targets on touch screens, reduced-motion/transparency/contrast support.
- `tools/check.mjs` QA audit and `tools/serve.mjs` local server.

### Fixed during QA

- Required consent checkboxes were never enforced (an unchecked box compared as the truthy string `"false"`).
- Dynamically created focus targets (form success card, failure alert) ignored `tabindex`, so focus was lost after submitting.
- Header: nav wrapped and overflowed between 1024 and 1440 px, the search magnifier rendered as a filled dot, and the menu button left the screen at 320 px.
- Mega-menu panel is now next in tab order after its button.
- Header no longer stays pinned open for touch users after a drawer closes.
- Action bar reappears when an item is added so the new count is visible.
- Translucent header and action bar were too see-through over dark sections (contrast).
- Dev server cached an outdated CSP hash after a rebuild.
