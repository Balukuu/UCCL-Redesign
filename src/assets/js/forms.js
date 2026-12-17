import { $, $$, h, icon, store, fmt, ugPhone, cleanPhone, toE164 } from './util.js';
import { config } from './config.js';
import { track } from './analytics.js';
import { waLink, contactMessage, bookingMessage } from './whatsapp.js';
import { S } from './strings.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MIN_FILL_MS = 2500,
  RATE_MS = 15000;

function errorHolder(el) {
  const wrap = el.closest('.field, .fieldset, .choice');
  let box =
    wrap &&
    (wrap.querySelector(':scope > .field__error') || wrap.parentElement.querySelector(':scope > .field__error'));
  if (!box && wrap) {
    box = h('p', { class: 'field__error', id: `${el.id || el.name}-err` });
    wrap.append(box);
  }
  return box;
}

function checkField(el) {
  // A checkbox's value is its state: never stringify `checked` ('false' is truthy)
  const v = el.type === 'checkbox' ? (el.checked ? 'on' : '') : (el.value || '').trim();
  if (el.required && !v) return el.type === 'checkbox' ? S.errConsent : S.errRequired;
  if (!v) return '';
  if (el.dataset.contact !== undefined) return ugPhone.test(cleanPhone(v)) || EMAIL.test(v) ? '' : S.errPhone;
  if (el.type === 'tel' && !ugPhone.test(cleanPhone(v))) return S.errPhone;
  if (el.type === 'email' && !EMAIL.test(v)) return S.errEmail;
  if (el.dataset.min && v.length < Number(el.dataset.min)) return fmt(S.errMin, { n: el.dataset.min });
  return '';
}

export function validateForm(form) {
  const errors = [];
  for (const el of $$('input, select, textarea', form)) {
    if (el.closest('.hp') || el.type === 'hidden' || el.type === 'radio' || el.disabled) continue;
    const msg = checkField(el);
    if (msg) errors.push({ el, msg });
  }
  for (const group of $$('[data-required-group]', form)) {
    if (!$('input:checked', group)) errors.push({ el: $('input', group), msg: S.errRequired, group });
  }
  return errors;
}

