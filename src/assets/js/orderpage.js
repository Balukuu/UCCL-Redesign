import { $, h } from './util.js';
import { url } from './config.js';
import { list, stepper } from './order.js';
import { validateForm, showErrors, collect, sendPayload, failureNode, successNode } from './forms.js';
import { waLink, orderMessage } from './whatsapp.js';
import { paymentsEnabled } from './payments.js';
import { track } from './analytics.js';
import { S } from './strings.js';

const root = $('[data-order-page]');
if (root) {
  const linesEl = $('#order-lines'),
    emptyEl = $('#order-empty'),
    form = $('#order-form'),
    resultEl = $('#order-result');
  const t0 = Date.now();
  const reference = () => {
    const d = new Date(),
      p = (n) => String(n).padStart(2, '0');
    const rnd = Array.from(
      crypto.getRandomValues(new Uint8Array(4)),
      (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32],
    ).join('');
    return `UCCL-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${rnd}`;
  };

  function paint() {
    const items = list();
    emptyEl.hidden = items.length > 0;
    form.hidden = items.length === 0;
    linesEl.replaceChildren(
      ...items.map((i) =>
        h(
          'li',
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
  document.addEventListener('order:change', paint);
  paint();
  const payNote = $('#pay-note');
  if (payNote && !paymentsEnabled()) payNote.textContent = S.payDisabled;

  const gather = () => {
    const fields = collect(form);
    const items = list();
    const ful = $('input[name="fulfilment"]:checked', form);
    return { fields, items, fulfilment: ful ? ful.dataset.label || ful.value : '' };
  };
  const validate = () => {
    const errors = validateForm(form);
    if (!list().length) errors.unshift({ el: $('#order-lines'), msg: S.errQty });
    showErrors(form, errors);
    return !errors.length;
  };
  const done = (ref, via) => {
    track('order_submit', { method: via, lines: list().length });
    const card = successNode(
      S.orderSentTitle,
      via === 'whatsapp'
        ? 'Your order is ready in WhatsApp. Press send there to finish. Keep this reference:'
        : S.orderSentBody,
      ref,
    );
    card.append(
      h(
        'div',
        { class: 'cluster mt-4' },
        h('button', { class: 'btn btn--outline btn--sm', type: 'button', 'data-clear-order': '', text: S.orderClear }),
        h('a', { class: 'btn btn--ghost btn--sm', href: url('/products/'), text: S.orderBrowse }),
      ),
    );
    form.hidden = true;
    linesEl.closest('section')?.setAttribute('hidden', '');
    resultEl.replaceChildren(card);
    resultEl.hidden = false;
    card.focus();
  };

  $('#send-whatsapp').addEventListener('click', () => {
    if (!validate()) return;
    const { fields, items, fulfilment } = gather();
    const ref = reference();
    const text = orderMessage({ ref, items, fulfilment, customer: fields });
    window.open(waLink(text), '_blank', 'noopener');
    done(ref, 'whatsapp');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validate()) return;
    if (Date.now() - t0 < 2500) {
      $('[data-form-status]', form).textContent = S.tooFast;
      return;
    }
    const hp = $('.hp input', form);
    if (hp && hp.value) {
      done(reference(), 'form');
      return;
    }
    const { fields, items, fulfilment } = gather();
    const ref = reference();
    const btn = $('#send-quote');
    btn.classList.add('is-loading');
    btn.disabled = true;
    try {
      await sendPayload(
        'order',
        'sales',
        {
          ...fields,
          reference: ref,
          fulfilment,
          items: items.map((i) => ({ slug: i.slug, name: i.name, qty: i.qty })),
        },
        t0,
      );
      done(ref, 'form');
    } catch (err) {
      btn.classList.remove('is-loading');
      btn.disabled = false;
      $('[data-form-failure]', form)?.remove();
      const f = failureNode(err, orderMessage({ ref, items, fulfilment, customer: fields }));
      f.dataset.formFailure = '';
      form.append(f);
      f.focus();
    }
  });
}
