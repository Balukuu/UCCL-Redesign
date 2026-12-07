import { $, h } from './util.js';
import { url } from './config.js';
import { track } from './analytics.js';

// Homepage finder: choose a crop, a problem, or both → /products/?crop=…&target=…
const form = $('[data-finder]');
const crop = $('#finder-crop');
const problem = $('#finder-problem');
const submitLabel = $('[data-finder-label]', form);
const statusEl = $('[data-finder-status]', form);

let data = [];
try {
  data = JSON.parse($('#finder-data').textContent).crops;
} catch {
  data = [];
}

if (form && crop && problem && data.length) {
  const placeholder = (text) => h('option', { value: '', text });

  // Deduplicated sorted list of all problems when no crop is chosen yet
  const allProblems = [...new Map(data.flatMap((c) => c.problems).map((p) => [p.slug, p])).values()].sort((a, b) =>
    a.label.localeCompare(b.label),
  );

  const updateSummary = () => {
    const c = data.find((x) => x.slug === crop.value);
    const p = c ? c.problems.find((x) => x.slug === problem.value) : null;
    if (c && p) {
      if (submitLabel) submitLabel.textContent = `View ${p.count} ${p.count === 1 ? 'Product' : 'Products'}`;
      if (statusEl) statusEl.textContent = `${p.count} registered ${p.count === 1 ? 'solution' : 'solutions'} for ${c.label} · ${p.label}`;
    } else if (c) {
      if (submitLabel) submitLabel.textContent = `View ${c.count} ${c.count === 1 ? 'Product' : 'Products'}`;
      if (statusEl) statusEl.textContent = `${c.count} registered products for ${c.label}`;
    } else if (problem.value) {
      const label = allProblems.find((x) => x.slug === problem.value)?.label || 'this problem';
      if (submitLabel) submitLabel.textContent = 'Find Products';
      if (statusEl) statusEl.textContent = `Showing products targeting ${label}`;
    } else {
      if (submitLabel) submitLabel.textContent = 'Find Products';
      if (statusEl) statusEl.textContent = 'Pick a crop, a problem, or both to filter our catalogue.';
    }
  };

  const fillProblems = () => {
    const prev = problem.value;
    const c = data.find((x) => x.slug === crop.value);
    const list = c ? c.problems : allProblems;
    problem.replaceChildren(
      placeholder(c ? `Any ${c.label.toLowerCase()} problem` : 'Any pest, disease or weed'),
      ...list.map((p) => h('option', { value: p.slug, text: c ? `${p.label} (${p.count})` : p.label })),
    );
    problem.disabled = false;
    if (prev && list.some((p) => p.slug === prev)) problem.value = prev;
    updateSummary();
  };

  crop.addEventListener('change', fillProblems);
  problem.addEventListener('change', updateSummary);
  fillProblems();

  form.addEventListener('submit', (e) => {
    track('finder_submit', { crop: crop.value || 'any', problem: problem.value || 'any' });
    // Build a clean URL without empty query params
    e.preventDefault();
    const params = new URLSearchParams();
    if (crop.value) params.set('crop', crop.value);
    if (problem.value) params.set('target', problem.value);
    const qs = params.toString();
    location.href = url(qs ? `/products/?${qs}` : '/products/');
  });
}