export function showErrors(form, errors) {
  for (const el of $$('[aria-invalid]', form)) {
    el.removeAttribute('aria-invalid');
  }
  for (const box of $$('.field__error', form)) box.textContent = '';
  for (const { el, msg, group } of errors) {
    el.setAttribute('aria-invalid', 'true');
    const box = errorHolder(group || el);
    if (box) {
      box.textContent = msg;
      if (el.id) {
        const ids = new Set((el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
        ids.add(box.id);
        el.setAttribute('aria-describedby', [...ids].join(' '));
      }
    }
  }
  const summary = $('[data-error-summary]', form);
  if (!summary) {
    errors[0] && errors[0].el.focus();
    return;
  }
  if (!errors.length) {
    summary.hidden = true;
    summary.replaceChildren();
    return;
  }
  const label = (el) =>
    el.dataset.label ||
    $(`label[for="${el.id}"]`)
      ?.textContent.replace(/\(optional\)/i, '')
      .trim() ||
    el.name;
  summary.replaceChildren(
    icon('i-alert'),
    h(
      'div',
      {},
      h('span', { class: 'alert__title', text: fmt(S.errSummary, { n: errors.length }) }),
      h(
        'ul',
        {},
        errors.map(({ el, msg }) => h('li', {}, h('a', { href: `#${el.id}`, text: `${label(el)}: ${msg}` }))),
      ),
    ),
  );
  summary.hidden = false;
  summary.focus();
  summary.addEventListener(
    'click',
    (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      e.preventDefault();
      const t = document.getElementById(a.getAttribute('href').slice(1));
      t && t.focus();
    },
    { once: true },
  );
}

export function collect(form) {
  const out = {};
  for (const el of $$('input, select, textarea', form)) {
    if (!el.name || el.name.startsWith('_') || el.closest('.hp') || el.disabled) continue;
    if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
    } else if (el.type === 'checkbox') {
      if (el.dataset.multi !== undefined) {
        if (el.checked) (out[el.name] = out[el.name] || []).push(el.value);
      } else out[el.name] = el.checked;
    } else out[el.name] = el.value.trim();
  }
  for (const k of ['phone', 'contact']) if (out[k] && ugPhone.test(cleanPhone(out[k]))) out[k] = toE164(out[k]);
  return out;
}

export async function sendPayload(type, route, fields, startedAt) {
  const c = config();
  if (!c.FORM_ENDPOINT) throw new Error('no-endpoint');
  if (!navigator.onLine) throw new Error('offline');
  const ctl = new AbortController(),
    t = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(c.FORM_ENDPOINT, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        form: type,
        route,
        _subject: `UCCL website: ${type}`,
        _replyto: fields.email || undefined,
        fields,
        meta: { page: location.pathname, sent_at: new Date().toISOString(), elapsed_ms: Date.now() - startedAt },
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } finally {
    clearTimeout(t);
  }
}

export function failureNode(err, waText) {
  const c = config();
  const body = err && err.message === 'offline' ? fmt(S.failOffline, { phone: c.phone.display }) : S.failBody;
  return h(
    'div',
    { class: 'alert alert--error', role: 'alert', tabindex: '-1' },
    icon('i-alert'),
    h(
      'div',
      {},
      h('span', { class: 'alert__title', text: S.failTitle }),
      h('p', { text: body }),
      h(
        'div',
        { class: 'cluster mt-4' },
        h('a', {
          class: 'btn btn--whatsapp btn--sm',
          href: waLink(waText),
          target: '_blank',
          rel: 'noopener',
          'data-wa-context': 'form-fallback',
          text: S.failWhatsApp,
        }),
        h('a', {
          class: 'btn btn--outline btn--sm',
          href: `tel:${c.phone.e164}`,
          text: fmt(S.failCall, { phone: c.phone.display }),
        }),
      ),
    ),
  );
}

export function successNode(title, body, ref) {
  return h(
    'div',
    { class: 'success-card', tabindex: '-1', role: 'status' },
    icon('i-check'),
    h('h3', { text: title }),
    h('p', { text: body }),
    ref && h('p', {}, S.orderRef + ': ', h('span', { class: 'ref', text: ref })),
  );
}

const TRACK = {
  contact: (f) => track('enquiry_submit', { slug: 'general' }),
  enquiry: (f) => track('enquiry_submit', { slug: f.product }),
  booking: (f) => track('booking_submit', { service: f.service }),
  alerts: () => track('alerts_signup'),
};
const WA = {
  contact: (f) => contactMessage({ ...f, phone: f.phone || '' }),
  enquiry: (f) =>
    `Hello Uganda Crop Care, about ${f.product_name || f.product}: ${f.topic_label || f.topic || 'I have a question'}. ${f.message || ''}\n\nFrom: ${f.name} (${f.phone})`,
  booking: (f) => bookingMessage(f),
  alerts: (f) =>
    `Hello Uganda Crop Care, please send me season alerts for: ${(f.crops || []).join(', ') || 'my crops'}.`,
};

function wire(form) {
  const type = form.dataset.form,
    route = form.dataset.route || 'enquiries';
  const t0 = Date.now();
  const status = $('[data-form-status]', form);

  // Pre-fill from the URL, e.g. /products/blyton/?enquiry=sds
  const topic = new URLSearchParams(location.search).get('enquiry');
  if (topic) pickTopic(form, topic);
  for (const a of $$('[data-enquiry]'))
    a.addEventListener('click', () => {
      pickTopic(form, a.dataset.enquiry);
      setTimeout(
        () =>
          ($('input[type="text"], input:not([type]), input[type="tel"]', form) || form).focus({ preventScroll: true }),
        350,
      );
    });

  // Inline validation on blur, not on every keystroke
  form.addEventListener('focusout', (e) => {
    const el = e.target;
    if (
      !el.matches ||
      !el.matches('input, select, textarea') ||
      el.closest('.hp') ||
      el.type === 'radio' ||
      el.type === 'hidden'
    )
      return;
    const msg = checkField(el);
    const box = errorHolder(el);
    if (box) box.textContent = msg;
    msg ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const hp = $('.hp input', form);
    if (hp && hp.value) {
      form.replaceWith(successNode(S.sentTitle, S.sentBody));
      return;
    } // bots get a quiet "success"
    const errors = validateForm(form);
    showErrors(form, errors);
    if (errors.length) return;
    if (Date.now() - t0 < MIN_FILL_MS) {
      status && (status.textContent = S.tooFast);
      return;
    }
    const last = Number(store.get(`uccl.rl.${type}`) || 0);
    if (Date.now() - last < RATE_MS) {
      status && (status.textContent = S.rateLimit);
      return;
    }
    const btn = $('[type="submit"]', form),
      fields = collect(form);
    btn.classList.add('is-loading');
    btn.disabled = true;
    status && (status.textContent = S.sending);
    try {
      await sendPayload(type, route, fields, t0);
      store.set(`uccl.rl.${type}`, String(Date.now()));
      TRACK[type] && TRACK[type](fields);
      const done = successNode(S.sentTitle, S.sentBody);
      form.replaceChildren(done);
      done.focus();
    } catch (err) {
      btn.classList.remove('is-loading');
      btn.disabled = false;
      status && (status.textContent = '');
      const old = $('[data-form-failure]', form);
      old && old.remove();
      const f = failureNode(err, (WA[type] || WA.contact)(fields));
      f.dataset.formFailure = '';
      form.append(f);
      f.focus();
    }
  });
}

function pickTopic(form, topic) {
  const radio = $(`input[name="topic"][value="${topic}"]`, form);
  if (radio) radio.checked = true;
}

export function initForms() {
  $$('form[data-form]').forEach(wire);
}
initForms();
