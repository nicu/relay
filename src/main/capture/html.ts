// HTML to plain text, for captures (docs/plans/capture.md): what the
// clipboard or an email holds as HTML is read here, in main, and only its
// text is kept and reaches a window: no markup, scripts, styles, images or
// tracking pixels. Paragraphs and lines break, list items get a dash, a
// link whose words aren't its address keeps it in brackets. Linear, no DOM.

const BLOCKS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'div',
  'dl',
  'dt',
  'dd',
  'fieldset',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'tr',
  'ul',
]);

/** Elements whose content is never text. */
const DROPPED = new Set([
  'script',
  'style',
  'head',
  'title',
  'noscript',
  'template',
]);

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  shy: '',
  zwnj: '',
  zwj: '',
};

/** `&amp;`, `&#39;`, `&#x2019;` as the characters they stand for. */
export function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (whole, name: string) => {
      if (name[0] === '#') {
        const code =
          name[1] === 'x' || name[1] === 'X'
            ? parseInt(name.slice(2), 16)
            : parseInt(name.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : '';
      }
      return NAMED[name.toLowerCase()] ?? whole;
    },
  );
}

const attribute = (tag: string, name: string) => {
  const match = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    'i',
  ).exec(tag);
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? '') : '';
};

/** HTML as the plain text a person reads in it. */
export function htmlToText(html: string): string {
  let out = '';
  let dropping: string | null = null;
  let pre = 0;
  const links: { href: string; from: number }[] = [];
  const breakLine = () => {
    if (out && !out.endsWith('\n')) out += '\n';
  };
  // Outside <pre>, runs of white space are one space, none at a line's start.
  const addText = (raw: string) => {
    const text = decodeEntities(raw);
    if (pre > 0) {
      out += text;
      return;
    }
    const words = text.replace(/\s+/g, ' ');
    out += !out || /[\n ]$/.test(out) ? words.trimStart() : words;
  };
  const tagPattern =
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[!?][^>]*>|<\/?([a-zA-Z][\w:-]*)([^>]*)>/g;
  let last = 0;
  for (
    let match = tagPattern.exec(html);
    match;
    match = tagPattern.exec(html)
  ) {
    const between = html.slice(last, match.index);
    last = tagPattern.lastIndex;
    if (!dropping && between) addText(between);
    const name = match[1]?.toLowerCase();
    if (!name) continue;
    const closing = match[0][1] === '/';
    if (dropping) {
      if (closing && name === dropping) dropping = null;
      continue;
    }
    if (DROPPED.has(name)) {
      if (!closing && !match[0].endsWith('/>')) dropping = name;
      continue;
    }
    if (name === 'br') {
      out += '\n';
      continue;
    }
    if (name === 'pre') pre += closing ? -1 : 1;
    if (name === 'a') {
      if (!closing) {
        const href = attribute(match[0], 'href');
        links.push({ href, from: out.length });
      } else {
        const link = links.pop();
        const words = link ? out.slice(link.from).trim() : '';
        if (
          link &&
          /^https?:\/\//i.test(link.href) &&
          words &&
          !link.href.includes(words) &&
          words !== link.href
        ) {
          out += ` (${link.href})`;
        }
      }
      continue;
    }
    if (name === 'td' || name === 'th') {
      if (closing) out += '\t';
      continue;
    }
    if (BLOCKS.has(name)) {
      breakLine();
      if (!closing && name === 'li') out += '- ';
      if (closing && (name === 'p' || /^h\d$/.test(name))) out += '\n';
    }
  }
  if (!dropping) addText(html.slice(last));
  return out
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
