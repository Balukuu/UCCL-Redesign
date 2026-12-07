// Tiny template engine: <!-- @include path -->, {{escaped}}, {{{raw}}}, {{#if x}}…{{else}}…{{/if}}, {{#unless x}}…{{/unless}}
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esc } from './util.mjs';

const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : !!v);

export function makeRenderer(srcDir) {
  const cache = new Map();
  const readInc = (rel) => {
    if (!cache.has(rel)) cache.set(rel, readFileSync(join(srcDir, rel), 'utf8'));
    return cache.get(rel);
  };
  function render(tpl, vars, depth = 0) {
    if (depth > 8) throw new Error('include depth exceeded');
    let out = tpl.replace(/<!--\s*@include\s+([\w./-]+)\s*-->/g, (_, rel) => render(readInc(rel), vars, depth + 1));
    const block = /\{\{#(if|unless)\s+([\w.]+)\}\}((?:(?!\{\{#(?:if|unless)\s)[\s\S])*?)\{\{\/\1\}\}/;
    for (let m; (m = out.match(block));) {
      const [whole, kind, path, inner] = m;
      const [yes, no = ''] = inner.split('{{else}}');
      const ok = truthy(get(vars, path));
      out = out.replace(whole, () => ((kind === 'if') === ok ? yes : no));
    }
    out = out.replace(/\{\{\{\s*([\w.]+)\s*\}\}\}/g, (_, p) => {
      const v = get(vars, p);
      if (v === undefined) throw new Error(`Template token {{{${p}}}} is not defined`);
      return v ?? '';
    });
    out = out.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, p) => {
      const v = get(vars, p);
      if (v === undefined) throw new Error(`Template token {{${p}}} is not defined`);
      return esc(v ?? '');
    });
    return out;
  }
  return { render, readInc };
}
