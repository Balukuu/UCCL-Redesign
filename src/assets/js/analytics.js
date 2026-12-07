import { config } from './config.js';
import { $$, store } from './util.js';

// Cookieless, privacy-friendly analytics (Plausible-style). No-op unless configured.
// Personal data (names, phone numbers, emails, free text) is never sent.
const BLOCKED = /name|phone|email|message|notes|address/i;
let ready = false;

export function initAnalytics() {
  const c = config();
  if (c.ANALYTICS_PROVIDER !== 'plausible' || !c.ANALYTICS_SCRIPT || ready) return;
  const s = document.createElement('script');
  s.defer = true;
  s.src = c.ANALYTICS_SCRIPT;
  s.dataset.domain = c.ANALYTICS_DOMAIN || location.hostname;
  if (c.ANALYTICS_INTEGRITY) {
    s.integrity = c.ANALYTICS_INTEGRITY;
    s.crossOrigin = 'anonymous';
  }
  document.head.append(s);
  window.plausible =
    window.plausible ||
    function () {
      (window.plausible.q = window.plausible.q || []).push(arguments);
    };
  ready = true;
}

export function track(event, props = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(props)) if (!BLOCKED.test(k) && v != null) clean[k] = String(v).slice(0, 80);
  if (store.get('uccl_debug')) console.debug('[analytics]', event, clean);
  if (typeof window.plausible === 'function') window.plausible(event, { props: clean });
}

// Delegated, passive tracking of calls, WhatsApp taps and document downloads
export function trackClicks() {
  document.addEventListener(
    'click',
    (e) => {
      const a = e.target.closest('a[href]');
      if (!a) return;
      const href = a.getAttribute('href');
      if (href.startsWith('tel:')) track('call_click');
      else if (href.includes('wa.me/')) track('whatsapp_click', { context: a.dataset.waContext || 'link' });
      else if (a.dataset.doc) track('document_download', { slug: a.dataset.slug, type: a.dataset.doc });
    },
    { passive: true },
  );
}
export { $$ };
