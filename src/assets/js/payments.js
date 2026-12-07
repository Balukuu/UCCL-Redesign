import { config } from './config.js';
import { S } from './strings.js';

/*
 * Payments interface (FR-13). Front-end ready, feature-flagged OFF.
 * Designed for a hosted-checkout provider that supports MTN MoMo, Airtel Money and cards:
 * the browser only asks the server for a checkout URL. No secret keys live here, and payment
 * confirmation must be verified server-side before an order is marked paid (future phase).
 */
export const METHODS = ['mtn_momo', 'airtel_money', 'card'];

export async function startPayment({ reference, amount, currency = 'UGX', method, phone }) {
  if (!config().PAYMENTS_ENABLED) return { ok: false, disabled: true, message: S.payDisabled };
  if (!METHODS.includes(method)) throw new Error(`Unsupported payment method: ${method}`);
  const res = await fetch(`${config().PAYMENTS_ENDPOINT || '/api/payments/checkout'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference, amount, currency, method, phone }),
  });
  if (!res.ok) throw new Error(`Payment start failed (${res.status})`);
  const { checkout_url: url } = await res.json();
  if (!/^https:\/\//.test(url)) throw new Error('Invalid checkout URL');
  location.assign(url);
  return { ok: true };
}

export const paymentsEnabled = () => config().PAYMENTS_ENABLED;
