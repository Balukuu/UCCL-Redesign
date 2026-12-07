#!/usr/bin/env node
// Local static server for dist/. It emulates what .htaccess does in production, so the CSP
// and the legacy 301 redirects are exercised locally. `--mock-forms` adds POST /__mock/forms.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from './lib/data.mjs';

const args = process.argv.slice(2);
const port = Number(process.env.PORT || (args.find((a) => /^\d+$/.test(a)) ?? 4173));
const mock = args.includes('--mock-forms');
const dist = join(ROOT, 'dist');
if (!existsSync(dist)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

// .htaccess is re-read whenever it changes, so a rebuild never leaves the dev server with a stale CSP hash
let htStamp = 0,
  headers = {},
  redirects = [];
function loadRules() {
  const f = join(dist, '.htaccess');
  if (!existsSync(f)) return;
  const t = statSync(f).mtimeMs;
  if (t === htStamp) return;
  htStamp = t;
  const ht = readFileSync(f, 'utf8');
  headers = {};
  for (const m of ht.matchAll(/^Header always set ([\w-]+) "(.*)"$/gm))
    if (m[1] !== 'Strict-Transport-Security' && m[1] !== 'Permissions-Policy') headers[m[1]] = m[2];
  redirects = [...ht.matchAll(/^RewriteRule \^([\w-]+)\/\?\$ (\S+) \[R=301,L\]$/gm)].map((m) => [
    new RegExp(`^/${m[1]}/?$`),
    m[2],
  ]);
}
loadRules();
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

createServer((req, res) => {
  loadRules();
  const url = new URL(req.url, `http://localhost:${port}`);
  if (mock && req.method === 'POST' && url.pathname === '/__mock/forms') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      console.log('[mock-forms]', body.slice(0, 300));
      res.writeHead(process.env.MOCK_FAIL ? 500 : 200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
    return;
  }
  for (const [re, to] of redirects)
    if (re.test(url.pathname)) {
      res.writeHead(301, { Location: to });
      res.end();
      return;
    }
  const p = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(dist, p);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  let status = 200;
  if (!existsSync(file) || !statSync(file).isFile()) {
    file = join(dist, '404.html');
    status = 404;
  }
  const ext = extname(file);
  let body = readFileSync(file);
  const h = {
    ...headers,
    'Content-Type': types[ext] || 'application/octet-stream',
    'Cache-Control': /\.[0-9a-f]{8}\.(css|js|json)$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (/text|json|javascript|xml|svg/.test(h['Content-Type']) && /gzip/.test(req.headers['accept-encoding'] || '')) {
    body = gzipSync(body);
    h['Content-Encoding'] = 'gzip';
  }
  res.writeHead(status, h);
  res.end(body);
}).listen(port, () =>
  console.log(`Serving dist/ at http://localhost:${port}${mock ? '  (mock forms at /__mock/forms)' : ''}`),
);
