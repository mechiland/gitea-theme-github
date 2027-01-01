// What a page as Gitea serves it says, without the parts that differ between two requests.

const decode = text => text.replace(/&#34;|&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#43;/g, '+').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const sorted = value => Array.isArray(value) ? value.map(sorted)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value;
const sortedJSON = text => JSON.stringify(sorted(JSON.parse(text)));

const VOLATILE = [
  [/<!--[\s\S]*?-->/g, ''],
  [/\bnonce="[^"]*"/g, 'nonce'],
  [/nonce-[\w-]+/g, 'nonce'],
  [/<relative-time[\s\S]*?<\/relative-time>/g, '<relative-time>'],
  [/<strong>\d+ms<\/strong>/g, '<strong>ms</strong>'],
  [/csrfToken: '[^']*'/g, 'csrfToken'],
  // Gitea writes these from Go maps, in another order each time.
  [/"(\{&#34;[^"]*\})"/g, (_, json) => `'${sortedJSON(decode(json))}'`],
  [/base64,(eyJ[\w+/=]+)/g, (_, data) => sortedJSON(Buffer.from(data, 'base64').toString())],
  [/(?:<svg id="svg-mfi-[\s\S]*?<\/svg>\s*)+/g, icons => icons.match(/<svg[\s\S]*?<\/svg>/g).sort().join('')],
];
// The package's additions that other themes also receive (ARCHITECTURE.md section 7).
const ADDED = [/<a\b[^>]*\bm-commit-count\b[\s\S]*?<\/a>/g];

/** The lines of a page a native theme must get unchanged: one tag or text per line, white space collapsed. */
export function nativeMarkup(html) {
  let text = html;
  for (const [pattern, replacement] of VOLATILE) text = text.replace(pattern, replacement);
  for (const pattern of ADDED) text = text.replace(pattern, '');
  return text.replace(/\s+/g, ' ').replace(/ ?(<[^>]*>) ?/g, '\n$1\n').split('\n').map(line => line.trim()).filter(Boolean);
}

/** Where two pages first differ, or null. */
export function firstDifference(expected, actual) {
  const length = Math.max(expected.length, actual.length);
  for (let i = 0; i < length; i++) {
    if (expected[i] !== actual[i]) return `expected ${JSON.stringify(expected[i]?.slice(0, 160))}, got ${JSON.stringify(actual[i]?.slice(0, 160))}`;
  }
  return null;
}

/** The targets of all links and forms of a page. */
export function linksOf(html) {
  const targets = new Set();
  for (const [, tag, attributes] of html.matchAll(/<(a|form)\b([^>]*)>/g)) {
    const target = attributes.match(tag === 'a' ? /\shref="([^"]*)"/ : /\saction="([^"]*)"/)?.[1];
    if (target && target !== '#') targets.add(decode(target));
  }
  return targets;
}

/** Texts and labels of a page that look like a locale key: Gitea shows the key when it has no translation. */
export function localeKeysOf(html) {
  const labels = [...html.matchAll(/\b(?:aria-label|data-tooltip-content|placeholder|title)="([^"]*)"/g)].map(([, label]) => label);
  return new Set([...nativeMarkup(html), ...labels].filter(text => /^[a-z_]+(\.[a-z0-9_]+)+$/.test(text)));
}
