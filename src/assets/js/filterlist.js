import { $, $$, norm, announce, fmt, debounce } from './util.js';
import { S } from './strings.js';

// Generic client-side filter for lists that are already in the HTML (safety documents, dealers).
for (const root of $$('[data-filter-list]')) {
  const input = $('[data-filter-input]', root),
    selects = $$('[data-filter-select]', root),
    items = $$('[data-filter-item]', root);
  const count = $('[data-filter-count]', root),
    empty = $('[data-filter-empty]', root);
  const key = root.dataset.filterList === 'dealers' ? S.dealersShown : S.docsShown;
  const run = () => {
    const q = input ? norm(input.value) : '';
    let n = 0;
    for (const it of items) {
      const okText = !q || q.split(' ').every((w) => it.dataset.text.includes(w));
      const okSel = selects.every((s) => !s.value || it.dataset[s.dataset.filterSelect] === s.value);
      it.hidden = !(okText && okSel);
      if (!it.hidden) n++;
    }
    if (count) count.textContent = fmt(key, { n });
    if (empty) empty.hidden = n > 0;
    announce(fmt(key, { n }));
  };
  input && input.addEventListener('input', debounce(run, 120));
  for (const s of selects) s.addEventListener('change', run);
}
