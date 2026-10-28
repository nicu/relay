// A mail's HTML as plain text (docs/plans/email.md › Messages and threads):
// paragraphs and line breaks, lists as `- ` and `1. `, a link as
// `text (url)`, quoted blocks marked `> `; scripts, styles, images and
// every attribute but a link's address are dropped. The renderer never gets
// mail HTML. One pass over the input, so a stranger's message can't make it
// slow; no dependency.

/** Read as text; their contents are never shown. */
const SKIPPED = new Set([
  'script',
  'style',
  'head',
  'title',
  'template',
  'noscript',
  'svg',
  'object',
  'iframe',
]);

/** A blank line before and after. */
const PARAGRAPHS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'table',
  'pre',
  'hr',
  'figure',
]);

/** A line of their own. */
const LINES = new Set([
  'div',
  'section',
  'article',
  'header',
  'footer',
  'main',
  'nav',
  'aside',
  'address',
  'center',
  'form',
  'tr',
  'dl',
  'dt',
  'dd',
  'figcaption',
  'caption',
]);

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  deg: '°',
  times: '×',
  divide: '÷',
  rarr: '→',
  larr: '←',
  shy: '',
  zwj: '',
  zwnj: '',
};

const ENTITY = /&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,8});/gi;

/** Characters marketing mail pads its preview text with. */
const INVISIBLE = /\u034f|[\u00ad\u200b-\u200d\u2060\ufeff]/g;

export function decodeEntities(text: string): string {
  return text.replace(ENTITY, (whole, name: string) => {
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : '';
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

const HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const START = /\bstart\s*=\s*["']?(\d{1,6})/i;

/** Where a tag starting at `from` (its `<`) ends: the `>` outside quotes, or -1. */
function tagEnd(html: string, from: number): number {
  let quote = '';
  for (let i = from + 1; i < html.length; i++) {
    const c = html[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '>') {
      return i;
    }
  }
  return -1;
}

/** Only addresses a person can follow; never `javascript:` or `data:`. */
function linkOf(tag: string): string | null {
  const found = HREF.exec(tag);
  const href = decodeEntities(found?.[1] ?? found?.[2] ?? found?.[3] ?? '')
    .trim()
    .replace(INVISIBLE, '');
  return /^(https?:|mailto:)/i.test(href) ? href : null;
}

export function htmlToText(html: string): string {
  const lines: string[] = [];
  // The line being written, in pieces (joined once, so it stays linear).
  let line: string[] = [];
  /** It ends with a space (or holds nothing yet): the next space is dropped. */
  let spaced = true;
  let quote = 0;
  let pre = 0;
  /** A blank line is due before the next text, quoted this deep. */
  let blank = false;
  let blankQuote = 0;
  let lastBlank = true;
  /** The next text's list marker (`- `, `2. `), set by an `<li>`. */
  let bullet = '';
  const lists: { ordered: boolean; n: number }[] = [];
  let link: { href: string; text: string[] } | null = null;

  const prefix = (depth: number) => '> '.repeat(depth);
  const endLine = () => {
    const text = line.join('').trimEnd();
    if (text) {
      lines.push(prefix(quote) + text);
      lastBlank = false;
    }
    line = [];
    spaced = true;
  };
  // Called before a blockquote's depth changes, so the blank line between
  // a reply and the quote under it isn't quoted.
  const paragraph = () => {
    endLine();
    blankQuote = blank ? Math.min(blankQuote, quote) : quote;
    blank = true;
  };
  const write = (text: string) => {
    if (!text) return;
    if (line.length === 0) {
      if (blank && !lastBlank) {
        lines.push(prefix(Math.min(blankQuote, quote)).trimEnd());
        lastBlank = true;
      }
      blank = false;
      if (bullet) {
        line.push('  '.repeat(Math.max(0, lists.length - 1)) + bullet);
        bullet = '';
      }
    }
    line.push(text);
    spaced = text.endsWith(' ');
    link?.text.push(text);
  };
  const words = (raw: string) => {
    const text = decodeEntities(raw).replace(INVISIBLE, '');
    if (pre > 0) {
      const parts = text.split(/\r?\n/);
      parts.forEach((part, index) => {
        if (index > 0) endLine();
        write(part);
      });
      return;
    }
    const collapsed = text.replace(/\s+/g, ' ');
    // No space at a line's start, nor two in a row.
    write(spaced ? collapsed.replace(/^ /, '') : collapsed);
  };

  let i = 0;
  while (i < html.length) {
    const open = html.indexOf('<', i);
    if (open < 0) {
      words(html.slice(i));
      break;
    }
    if (open > i) words(html.slice(i, open));
    if (html.startsWith('<!--', open)) {
      const close = html.indexOf('-->', open + 4);
      i = close < 0 ? html.length : close + 3;
      continue;
    }
    const next = html[open + 1] ?? '';
    // Not a tag ("a < b"): the `<` is text.
    if (!/[a-z/!?]/i.test(next)) {
      words('<');
      i = open + 1;
      continue;
    }
    const end = tagEnd(html, open);
    if (end < 0) {
      // An unclosed tag: the rest is the tag's, and nothing more is read.
      break;
    }
    i = end + 1;
    const tag = html.slice(open + 1, end);
    if (next === '!' || next === '?') continue;
    const closing = tag[0] === '/';
    const name = /^\/?\s*([a-z][a-z0-9]*)/i.exec(tag)?.[1]?.toLowerCase();
    if (!name) continue;

    if (SKIPPED.has(name)) {
      if (closing || tag.endsWith('/')) continue;
      const after = new RegExp(`</${name}\\b`, 'gi');
      after.lastIndex = i;
      const close = after.exec(html) ? html.indexOf('>', after.lastIndex) : -1;
      i = close < 0 ? html.length : close + 1;
      continue;
    }

    if (name === 'br') {
      // Two <br> in a row are a paragraph break.
      if (pre === 0 && /^\s*<br\b/i.test(html.slice(i, i + 16))) paragraph();
      else endLine();
    } else if (name === 'blockquote') {
      paragraph();
      quote = Math.max(0, quote + (closing ? -1 : 1));
    } else if (name === 'ul' || name === 'ol') {
      if (closing) lists.pop();
      else {
        const start = name === 'ol' ? Number(START.exec(tag)?.[1] ?? 1) : 1;
        lists.push({ ordered: name === 'ol', n: start - 1 });
      }
      if (lists.length === 0) paragraph();
      else endLine();
      bullet = '';
    } else if (name === 'li') {
      endLine();
      if (!closing) {
        const list = lists[lists.length - 1];
        bullet = list?.ordered ? `${++list.n}. ` : '- ';
      } else {
        bullet = '';
      }
    } else if (name === 'pre') {
      paragraph();
      pre = Math.max(0, pre + (closing ? -1 : 1));
    } else if (PARAGRAPHS.has(name)) {
      paragraph();
    } else if (LINES.has(name)) {
      endLine();
    } else if (name === 'td' || name === 'th') {
      if (!closing && !spaced) write(' ');
    } else if (name === 'a') {
      if (!closing) {
        const href = linkOf(tag);
        link = href ? { href, text: [] } : null;
      } else if (link) {
        const { href, text } = link;
        link = null;
        const shown = text.join('').trim();
        const bare = href.replace(/^mailto:/i, '');
        if (shown !== href && shown !== bare) {
          write(shown ? ` (${href})` : href);
        }
      }
    }
  }
  endLine();
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
