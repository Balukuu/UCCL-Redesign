export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function debounce(fn, ms = 150) {
  let t;
  const wrapped = (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
  wrapped.cancel = () => clearTimeout(t);
  return wrapped;
}

export const fmt = (str, vars = {}) => String(str).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

// Build DOM without innerHTML so user-entered text is always encoded.
export function h(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    // Anything that is an attribute (not a DOM property of the same name) goes through setAttribute:
    // `tabindex`, `role`, `aria-*`, `data-*`, `for`, `href` ... A property write would silently do nothing.
    else if (k === 'checked' || k === 'disabled' || k === 'hidden')
      node[k] = v; // boolean state: the property is the right API (and 'value' stays an attribute, as before)
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat())
    if (kid != null && kid !== false) node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return node;
}

export function icon(id, cls = 'icon') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

export async function fetchJSON(url, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// localStorage that never throws, with an in-memory fallback (private mode, blocked storage)
const mem = new Map();
export const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return mem.get(k) ?? null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      mem.set(k, v);
    }
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch {
      mem.delete(k);
    }
  },
};

let live;
export function announce(msg) {
  live = live || $('#live-status');
  if (!live) return;
  live.textContent = '';
  requestAnimationFrame(() => {
    live.textContent = msg;
  });
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const ugPhone = /^(?:\+?256|0)7\d{8}$/;
export const cleanPhone = (v) => v.replace(/[\s()-]/g, '');
export const toE164 = (v) => {
  const p = cleanPhone(v);
  return p.startsWith('0') ? `+256${p.slice(1)}` : p.startsWith('+') ? p : `+${p}`;
};
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const nf = new Intl.NumberFormat('en-UG');
export const dateFmt = new Intl.DateTimeFormat('en-UG', { day: 'numeric', month: 'long', year: 'numeric' });
