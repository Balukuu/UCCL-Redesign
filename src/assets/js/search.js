import { $, $$, h, debounce, fetchJSON, announce, fmt } from './util.js';
import { prepare, search } from './search-core.js';
import { config, url } from './config.js';
import { track } from './analytics.js';
import { S } from './strings.js';

let ready = null;
export function loadIndex() {
  if (!ready) {
    const c = config();
    ready = Promise.all([fetchJSON(c.searchIndex, 10000), fetchJSON(c.synonyms, 10000).catch(() => ({}))]).then(
      ([records, syn]) => prepare(records, syn),
    );
    ready.catch(() => {
      ready = null;
    });
  }
  return ready;
}

// Header search: combobox with suggestions. Enter (or "See all") goes to the catalogue with ?q=
export function initSearch() {
  for (const form of $$('[data-search]')) {
    const input = $('input[type="search"]', form),
      panel = $('.search__panel', form),
      list = $('.search__list', form),
      all = $('.search__all', form);
    if (!input || !panel) continue;
    let results = [],
      active = -1;
    const options = () => $$('.search__opt', list);
    const close = () => {
      panel.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      active = -1;
    };
    const setActive = (i) => {
      const o = options();
      if (!o.length) return;
      active = (i + o.length) % o.length;
      o.forEach((el, n) => el.setAttribute('aria-selected', String(n === active)));
      input.setAttribute('aria-activedescendant', o[active].id);
      o[active].scrollIntoView({ block: 'nearest' });
    };
    const render = (q) => {
      const items = results.slice(0, 6);
      list.replaceChildren(
        ...(items.length
          ? items.map((r, n) =>
              h(
                'li',
                { role: 'presentation' },
                h(
                  'a',
                  {
                    class: 'search__opt',
                    role: 'option',
                    id: `${form.id || 'sf'}-o${n}`,
                    href: url(`/products/${r.rec.s}/`),
                    'aria-selected': 'false',
                  },
                  h('span', { class: 'search__opt-name', text: r.rec.n }),
                  h('span', {
                    class: 'search__opt-meta',
                    text: [r.rec.c, r.rec.a].filter(Boolean).join(' · ').slice(0, 80),
                  }),
                ),
              ),
            )
          : [h('li', { class: 'search__empty', text: fmt(S.searchNone, { q }) })]),
      );
      all.textContent = fmt(S.searchAll, { q });
      all.href = url(`/products/?q=${encodeURIComponent(q)}`);
      all.hidden = !items.length;
      panel.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      announce(results.length ? fmt(S.searchCount, { n: Math.min(results.length, 6) }) : S.resultAnnounceNone);
    };
    const run = debounce(async () => {
      const q = input.value.trim();
      if (q.length < 2) {
        close();
        return;
      }
      try {
        const idx = await loadIndex();
        results = search(idx, q);
        render(q);
      } catch {
        list.replaceChildren(h('li', { class: 'search__empty', text: S.searchFailed }));
        all.hidden = true;
        panel.hidden = false;
      }
    }, 120);
    input.addEventListener('input', run);
    input.addEventListener('focus', () => {
      loadIndex().catch(() => {});
      if (input.value.trim().length >= 2) run();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (panel.hidden) run();
        else setActive(active + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive(active - 1);
      } else if (e.key === 'Escape') {
        if (!panel.hidden) {
          e.preventDefault();
          close();
        }
      } else if (e.key === 'Enter' && active >= 0) {
        e.preventDefault();
        options()[active].click();
      }
    });
    form.addEventListener('submit', () =>
      track('search', { query: input.value.trim().slice(0, 40), result_count: results.length }),
    );
    document.addEventListener('click', (e) => {
      if (!form.contains(e.target)) close();
    });
    form.addEventListener('focusout', (e) => {
      if (!form.contains(e.relatedTarget)) close();
    });
  }
}
