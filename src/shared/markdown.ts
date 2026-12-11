// A small Markdown reader for the subset main's `adfMarkdown` writes: headings,
// paragraphs, emphasis, code, links, nested lists (and task items), code
// blocks, quotes, rules, GFM tables, embedded files (`attachment:` links) and
// mentions (`[@Name](mention:accountId)`, a link that's drawn as its words).
// No raw HTML and no remote images: everything else is text.

import { attachmentName } from './attachments';

export type MdInline =
  | { kind: 'text'; text: string }
  | { kind: 'break' }
  | { kind: 'code'; text: string }
  | { kind: 'strong' | 'em' | 'del'; children: MdInline[] }
  | { kind: 'link'; href: string; children: MdInline[] }
  /** An embedded file, by name: `![name](attachment:…)` as a block, `[…](attachment:…)` inline. */
  | { kind: 'attachment'; name: string; block: boolean };

export interface MdItem {
  /** A task item: done or not; undefined for a plain item. */
  task?: boolean;
  blocks: MdBlock[];
}

export type MdBlock =
  | { kind: 'paragraph'; children: MdInline[] }
  | { kind: 'heading'; level: number; children: MdInline[] }
  | { kind: 'code'; language: string; text: string }
  | { kind: 'quote'; blocks: MdBlock[] }
  | { kind: 'rule' }
  | { kind: 'list'; ordered: boolean; start: number; items: MdItem[] }
  | { kind: 'table'; header: MdInline[][]; rows: MdInline[][][] };

