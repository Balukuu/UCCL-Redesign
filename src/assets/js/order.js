import { $, $$, h, icon, store, announce, fmt } from './util.js';
import { url } from './config.js';
import { createSheet } from './sheet.js';
import { track } from './analytics.js';
import { S } from './strings.js';

const KEY = 'uccl.order.v1';
let items = [];
try {
  items = JSON.parse(store.get(KEY) || '[]').filter((i) => i && i.slug && i.qty > 0);
} catch {
  items = [];
}
let drawer;

const save = () => {
  store.set(KEY, JSON.stringify(items));
  document.dispatchEvent(new CustomEvent('order:change'));
};
export const list = () => items.map((i) => ({ ...i }));
export const count = () => items.length;
const clampQty = (n) => Math.max(1, Math.min(999, Math.round(Number(n) || 1)));

export function add(slug, name, qty = 1, cat = '') {
  const found = items.find((i) => i.slug === slug);
  if (found) found.qty = clampQty(found.qty + qty);
  else items.push({ slug, name, qty: clampQty(qty), cat });
  save();
  track('add_to_order', { slug, qty });
}
export function setQty(slug, qty) {
  const i = items.find((x) => x.slug === slug);
  if (i) {
    i.qty = clampQty(qty);
    save();
  }
}
export function remove(slug) {
  items = items.filter((i) => i.slug !== slug);
  save();
}
export function clear() {
  items = [];
  save();
}

/* Toast */
export function toast(message, action) {
  const host = $('#toasts');
  if (!host) return;
  const t = h(
    'div',
    { class: 'toast' },
    h('span', { text: message }),
    action && h('a', { href: action.href, text: action.label }),
  );
  host.replaceChildren(t);
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    t.classList.add('is-leaving');
    setTimeout(() => t.remove(), 240);
  }, 4200);
}

/* Quantity stepper markup, shared by the drawer and the order page */
export function stepper(slug, name, qty) {
  const input = h('input', {
    class: 'qty__input',
    type: 'number',
    min: '1',
    max: '999',
    inputmode: 'numeric',
    value: String(qty),
    'data-qty-input': slug,
    'aria-label': fmt(S.qtyFor, { name }),
  });
  return h(
    'div',
    { class: 'qty' },
    h('button', {
      class: 'qty__btn',
      type: 'button',
      'data-qty-step': '-1',
      'data-slug': slug,
      'aria-label': fmt(S.qtyDec, { name }),
      text: '−',
    }),
    input,
    h('button', {
      class: 'qty__btn',
      type: 'button',
      'data-qty-step': '1',
      'data-slug': slug,
      'aria-label': fmt(S.qtyInc, { name }),
      text: '+',
    }),
  );
}

function renderDrawer() {
  const body = $('#order-drawer-body'),
    foot = $('#order-drawer-foot');
  if (!body) return;
  if (!items.length) {
    body.replaceChildren(
      h(
        'div',
        { class: 'empty' },
        icon('i-bag'),
        h('strong', { text: S.orderEmptyTitle }),
        h('p', { text: S.orderEmptyBody }),
        h('a', { class: 'btn', href: url('/products/'), text: S.orderBrowse }),
      ),
    );
    foot.hidden = true;
    return;
  }
  foot.hidden = false;
  body.replaceChildren(
    ...items.map((i) =>
      h(
        'div',
        { class: 'order-line' },
        h(
          'div',
          {},
          h('a', { class: 'order-line__name', href: url(`/products/${i.slug}/`), text: i.name }),
          i.cat && h('span', { class: 'order-line__cat', text: i.cat }),
        ),
        h('button', {
          class: 'order-line__remove',
          type: 'button',
          'data-remove': i.slug,
          'aria-label': `${S.orderRemove} ${i.name}`,
          text: S.orderRemove,
        }),
        h('div', { class: 'order-line__ctrl' }, stepper(i.slug, i.name, i.qty)),
      ),
    ),
  );
}

function paintBadges() {
  const n = count();
  for (const b of $$('[data-order-count]')) {
    const was = b.textContent;
    b.textContent = String(n);
    b.hidden = n === 0;
    if (was !== String(n) && n > 0) {
      b.classList.remove('is-bump');
      void b.offsetWidth;
      b.classList.add('is-bump');
    }
  }
  for (const l of $$('[data-order-label]')) l.setAttribute('aria-label', n ? fmt(S.orderLines, { n }) : 'Order list');
  renderDrawer();
}

export function initOrder() {
  drawer = $('#order-drawer') && createSheet($('#order-drawer'));
  document.addEventListener('order:change', paintBadges);
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      try {
        items = JSON.parse(e.newValue || '[]');
      } catch {
        items = [];
      }
      paintBadges();
    }
  });
  paintBadges();

  document.addEventListener('click', (e) => {
    const openBtn = e.target.closest('[data-open-order]');
    if (openBtn && drawer) {
      e.preventDefault();
      drawer.open(openBtn);
      return;
    }

    const addBtn = e.target.closest('[data-add]');
    if (addBtn) {
      const slug = addBtn.dataset.add;
      const q = addBtn.closest('[data-product-actions]');
      const qty = q ? clampQty($('[data-qty-input="__new"]', q)?.value) : 1;
      add(slug, addBtn.dataset.name, qty, addBtn.dataset.cat || '');
      toast(fmt(S.addedToast, { name: addBtn.dataset.name }), { href: url('/order/'), label: S.viewList });
      announce(fmt(S.addedToast, { name: addBtn.dataset.name }));
      const label = addBtn.textContent;
      if (!addBtn.dataset.label) addBtn.dataset.label = label;
      addBtn.classList.add('is-done');
      addBtn.textContent = `✓ ${S.added}`;
      clearTimeout(addBtn._t);
      addBtn._t = setTimeout(() => {
        addBtn.classList.remove('is-done');
        addBtn.textContent = addBtn.dataset.label;
      }, 1500);
      return;
    }
    const step = e.target.closest('[data-qty-step]');
    if (step) {
      const slug = step.dataset.slug,
        dir = Number(step.dataset.qtyStep);
      if (slug) {
        const it = items.find((i) => i.slug === slug);
        if (it) setQty(slug, it.qty + dir);
      } else {
        const input = step.parentElement.querySelector('.qty__input');
        input.value = String(clampQty(Number(input.value) + dir));
      }
      return;
    }
    const rm = e.target.closest('[data-remove]');
    if (rm) {
      const it = items.find((i) => i.slug === rm.dataset.remove);
      remove(rm.dataset.remove);
      announce(fmt(S.orderRemoved, { name: it ? it.name : '' }));
      return;
    }
    if (e.target.closest('[data-clear-order]')) {
      clear();
      announce(S.orderCleared);
    }
  });
  document.addEventListener('change', (e) => {
    const input = e.target.closest('[data-qty-input]');
    if (input && input.dataset.qtyInput !== '__new') setQty(input.dataset.qtyInput, input.value);
    else if (input) input.value = String(clampQty(input.value));
  });
}
