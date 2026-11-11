// A web page's readable part as Markdown (docs/plans/doc-sources.md ›
// Engine): a small reducer, not a browser. It keeps the page's main content
// (its `<article>`, else `<main>`, else `<body>`), drops scripts, styles,
// navigation, headers, footers, sidebars and forms, and writes headings,
// paragraphs, lists, tables, code blocks and links as Markdown, which the
// docs extractor then splits by heading. Every pattern is linear: the page
// is untrusted.

export interface ReadablePage {
  title: string;
  markdown: string;
  /** The page asks for a password: a sign-in page, not the doc. */
  signIn: boolean;
}

/** Elements dropped with everything in them. */
const DROPPED = [
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'canvas',
  'iframe',
  'object',
  'nav',
  'header',
  'footer',
  'aside',
  'form',
  'button',
  'select',
  'dialog',
];

const BLOCKS = new Set([
  'p',
  'div',
  'section',
  'article',
  'main',
  'blockquote',
  'figure',
  'figcaption',
  'dl',
  'dt',
  'dd',
  'ul',
  'ol',
  'table',
  'thead',
  'tbody',
  'hr',
  'details',
  'summary',
  'address',
  'body',
]);

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  copy: '©',
  reg: '®',
  trade: '™',
  middot: '·',
  bull: '•',
  rarr: '→',
  larr: '←',
  times: '×',
};

/** `&amp;`, `&#39;`, `&#x2014;` as their characters; unknown ones as written. */
export function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,
    (all, name: string) => {
      if (name[0] === '#') {
        const code =
          name[1] === 'x' || name[1] === 'X'
            ? parseInt(name.slice(2), 16)
            : parseInt(name.slice(1), 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
      }
      return NAMED[name.toLowerCase()] ?? all;
    },
  );
}

/** The inside of the first `<tag …>…</tag>`, or null. */
function inner(html: string, tag: string): string | null {
  const open = new RegExp(`<${tag}\\b[^>]*>`, 'i').exec(html);
  if (!open) return null;
  const start = open.index + open[0].length;
  const close = html.toLowerCase().lastIndexOf(`</${tag}`);
  return close > start ? html.slice(start, close) : html.slice(start);
}

/** Removes `<tag>…</tag>` for each dropped tag (a stray opener: to the end). */
function dropElements(html: string): string {
  let out = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const tag of DROPPED) {
    out = out.replace(
      new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, 'gi'),
      ' ',
    );
    out = out.replace(new RegExp(`<${tag}\\b[^>]*/>`, 'gi'), ' ');
  }
  return out;
}

const attribute = (tag: string, name: string) =>
  new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
    .exec(tag)
    ?.slice(1)
    .find((value) => value !== undefined) ?? null;

const clean = (text: string) => decodeEntities(text).replace(/\s+/g, ' ');

/**
 * A page as Markdown. `base`: the page's address, so relative links are
 * kept whole.
 */
