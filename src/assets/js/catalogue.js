import { $, $$, h, icon, debounce, announce, fmt } from './util.js';
import { loadIndex } from './search.js';
import { search } from './search-core.js';
import { createSheet } from './sheet.js';
import { track } from './analytics.js';
import { S } from './strings.js';

const root = $('[data-catalogue]');
if (root) {
  const FACETS = ['category', 'sub', 'crop', 'target', 'brand'];
  const resultsEl = $('#results'),
    facetsForm = $('#facets'),
    chipsEl = $('#active-filters'),
    countEl = $('#result-count');
  const emptyEl = $('#empty'),
    qInput = $('#catalogue-q'),
    sortEl = $('#sort');
  const cards = $$('.product-card', resultsEl).map((el, i) => {
    const d = el.dataset,
      set = (s) => new Set((s || '').split(' ').filter(Boolean));
    return {
      el,
      i,
      slug: d.slug,
      name: d.name,
      cat: d.cat,
      sub: d.sub || '',
      brand: d.brand || '',
      crops: set(d.crops),
      targets: set(d.targets),
      pairs: d.pairs ? set(d.pairs) : null,
      catRank: Number(d.catRank),
      text: el.textContent.toLowerCase(),
    };
  });
  const bySlug = new Map(cards.map((c) => [c.slug, c]));
  let state = { category: [], sub: [], crop: [], target: [], brand: [], q: '', sort: 'az' };
  let hits = null; // Map slug -> score, when a text query is active

  const read = () => {
    const p = new URLSearchParams(location.search);
    const s = { q: (p.get('q') || '').trim(), sort: p.get('sort') || '' };
    for (const f of FACETS)
      s[f] = p
        .getAll(f)
        .flatMap((v) => v.split(','))
        .filter(Boolean);
    s.sort = ['az', 'category', 'relevance'].includes(s.sort) ? s.sort : s.q ? 'relevance' : 'az';
    return s;
  };
  const write = (push) => {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    for (const f of FACETS) for (const v of state[f]) p.append(f, v);
    if (state.sort !== (state.q ? 'relevance' : 'az')) p.set('sort', state.sort);
    const url = location.pathname + (p.toString() ? `?${p}` : '');
    history[push ? 'pushState' : 'replaceState'](null, '', url);
  };

  function matches(c, skip) {
    const f = (name, val) => skip === name || !state[name].length || state[name].includes(val);
    if (!f('category', c.cat) || !f('sub', c.sub) || !f('brand', c.brand)) return false;
    const wantC = skip === 'crop' ? [] : state.crop,
      wantT = skip === 'target' ? [] : state.target;
    if (wantC.length && wantT.length) {
      if (c.pairs) return wantC.some((cr) => wantT.some((t) => c.pairs.has(`${cr}:${t}`)));
      return wantC.some((cr) => c.crops.has(cr)) && wantT.some((t) => c.targets.has(t));
    }
    if (wantC.length && !wantC.some((cr) => c.crops.has(cr))) return false;
    if (wantT.length && !wantT.some((t) => c.targets.has(t))) return false;
    if (
      state.q &&
      skip !== 'q' &&
      !(hits
        ? hits.has(c.slug)
        : state.q
            .toLowerCase()
            .split(/\s+/)
            .every((w) => c.text.includes(w)))
    )
      return false;
    return true;
  }

  function apply() {
    const visible = cards.filter((c) => matches(c));
    const vis = new Set(visible);
    for (const c of cards) c.el.classList.toggle('is-hidden', !vis.has(c));
    // Reorder the DOM itself so tab order matches visual order
    const cmp =
      state.sort === 'relevance' && hits
        ? (a, b) => (hits.get(b.slug) || 0) - (hits.get(a.slug) || 0) || a.name.localeCompare(b.name)
        : state.sort === 'category'
          ? (a, b) => a.catRank - b.catRank || a.name.localeCompare(b.name)
          : (a, b) => a.name.localeCompare(b.name);
    resultsEl.append(...[...cards].sort(cmp).map((c) => c.el));
    const n = visible.length;
    countEl.textContent = n === 0 ? S.resultCountNone : n === 1 ? S.resultCountOne : fmt(S.resultCount, { n });
    emptyEl.hidden = n > 0;
    resultsEl.hidden = n === 0;
    paintFacets();
    paintChips();
    sortEl.value = state.sort;
    return n;
  }
  const announceCount = debounce(
    (n) => announce(n === 0 ? S.resultAnnounceNone : n === 1 ? S.resultAnnounceOne : fmt(S.resultAnnounce, { n })),
    250,
  );

  function paintFacets() {
    for (const input of $$('input[data-facet]', facetsForm)) {
      const f = input.dataset.facet,
        v = input.value;
      input.checked = state[f].includes(v);
      const n = cards.filter(
        (c) =>
          matches(c, f) &&
          (f === 'crop'
            ? c.crops.has(v)
            : f === 'target'
              ? c.targets.has(v)
              : f === 'category'
                ? c.cat === v
                : f === 'sub'
                  ? c.sub === v
                  : c.brand === v),
      ).length;
      const lab = input.closest('.check');
      $('[data-count]', lab).textContent = String(n);
      lab.classList.toggle('is-empty', n === 0 && !input.checked);
      input.disabled = n === 0 && !input.checked;
    }
  }
  function paintChips() {
    const chips = [];
    for (const f of FACETS)
      for (const v of state[f]) {
        const input = $(`input[data-facet="${f}"][value="${CSS.escape(v)}"]`, facetsForm);
        const label = input ? input.dataset.label : v;
        chips.push(
          h(
            'span',
            { class: 'chip chip--removable' },
            label,
            h(
              'button',
              {
                class: 'chip__x',
                type: 'button',
                'data-remove-facet': f,
                'data-value': v,
                'aria-label': fmt(S.removeFilter, { label }),
              },
              icon('i-close', 'icon icon--xs'),
            ),
          ),
        );
      }
    if (state.q)
      chips.push(
        h(
          'span',
          { class: 'chip chip--removable' },
          `“${state.q}”`,
          h(
            'button',
            {
              class: 'chip__x',
              type: 'button',
              'data-remove-q': '',
              'aria-label': fmt(S.removeFilter, { label: state.q }),
            },
            icon('i-close', 'icon icon--xs'),
          ),
        ),
      );
    if (chips.length)
      chips.push(
        h('button', { class: 'btn btn--ghost btn--sm', type: 'button', 'data-clear-filters': '', text: S.clearAll }),
      );
    chipsEl.replaceChildren(...chips);
    for (const b of $$('[data-clear-filters]')) b.hidden = !chips.length && !b.closest('#active-filters');
  }

  async function runQuery() {
    if (!state.q) {
      hits = null;
      return;
    }
    try {
      const idx = await loadIndex();
      hits = new Map(search(idx, state.q).map((r) => [r.rec.s, r.score]));
    } catch {
      hits = null;
    }
  }
  const update = async (push) => {
    await runQuery();
    const n = apply();
    write(push);
    announceCount(n);
    return n;
  };

  // Events
  facetsForm.addEventListener('change', (e) => {
    const input = e.target.closest('input[data-facet]');
    if (!input) return;
    const f = input.dataset.facet,
      v = input.value;
    state[f] = input.checked ? [...state[f], v] : state[f].filter((x) => x !== v);
    if (input.checked) track('filter_apply', { facet: f, value: v });
    update(true);
  });
  const commitQuery = debounce(async () => {
    state.q = qInput.value.trim();
    if (state.q && state.sort === 'az') state.sort = 'relevance';
    if (!state.q && state.sort === 'relevance') state.sort = 'az';
    const n = await update(false);
    if (state.q) track('search', { query: state.q.slice(0, 40), result_count: n });
  }, 150);
  qInput.addEventListener('input', commitQuery);
  qInput.closest('form').addEventListener('submit', (e) => e.preventDefault());
  sortEl.addEventListener('change', () => {
    state.sort = sortEl.value;
    update(true);
  });
  root.addEventListener('click', (e) => {
    const rf = e.target.closest('[data-remove-facet]');
    if (rf) {
      const f = rf.dataset.removeFacet;
      state[f] = state[f].filter((x) => x !== rf.dataset.value);
      update(true);
      return;
    }
    if (e.target.closest('[data-remove-q]')) {
      state.q = '';
      qInput.value = '';
      state.sort = 'az';
      update(true);
      return;
    }
    if (e.target.closest('[data-clear-filters]')) {
      state = { category: [], sub: [], crop: [], target: [], brand: [], q: '', sort: 'az' };
      qInput.value = '';
      update(true);
    }
  });
  addEventListener('popstate', () => {
    state = read();
    qInput.value = state.q;
    update(false);
  });

  // Facets live in a sidebar on desktop and in a bottom sheet on phones
  const side = $('#facets-side'),
    slot = $('#filters-slot'),
    dlg = $('#filters-sheet');
  const sheet = dlg && createSheet(dlg);
  const mq = matchMedia('(min-width: 1024px)');
  const place = () => (mq.matches ? side : slot).append(facetsForm);
  mq.addEventListener('change', () => {
    place();
    if (mq.matches && sheet && sheet.isOpen) sheet.close();
  });
  place();
  $$('[data-open-filters]').forEach((b) => b.addEventListener('click', () => sheet && sheet.open(b)));

  state = read();
  qInput.value = state.q;
  update(false).then(() => {
    const rec = new URLSearchParams(location.search);
    if (rec.get('q'))
      track('search', { query: state.q.slice(0, 40), result_count: cards.filter((c) => matches(c)).length });
  });
  if (bySlug.size !== cards.length) console.warn('duplicate product cards');
}
