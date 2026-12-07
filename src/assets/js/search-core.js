// Pure search logic. No DOM access, so tools/check.mjs can run the spec's test queries against the built index.
export const normalize = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Index record: { s: slug, n: name, c: category, g: subgroup, b: brand, a: active ingredients, k: crops, t: targets, d: summary, f: featured }
const W = { n: 10, a: 6, t: 5, k: 4, c: 3, g: 3, b: 3, d: 1 };

export function prepare(records, synonyms = {}) {
  const syn = new Map(Object.entries(synonyms).map(([k, v]) => [normalize(k), v.map(normalize)]));
  const rows = records.map((r) => {
    const f = {};
    for (const k of Object.keys(W)) f[k] = normalize(r[k]);
    return { rec: r, f, compact: f.n.replace(/ /g, '') };
  });
  const maxKey = Math.max(1, ...[...syn.keys()].map((k) => k.split(' ').length));
  return { rows, syn, maxKey };
}

// 3 = starts with token, 2 = a word starts with it, 1 = appears inside a word, 0 = absent
function fieldScore(text, tok) {
  if (!text) return 0;
  if (text.startsWith(tok)) return 3;
  if (text.includes(' ' + tok)) return 2;
  return tok.length >= 3 && text.includes(tok) ? 1 : 0;
}

function wordScore(row, word) {
  let best = 0;
  for (const [k, w] of Object.entries(W)) {
    const s = fieldScore(row.f[k], word);
    if (s) best = Math.max(best, s * w);
  }
  if (word.length >= 3 && row.compact.includes(word)) best = Math.max(best, W.n);
  return best;
}

// Turn a query into AND-ed groups; each group is a list of alternative phrases (the word itself plus synonyms)
export function parseQuery(query, idx) {
  const words = normalize(query).split(' ').filter(Boolean);
  const groups = [];
  for (let i = 0; i < words.length;) {
    let hit = null;
    for (let n = Math.min(idx.maxKey, words.length - i); n >= 1 && !hit; n--) {
      const key = words.slice(i, i + n).join(' ');
      if (idx.syn.has(key)) hit = { n, alts: [key, ...idx.syn.get(key)] };
    }
    if (hit) {
      groups.push(hit.alts);
      i += hit.n;
    } else {
      groups.push([words[i]]);
      i++;
    }
  }
  // "dk 777" should also find the product written "dk777" (and the reverse is handled by compact matching)
  return { words, groups, glued: words.length > 1 ? words.join('') : null };
}

export function search(idx, query, { limit = Infinity } = {}) {
  const q = parseQuery(query, idx);
  if (!q.words.length) return idx.rows.map((r) => ({ rec: r.rec, score: 0 }));
  const out = [];
  for (const row of idx.rows) {
    let total = 0,
      ok = true;
    for (const alts of q.groups) {
      let best = 0;
      for (const phrase of alts) {
        const ws = phrase.split(' ');
        let sum = 0,
          all = true;
        for (const w of ws) {
          const s = wordScore(row, w);
          if (!s) {
            all = false;
            break;
          }
          sum += s;
        }
        if (all) best = Math.max(best, sum / ws.length + (ws.length > 1 ? 2 : 0));
      }
      if (!best) {
        ok = false;
        break;
      }
      total += best;
    }
    if (!ok && q.glued && q.glued.length >= 4 && row.compact.includes(q.glued)) {
      ok = true;
      total = W.n * 3;
    }
    if (ok) out.push({ rec: row.rec, score: total + (row.rec.f ? 0.5 : 0) });
  }
  out.sort((a, b) => b.score - a.score || a.rec.n.localeCompare(b.rec.n));
  return out.slice(0, limit);
}
