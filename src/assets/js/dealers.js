import { $, $$, h } from './util.js';
import { config } from './config.js';
import { S } from './strings.js';

// Map facade: Leaflet + OpenStreetMap are only fetched after the user presses "Load map".
for (const box of $$('[data-map]')) {
  const btn = $('[data-map-load]', box);
  if (!btn) continue;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.classList.add('is-loading');
    box.setAttribute('aria-busy', 'true');
    try {
      const c = config();
      await Promise.all([
        new Promise((res, rej) => {
          const l = h('link', { rel: 'stylesheet', href: c.assets.leafletCss });
          l.onload = res;
          l.onerror = rej;
          document.head.append(l);
        }),
        new Promise((res, rej) => {
          const s = document.createElement('script');
          s.src = c.assets.leafletJs;
          s.onload = res;
          s.onerror = rej;
          document.head.append(s);
        }),
      ]);
      const L = window.L;
      L.Icon.Default.imagePath = c.assets.leafletImages;
      const pins = $$('[data-lat]')
        .filter((el) => el.dataset.lat && el.dataset.lng)
        .map((el) => ({ lat: Number(el.dataset.lat), lng: Number(el.dataset.lng), name: el.dataset.name }));
      box.replaceChildren();
      box.removeAttribute('aria-busy');
      box.dataset.loaded = 'true';
      const map = L.map(box, { scrollWheelZoom: false }).setView([pins[0].lat, pins[0].lng], 14);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '© OpenStreetMap contributors',
      }).addTo(map);
      pins.forEach((p) => L.marker([p.lat, p.lng]).addTo(map).bindPopup(document.createTextNode(p.name)));
      if (pins.length > 1)
        map.fitBounds(
          pins.map((p) => [p.lat, p.lng]),
          { padding: [40, 40] },
        );
    } catch {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      box.removeAttribute('aria-busy');
      box.append(h('p', { class: 'muted', role: 'status', text: S.mapFail }));
    }
  });
}