const PUNCTUATION = /[!-/:-@[-`{-~]/;

/** Index of the next `delim` from `from`, skipping escapes and code spans. */
function findClose(src: string, from: number, delim: string) {
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '`') {
      const run = /^`+/.exec(src.slice(i))![0];
      const end = src.indexOf(run, i + run.length);
      if (end >= 0) i = end + run.length - 1;
      continue;
    }
    if (src.startsWith(delim, i)) return i;
  }
  return -1;
}

/** Index of the `]` closing the `[` at `open`, or -1. */
function findBracket(src: string, open: number) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') i++;
    else if (c === '[') depth++;
    else if (c === ']' && --depth === 0) return i;
  }
  return -1;
}

export function parseInline(src: string): MdInline[] {
  const out: MdInline[] = [];
  let text = '';
  const flush = () => {
    if (text) out.push({ kind: 'text', text });
    text = '';
  };
  const push = (node: MdInline) => {
    flush();
    out.push(node);
  };
  // Emphasis-like spans: the delimiter, its node, and how deep it nests.
  const spans: [string, (inner: string) => MdInline][] = [
    [
      '***',
      (inner) => ({
        kind: 'strong',
        children: [{ kind: 'em', children: parseInline(inner) }],
      }),
    ],
    ['**', (inner) => ({ kind: 'strong', children: parseInline(inner) })],
    ['~~', (inner) => ({ kind: 'del', children: parseInline(inner) })],
    ['*', (inner) => ({ kind: 'em', children: parseInline(inner) })],
  ];

  let i = 0;
  outer: while (i < src.length) {
    const c = src[i];
    if (c === '\\') {
      const next = src[i + 1];
      if (next === '\n') {
        push({ kind: 'break' });
        i += 2;
      } else if (next && PUNCTUATION.test(next)) {
        text += next;
        i += 2;
      } else {
        text += c;
        i++;
      }
      continue;
    }
    if (c === '\n') {
      push({ kind: 'break' });
      i++;
      continue;
    }
    if (c === '`') {
      const run = /^`+/.exec(src.slice(i))![0];
      const end = src.indexOf(run, i + run.length);
      if (end < 0) {
        text += run;
        i += run.length;
        continue;
      }
      let code = src.slice(i + run.length, end).replace(/\n/g, ' ');
      if (code.length > 1 && code.startsWith(' ') && code.endsWith(' '))
        code = code.slice(1, -1);
      push({ kind: 'code', text: code });
      i = end + run.length;
      continue;
    }
    for (const [delim, make] of spans) {
      if (!src.startsWith(delim, i)) continue;
      const end = findClose(src, i + delim.length, delim);
      if (end > i + delim.length) {
        push(make(src.slice(i + delim.length, end)));
        i = end + delim.length;
        continue outer;
      }
    }
    const image = c === '!' && src[i + 1] === '[';
    if (c === '[' || image) {
      const open = image ? i + 1 : i;
      const close = findBracket(src, open);
      if (close > 0 && src[close + 1] === '(') {
        const end = src.indexOf(')', close + 2);
        if (end > 0) {
          const href = src.slice(close + 2, end).trim();
          const name = attachmentName(href);
          if (name) {
            push({ kind: 'attachment', name, block: image });
            i = end + 1;
            continue;
          }
        }
      }
    }
    if (c === '[') {
      const close = findBracket(src, i);
      if (close > 0 && src[close + 1] === '(') {
        const end = src.indexOf(')', close + 2);
        if (end > 0) {
          const href = src.slice(close + 2, end).trim();
          push({
            kind: 'link',
            href,
            children: parseInline(src.slice(i + 1, close)),
          });
          i = end + 1;
          continue;
        }
      }
    }
    // A bare web address: a link to itself.
    if ((c === 'h' || c === 'H') && !/[\p{L}\p{N}_]/u.test(src[i - 1] ?? '')) {
      const [first] = splitBareUrls(src.slice(i));
      if (first && typeof first !== 'string') {
        push({
          kind: 'link',
          href: first.href,
          children: [{ kind: 'text', text: first.href }],
        });
        i += first.href.length;
        continue;
      }
    }
    text += c;
    i++;
  }
  flush();
  return out;
}

const FENCE = /^(\s*)(`{3,})\s*([^`\s]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})(?:\s+(.*?))?\s*$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>/;
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])(\s+|$)(.*)$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const TASK = /^\[([ xX])\]\s+/;

const isBlank = (line: string) => line.trim() === '';

function startsBlock(lines: string[], i: number) {
  const line = lines[i];
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    RULE.test(line) ||
    QUOTE.test(line) ||
    LIST.test(line) ||
    isTableStart(lines, i)
  );
}

function isTableStart(lines: string[], i: number) {
  return (
    lines[i].includes('|') &&
    i + 1 < lines.length &&
    lines[i + 1].includes('-') &&
    TABLE_SEPARATOR.test(lines[i + 1])
  );
}

/** Cells of one table row: split on unescaped `|`. */
function tableCells(line: string): MdInline[][] {
  const trimmed = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');
  const cells: string[] = [];
  let cell = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cell += '|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(cell);
      cell = '';
    } else cell += trimmed[i];
  }
  cells.push(cell);
  return cells.map((text) => parseInline(text.trim()));
}

function parseList(lines: string[], start: number) {
  const first = LIST.exec(lines[start])!;
  const indent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const items: MdItem[] = [];
  let i = start;
  while (i < lines.length) {
    const match = LIST.exec(lines[i]);
    if (!match || match[1].length !== indent || /\d/.test(match[2]) !== ordered)
      break;
    const width = indent + match[2].length + Math.max(1, match[3].length);
    const body = [match[4]];
    i++;
    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        // A blank line ends the item unless indented content follows.
        const next = lines[i + 1];
        if (
          next !== undefined &&
          next.slice(0, width).trim() === '' &&
          !isBlank(next)
        ) {
          body.push('');
          i++;
          continue;
        }
        break;
      }
      const lead = line.length - line.trimStart().length;
      if (lead < width) break;
      body.push(line.slice(width));
      i++;
    }
    const task = TASK.exec(body[0]);
    if (task) body[0] = body[0].slice(task[0].length);
    items.push({
      task: task ? task[1] !== ' ' : undefined,
      blocks: parseLines(body),
    });
    // Blank lines between items keep the list going.
    while (i < lines.length && isBlank(lines[i])) {
      const next = lines[i + 1];
      const again = next !== undefined && LIST.exec(next);
      if (!again || again[1].length !== indent) break;
      i++;
    }
  }
  const block: MdBlock = {
    kind: 'list',
    ordered,
    start: ordered ? parseInt(first[2], 10) : 1,
    items,
  };
  return { block, next: i };
}

function parseLines(lines: string[]): MdBlock[] {
  const blocks: MdBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const [, pad, ticks, language] = fence;
      const body: string[] = [];
      i++;
      while (i < lines.length) {
        const close = /^\s*(`+)\s*$/.exec(lines[i]);
        if (close && close[1].length >= ticks.length) break;
        const text = lines[i];
        body.push(
          text.startsWith(pad) ? text.slice(pad.length) : text.trimStart(),
        );
        i++;
      }
      i++;
      blocks.push({ kind: 'code', language, text: body.join('\n') });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        kind: 'heading',
        level: heading[1].length,
        children: parseInline(heading[2] ?? ''),
      });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ kind: 'rule' });
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        body.push(lines[i].replace(/^\s{0,3}> ?/, ''));
        i++;
      }
      blocks.push({ kind: 'quote', blocks: parseLines(body) });
      continue;
    }
    if (isTableStart(lines, i)) {
      const header = tableCells(line);
      const rows: MdInline[][][] = [];
      i += 2;
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) {
        rows.push(tableCells(lines[i]));
        i++;
      }
      blocks.push({ kind: 'table', header, rows });
      continue;
    }
    if (LIST.test(line)) {
      const { block, next } = parseList(lines, i);
      blocks.push(block);
      i = next;
      continue;
    }
    const body = [line.trim()];
    i++;
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i)) {
      body.push(lines[i].trim());
      i++;
    }
    blocks.push({ kind: 'paragraph', children: parseInline(body.join('\n')) });
  }
  return blocks;
}

