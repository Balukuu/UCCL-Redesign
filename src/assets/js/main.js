import { $ } from './util.js';
import { initAnalytics, trackClicks } from './analytics.js';
import { initHeader } from './header.js';
import { initOrder } from './order.js';
import { initSearch } from './search.js';
import { initHeroSlider, initReveal } from './reveal.js';
import { url } from './config.js';
import { announce } from './util.js';
import { S } from './strings.js';

initAnalytics();
trackClicks();
initHeader();
initOrder();
initSearch();
initHeroSlider();
initReveal();

// Non-critical stylesheet (Home inlines its critical CSS and loads the rest here)
document.querySelectorAll('link[data-async]').forEach((l) => {
  l.media = 'all';
});

// Features load only where the page needs them
const features = [
  ['[data-finder]', () => import('./finder.js')],
  ['[data-catalogue]', () => import('./catalogue.js')],
  ['[data-order-page]', () => import('./orderpage.js')],
  ['form[data-form]', () => import('./forms.js')],
  ['[data-filter-list]', () => import('./filterlist.js')],
  ['[data-map]', () => import('./dealers.js')],
];
for (const [sel, load] of features) if ($(sel)) load().catch(() => {});

addEventListener('offline', () => announce(S.offline));

// Offline support (installable PWA, FR-19)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register(url('/sw.js')).catch(() => {}), { once: true });
}
