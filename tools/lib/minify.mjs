// Small, dependency-free minifiers. Deliberately conservative: source files follow
// the rule "comments sit on their own line", which keeps these safe.
export function minifyCSS(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/[ \t\r\n\f]+/g, ' ')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/\s*!important/g, '!important')
    .replace(/;}/g, '}')
    .trim();
}

export function minifyJS(js) {
  const out = [];
  let inBlock = false;
  for (const raw of js.split('\n')) {
    const line = raw.trim();
    if (inBlock) {
      if (line.includes('*/')) inBlock = false;
      continue;
    }
    if (line.startsWith('/*')) {
      if (!line.includes('*/')) inBlock = true;
      continue;
    }
    if (line.startsWith('//') || line === '') continue;
    out.push(line);
  }
  return out.join('\n');
}

export function minifyHTML(html) {
  const keep = [];
  const stash = (m) => {
    keep.push(m);
    return `\u0000${keep.length - 1}\u0000`;
  };
  let s = html
    .replace(/<(script|style|pre|textarea)\b[\s\S]*?<\/\1>/gi, stash)
    .replace(/<!--(?!\[if)[\s\S]*?-->/g, '')
    .replace(/[ \t\r\n\f]+/g, ' ')
    .replace(/> </g, '><')
    .replace(/ (\/?>)/g, '$1');
  // NUL is the placeholder marker for stashed <script>/<style>/<pre> blocks, so the control characters are intentional
  // eslint-disable-next-line no-control-regex
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
  return s.trim();
}