/** Markdown source → blocks. Never throws; unknown syntax stays as text. */
export function parseMarkdown(source: string): MdBlock[] {
  return parseLines(source.replace(/\r\n?/g, '\n').split('\n'));
}

/** Inline Markdown as plain text: no marks, files left out, breaks as spaces. */
export function inlineText(inlines: MdInline[]): string {
  return inlines
    .map((inline) => {
      switch (inline.kind) {
        case 'text':
        case 'code':
          return inline.text;
        case 'break':
          return ' ';
        case 'attachment':
          return '';
        default:
          return inlineText(inline.children);
      }
    })
    .join('');
}

/** Blocks as plain text: code blocks and rules left out, items numbered as written. */
function blocksText(blocks: readonly MdBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.kind) {
        case 'paragraph':
        case 'heading':
          return inlineText(block.children);
        case 'quote':
          return blocksText(block.blocks);
        case 'list':
          return block.items
            .map((item, at) => {
              const number = block.ordered ? `${block.start + at}. ` : '';
              return `${number}${blocksText(item.blocks)}`;
            })
            .join(' ');
        case 'table':
          return [block.header, ...block.rows]
            .map((row) => row.map(inlineText).join(' '))
            .join(' ');
        default:
          return '';
      }
    })
    .join(' ');
}

/**
 * A Markdown text as one plain run of text (a draft's card, a starter's
 * line): no marks or markers, links as their words, code blocks left out.
 */
export function plainMarkdown(source: string): string {
  return blocksText(parseMarkdown(source)).replace(/\s+/g, ' ').trim();
}

/**
 * The first paragraph of a Markdown text with words in it, as plain text (an
 * epic's summary under its title): skips any other blocks (headings, lists)
 * and image-only paragraphs before it; '' when there is none.
 */
export function leadParagraph(source: string): string {
  for (const block of parseMarkdown(source)) {
    if (block.kind !== 'paragraph') continue;
    const text = inlineText(block.children).replace(/\s+/g, ' ').trim();
    if (text) return text;
  }
  return '';
}

/** A web address written out in text, from its scheme to the next space. */
const BARE_URL = /\bhttps?:\/\/[^\s<>"]+/giu;

/**
 * A bare web address as Jira links it: without the punctuation that ends
 * its sentence, and without a closing bracket it doesn't open.
 */
function trimUrl(url: string) {
  let end = url.replace(/[.,;:!?'’"]+$/u, '');
  while (
    /[)\]]$/u.test(end) &&
    end.split(end.endsWith(')') ? '(' : '[').length <=
      end.split(end.endsWith(')') ? ')' : ']').length - 1
  ) {
    end = end.slice(0, -1).replace(/[.,;:!?'’"]+$/u, '');
  }
  return end;
}

/** Text split at its bare web addresses (`https://…`), each one a link. */
export function splitBareUrls(text: string): (string | { href: string })[] {
  const parts: (string | { href: string })[] = [];
  let last = 0;
  for (const match of text.matchAll(BARE_URL)) {
    const href = trimUrl(match[0]);
    if (!href.includes('://') || href.endsWith('://')) continue;
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ href });
    last = match.index + href.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const MENTION = 'mention:';

/** A mention's link target: `mention:accountId`. */
export const mentionHref = (accountId: string) => `${MENTION}${accountId}`;

/** The account id a mention's link names, or null for any other link. */
export function mentionId(href: string): string | null {
  if (!href.startsWith(MENTION)) return null;
  try {
    return decodeURIComponent(href.slice(MENTION.length)) || null;
  } catch {
    return null;
  }
}

/** Only these open outside the app; anything else is drawn as plain text. */
export function isSafeUrl(href: string) {
  return /^(https?:|mailto:)/i.test(href);
}

/** Where a link really goes: a web link's host, a mail link's address. */
function targetOf(href: string): string {
  try {
    const url = new URL(href);
    if (url.protocol === 'mailto:') {
      return decodeURIComponent(url.pathname).toLowerCase();
    }
    return /^https?:$/.test(url.protocol) ? url.hostname.toLowerCase() : '';
  } catch {
    return '';
  }
}

/** Text that reads as a web address or a mail address: its host or address. */
function claimedTarget(label: string): string {
  const text = label.trim();
  if (/^mailto:/i.test(text)) return targetOf(text);
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(text)) return text.toLowerCase();
  if (
    !/^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(text)
  ) {
    return '';
  }
  return targetOf(/^https?:\/\//i.test(text) ? text : `https://${text}`);
}

const bare = (host: string) => host.replace(/^www\./, '');

/**
 * The real target to show after a link's text, or `''` when the text says
 * it already: shown when the text reads as an address other than the
 * link's own, and after every link that isn't its own address when
 * `always` (text written by a model).
 */
export function linkTargetToShow(
  href: string,
  label: string,
  always = false,
): string {
  const target = targetOf(href);
  if (!target) return '';
  const claimed = claimedTarget(label);
  if (claimed) return bare(claimed) === bare(target) ? '' : target;
  return always ? target : '';
}
