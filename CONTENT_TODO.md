# Content to-do (needs UCCL / client input)

The build deliberately **does not invent** prices, registration numbers, pack sizes, hazard data, dealers, staff or testimonials.
Where a fact was not supplied the page shows a safe fallback (for example a "Request label" button) and the gap is logged here.
Counts below are from `src/data/products.json` (111 products: 43 fungicides, 31 herbicides, 14 insecticides, 11 fertilisers, 5 seeds, 7 biologicals; 95 are pesticides).

## A. Blockers: resolve before public launch

| #   | What is needed                                                                                                                                                                           | Why / where it shows                                                                                                                                                                                                                                                                                                                                                                                   | Who                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| A1  | **Compliance review** of the generic text on `/safety/` (safe use, storage, first aid), `/privacy/` and `/terms/`                                                                        | Written as sensible generic copy, not legal advice. Pesticide content is regulated.                                                                                                                                                                                                                                                                                                                    | UCCL compliance lead, legal |
| A2  | **Form endpoint**: an HTTPS URL that accepts the JSON form `POST` (see README), set as `FORM_ENDPOINT` in `site.json`                                                                    | Until set, all forms show the WhatsApp/phone fallback instead of sending.                                                                                                                                                                                                                                                                                                                              | UCCL + developer            |
| A3  | **Confirm contact details**: primary number +256 742 333 474 (used for Call and WhatsApp), other numbers, `info@uccl.co.ug` / sales email, opening hours                                 | Shown in the header, footer, Contact page, every WhatsApp message and the JSON-LD.                                                                                                                                                                                                                                                                                                                     | UCCL                        |
| A4  | **Confirm the DK 777 yield claim**: "up to 25% more yield" is shown as _UCCL campaign wording_ and flagged `needs_confirmation`                                                          | Efficacy claims need a source (trial data or the seed company's own claim).                                                                                                                                                                                                                                                                                                                            | UCCL marketing              |
| A5  | **Confirm the crops for 14 insecticides** (FASTAC, FENDONA, REGENT, LAMBDACEL, CYPERCEL, HITCEL, STARCHLOR, TRICEL, PROACTIVE, IMIDACEL, WARRANT POWER, PROBENZOATE, CROPFIT, UPHOLD SC) | Their crops were **inferred** from the pests/type and flagged `review: ["crops"]`. Ten of them _do_ appear as crop chips on product pages, on crop pages and in the finder until confirmed or removed. Recommending a pesticide for a crop is a label claim, so please confirm each against its label. FENDONA, REGENT, HITCEL and STARCHLOR currently have no crop and so are absent from crop pages. | UCCL agronomist             |
| A6  | **Data Protection registration** (PDPO) number, and confirm retention periods                                                                                                            | `/privacy/` carries a TODO comment where it belongs.                                                                                                                                                                                                                                                                                                                                                   | UCCL                        |

## B. Product data (all products)

| #   | What                                                                               | Status                              | Notes                                                                                                                                                              |
| --- | ---------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B1  | **Labels (PDF)**                                                                   | 0 of 111 online                     | Drop PDFs in `src/assets/docs/`, then set `documents.label`. The page switches from "Request label" to "Download label" with file size.                            |
| B2  | **Safety data sheets (PDF)**                                                       | 0 of 111 online                     | Same, with `documents.sds`.                                                                                                                                        |
| B3  | **Registration numbers** (`registration_no`)                                       | 0 of 111                            | Required for pesticides; the spec forbids guessing.                                                                                                                |
| B4  | **Hazard fields**: signal word, GHS pictograms, WHO class, PHI (days), REI (hours) | empty for all 95 pesticides         | Product pages say "see the label" until filled. The `restricted_use` flag is `false` everywhere because nothing was supplied; **mark any restricted products**.    |
| B5  | **Pack sizes**                                                                     | 1 of 111 (DEKALB DK 777: 10 × 2 kg) |                                                                                                                                                                    |
| B6  | **Prices** (`price_ugx`)                                                           | 0 of 111                            | Hidden anyway (`SHOW_PRICES` is off). Decide the policy first.                                                                                                     |
| B7  | **Product photography**                                                            | 17 of 111                           | 94 products still show the "Pack photo coming soon" tile. Supply WebP/PNG, ideally 1200 px square on white, and add to `images`. See B7a for the 17 that have one. |
| B8  | **Manufacturer / brand per product**                                               | only the five DEKALB seeds          | Enables the brand filter.                                                                                                                                          |
| B9  | **Formulation** (EC, SC, WP…)                                                      | mostly empty                        |                                                                                                                                                                    |

### B7a. The 17 photos now on the site (taken from the UCCL Facebook page's Photos tab on 2026-12-07)

DEKALB DK 777, DK 8031, DKC 90-89 and DKC 80-33 · NutriBouy Setting & Fruiting · Synergizer NPK 08:32:04 · Fendona · Regent · Infinito ·
Nativo · Ridomil Gold · Alliette Flash · Hitcel · Integrity · Roundup Turbo · Stellar Star · Macromix.

- **Rights:** confirm UCCL owns these photos or may use them on its own site. Several show Bayer, BASF, Syngenta and Aglukon packs and
  may have come from the principals; ask them for approved pack shots if needed. Each image carries a `source` note in the data.
- **Quality:** Facebook serves resized copies (some only 540–760 px). They are fine for cards and the product page, but proper pack shots
  (white background, 1200 px square) would look better. Replacing one is a file swap plus a data edit (see the README).
- **Check each against the real pack before launch:**
  - The three DEKALB bag photos are warehouse shots with a camera timestamp, which I cropped off. DKC 90-89's right edge is hidden by the bag.
  - DKC 80-33 shows an older bag that names Monsanto.
  - The Stellar Star label names a BASF office in Zambia, so confirm it is the pack sold in Uganda.
  - Roundup Turbo shows an older label design ("Herbicide by Monsanto").
  - The Macromix photo is a 5 L Wuxal Macromix 24+24+18 container; confirm the record means that product.
  - The Hitcel label names its maker (Excel Crop Care). Nothing was copied into the data: `brand`, `manufacturer` and `registration_no` stay empty until UCCL confirms them (B3, B8).
  - The catalogue spells ALLIETTE; the pack says Aliette.
- **Not used:** Othello Top (the only photo is 264 px wide). Photos of people, events, certificates, promotional posters and crop close-ups.
- **On the page but not in the catalogue** (read from small thumbnails, so verify): Thabiti and Yara fertilisers, UltraPhos tablets,
  Lambdastar, Judo Plus, Zonex 10 SC, Mesurol, Confidor, Calypso, Actellic, Actara. Add them to the catalogue or confirm they are not sold.

## C. Records flagged for review (`"review"` in the data)

| Product(s)                                  | Question                                                                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **DEKALB DK 8033** and **DEKALB DKC 80-33** | Same hybrid under two names, or two products? Confirm the correct name.                                                                                             |
| **Sure Start** and **Sure Shot**            | Appear to be duplicates of each other. Confirm which is real.                                                                                                       |
| **Herbicide count**                         | The source material gave both 30 and 31 as the herbicide total. The catalogue lists 31; if Sure Start and Sure Shot are one product, the true count is 30. Confirm. |
| 14 insecticides                             | See **A5**.                                                                                                                                                         |
| **SERENADE**                                | No crops or diseases were supplied. The page says "Ask us which crops and diseases it is registered for" and the product is absent from crop pages.                 |
| **NPK Flower & Fruit**                      | Composition and active ingredients are missing (the only product without any).                                                                                      |
| **DEKALB DK 8031, DKC 90-89**               | Only the name and "hybrid maize seed" were supplied, so these pages are minimal (no traits, maturity or yield). Only DK 777 has highlights.                         |
| Crop **Cabbage**                            | Attached only to PROBENZOATE and CROPFIT (diamondback moth), following the spec's appendix note. No other product uses cabbage. Confirm.                            |

## D. Site content

| #   | What                                                                 | Notes                                                                                                                                                   |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **Dealer list** with address, phone, region/district and coordinates | Only the Kampala head office is listed. The Dealers page says "more dealers are being added". Add latitude/longitude to enable the lazy-loaded map.     |
| D2  | **About page**: mission, history, leadership                         | Only company facts from the old site are used; a TODO comment marks the gap. No staff or testimonials were invented.                                    |
| D3  | **Equipment range**                                                  | The Equipment category exists but has 0 products ("Contact us for our range").                                                                          |
| D4  | **News dates**                                                       | Items carry month-level dates only ("June 2026"). Supply exact dates and any extra articles.                                                            |
| D5  | **Partner brand logos**                                              | The 8 partner brands (Bayer, BASF, Syngenta, Chemtura, Sumitomo, DuPont, Arysta, Cheminova) show as text. Logos need each owner's permission and files. |
| D6  | **Services detail**                                                  | Training, farm visits and advice are described in one line each. Add scope, areas covered and any charges.                                              |
| D7  | **Crop-page tips**                                                   | Only maize has a tips article (DK 777 planting). More crops need agronomist-written tips.                                                               |
| D8  | **Season-alerts content**                                            | The form collects sign-ups; someone must own sending the alerts.                                                                                        |

## E. Brand and design assets

| #   | What                               | Notes                                                                                                                                    |
| --- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | **Vector logo (SVG)**              | The build uses the supplied raster logo. An SVG would be sharper and smaller.                                                            |
| E2  | **Official GHS pictogram artwork** | Pictograms render as numbered placeholders until licensed artwork is supplied.                                                           |
| E3  | **Brand colours**                  | Greens were sampled from the logo (primary `#009038`, deep `#0d3a21`) and the gold CTA is `#f4c430`. Confirm against UCCL's brand guide. |
| E4  | **Social preview images**          | Generated placeholders in `src/assets/img/og/`. Replace with photography.                                                                |

## F. Optional / later

- Analytics: choose a provider and set `ANALYTICS_*` (cookieless only; names, phones and emails are never sent).
- Online payments (mobile money, card): the interface exists and is off. Needs a provider and a policy decision.
- Swahili/Luganda translation: all UI strings are in `src/data/strings.en.json` so a second language is straightforward.
