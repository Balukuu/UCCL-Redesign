import { createHash } from 'node:crypto';
export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
export const hash = (buf, n = 8) => createHash('sha256').update(buf).digest('hex').slice(0, n);
export const sri = (buf) => 'sha256-' + createHash('sha256').update(buf).digest('base64');
export const slugify = (s) =>
  String(s)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Fit a description into [min,max] characters, appending optional fragments until long enough.
export function fit(parts, min = 120, max = 155) {
  let out = '';
  for (const p of parts.filter(Boolean)) {
    const next = out ? `${out} ${p}` : p;
    if (next.length > max) {
      if (out.length >= min) break;
      out = next;
      break;
    }
    out = next;
    if (out.length >= min) break;
  }
  if (out.length > max) {
    out = out.slice(0, max - 1);
    out = out.slice(0, out.lastIndexOf(' ')).replace(/[,;:\s-]+$/, '') + '…';
  }
  return out;
}
export const formatBytes = (n) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
export const waLink = (number, text) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