export function htmlToMarkdown(html: string, base?: string): ReadablePage {
  const signIn = /<input\b[^>]*\btype\s*=\s*["']?password/i.test(html);
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const stripped = dropElements(html.replace(/<head\b[\s\S]*?<\/head>/i, ''));
  const body =
    inner(stripped, 'article') ??
    inner(stripped, 'main') ??
    inner(stripped, 'body') ??
    stripped;

  const lines: string[] = [];
  let line = '';
  /** Lists open, innermost last: ordered, and the next number. */
  const lists: { ordered: boolean; next: number }[] = [];
  let heading = 0;
  let pre: string[] | null = null;
  let row: string[] | null = null;
  let cell: string | null = null;
  let rows = 0;
  let headerRow = false;
  let link: string | null = null;
  let linkText = '';

  const emit = (text: string) => {
    if (pre) return void pre.push(text);
    if (cell !== null) return void (cell += text);
    if (link !== null) return void (linkText += text);
    line += text;
  };
  const endLine = () => {
    const text = line.replace(/\s+/g, ' ').trim();
    // Only a list item's marker so far (`<li><p>…`): it waits for its text.
    if (/^(?:-|\d+\.)$/.test(text)) return;
    if (text) {
      const indent = lists.length ? (/^ */.exec(line)?.[0] ?? '') : '';
      lines.push(heading ? `${'#'.repeat(heading)} ${text}` : indent + text);
      if (!lists.length) lines.push('');
    }
    line = '';
  };

  const tokens = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>|<[^>]*>|[^<]+|</g;
  for (const match of body.matchAll(tokens)) {
    const [token, closing, rawName] = match;
    if (!rawName) {
      if (token.startsWith('<') && token.length > 1) continue;
      emit(pre ? decodeEntities(token) : clean(token));
      continue;
    }
    const name = rawName.toLowerCase();
    const close = closing === '/';
    if (pre) {
      if (name === 'pre' && close) {
        lines.push(
          '```',
          ...pre
            .join('')
            .replace(/^\n+|\n+$/g, '')
            .split('\n'),
          '```',
          '',
        );
        pre = null;
      } else if (name === 'br') pre.push('\n');
      continue;
    }
    if (/^h[1-6]$/.test(name)) {
      endLine();
      heading = close ? 0 : Number(name[1]);
      if (close) lines.push('');
      continue;
    }
    switch (name) {
      case 'pre':
        if (!close) {
          endLine();
          pre = [];
        }
        continue;
      case 'br':
        if (cell !== null) cell += ' ';
        else endLine();
        continue;
      case 'ul':
      case 'ol':
        endLine();
        line = '';
        if (close) {
          lists.pop();
          if (!lists.length) lines.push('');
        } else lists.push({ ordered: name === 'ol', next: 1 });
        continue;
      case 'li': {
        endLine();
        if (close) continue;
        const list = lists.at(-1);
        const indent = '  '.repeat(Math.max(0, lists.length - 1));
        line = `${indent}${list?.ordered ? `${list.next++}.` : '-'} `;
        continue;
      }
      case 'tr':
        if (!close) {
          endLine();
          row = [];
          headerRow = false;
        } else if (row) {
          if (row.some((one) => one.trim())) {
            lines.push(
              `| ${row.map((one) => one.trim().replace(/\|/g, '\\|')).join(' | ')} |`,
            );
            if (rows === 0 && headerRow)
              lines.push(`|${row.map(() => ' --- |').join('')}`);
            rows++;
          }
          row = null;
        }
        continue;
      case 'th':
      case 'td':
        if (!close) {
          if (name === 'th') headerRow = true;
          cell = '';
        } else if (cell !== null) {
          row?.push(cell.replace(/\s+/g, ' '));
          cell = null;
        }
        continue;
      case 'table':
        endLine();
        rows = 0;
        if (close) lines.push('');
        continue;
      case 'a':
        if (!close) {
          const href = attribute(token, 'href');
          link = href ? absolute(decodeEntities(href), base) : null;
          linkText = '';
        } else {
          const text = linkText.replace(/\s+/g, ' ').trim();
          const target = link;
          link = null;
          if (text) emit(target ? `[${text}](${target})` : text);
        }
        continue;
      case 'img': {
        const alt = attribute(token, 'alt');
        if (alt) emit(clean(alt));
        continue;
      }
      default:
        if (BLOCKS.has(name)) endLine();
    }
  }
  endLine();

  const markdown = lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const firstHeading = /^#{1,6} (.+)$/m.exec(markdown)?.[1];
  const title = clean(titleTag ?? '').trim() || firstHeading?.trim() || '';
  return { title, markdown, signIn };
}

/** A link as written, made absolute against the page; null for scripts and fragments. */
function absolute(href: string, base?: string): string | null {
  if (href.startsWith('#')) return null;
  try {
    const url = new URL(href, base);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Whether a body is HTML (the response has no type here): it opens with a tag. */
export const looksLikeHtml = (text: string) =>
  /^\s*(?:<!doctype html|<html\b|<head\b|<body\b|<!--)/i.test(text) ||
  /<(?:p|div|h[1-6])\b[^>]*>/i.test(text.slice(0, 4096));
