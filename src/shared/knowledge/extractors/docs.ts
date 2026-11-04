// A repository's Markdown at HEAD as passages (plan §4.1): one per
// paragraph, list item and table row, under its headings, at
// `path#heading-slug/n` (a paragraph), `path#heading-slug/n.m` (a list
// item, nested ones `n.m.k`) or `path#heading-slug/n/row1` (a table row),
// with `n` counting the blocks of the section. Code fences, front matter,
// HTML and MDX imports are skipped. An ADR keeps its title in the heading
// path; another document's title is left out, since every passage in it
// would carry it.

import type { ItemExtractor, PassageDraft } from '../types';

const MARKDOWN = /\.mdx?$/i;

// ADRs: `docs/adr/**`, `adr/**`, `**/decisions/**`.
export function isAdr(path: string): boolean {
  const lower = `/${path.toLowerCase()}`;
  return (
    lower.startsWith('/docs/adr/') ||
    lower.startsWith('/adr/') ||
    lower.includes('/decisions/')
  );
}

/** GitHub's heading anchors: lower case, punctuation dropped, spaces as dashes. */
export function headingSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
    .replace(/ /g, '-');
}

/** Inline Markdown read as words: links as their text, no emphasis or code marks. */
export function inlineText(text: string): string {
  return text
    .replace(/!?\[([^[\]\n]*)\]\([^()\n]*\)/g, '$1')
    .replace(/<(https?:\/\/[^<>\s]*)>/g, '$1')
    .replace(/<\/?[A-Za-z][^<>\n]*>/g, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const ATX = /^ {0,3}(#{1,6})[ \t]+(.*)$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const ITEM = /^([ \t]*)(?:[-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const TASK = /^\[[ xX]\][ \t]+/;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;
const REFERENCE = /^ {0,3}\[[^\]\n]+\]:/;

/** Trailing `#`s of an ATX heading. */
const closeHeading = (text: string) => {
  let end = text.length;
  while (end > 0 && text[end - 1] === '#') end--;
  return end < text.length && (end === 0 || text[end - 1] === ' ')
    ? text.slice(0, end)
    : text;
};

/** `---`, `* * *`, `___`: a thematic break. */
const isThematic = (line: string) =>
  /^(?:-{3,}|\*{3,}|_{3,})$/.test(line.replace(/\s/g, ''));

const indentOf = (space: string) => space.replace(/\t/g, '    ').length;

const tableCells = (line: string) => {
  let inner = line.trim();
  if (inner.startsWith('|')) inner = inner.slice(1);
  if (inner.endsWith('|')) inner = inner.slice(0, -1);
  return inner.split('|').map((cell) => inlineText(cell));
};
const isTableRule = (line: string) =>
  /^[\s|:-]+$/.test(line) && line.includes('-');

/** The passages of one Markdown file. */
export function markdownPassages(
  path: string,
  source: string,
  base: Omit<PassageDraft, 'locator' | 'headingPath' | 'text'>,
): PassageDraft[] {
  const adr = isAdr(path);
  const out: PassageDraft[] = [];
  const headings: { level: number; text: string; title: boolean }[] = [];
  const slugs = new Map<string, number>();
  let slug = '';
  let blockIndex = -1;
  let seenHeading = false;
  let emitted = false;

  const headingPath = () =>
    headings.filter((one) => adr || !one.title).map((one) => one.text);
  const add = (at: string, text: string) => {
    const words = inlineText(text);
    if (!words) return;
    emitted = true;
    out.push({
      ...base,
      locator: `${path}#${slug}/${at}`,
      headingPath: headingPath(),
      text: words,
    });
  };

  // What's being collected: a paragraph, a list, a table.
  let paragraph: string[] = [];
  /** A list item, and how many items are nested in it so far. */
  interface ListItem {
    at: string;
    parts: string[];
    children: number;
  }
  /** The items open at each depth, by their marker's indent; `items`: all of the list's, in order. */
  let list: { indent: number; item: ListItem }[] = [];
  let items: ListItem[] = [];
  /** The list itself, as the parent of its top-level items. */
  let root: ListItem = { at: '', parts: [], children: 0 };
  let table: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) add(String(++blockIndex), paragraph.join(' '));
    paragraph = [];
  };
  const flushList = () => {
    for (const one of items) add(one.at, one.parts.join(' '));
    list = [];
    items = [];
  };
  const flushTable = () => {
    if (!table.length) return;
    const at = ++blockIndex;
    const header = table.length > 1 && isTableRule(table[1]);
    const names = header ? tableCells(table[0]) : null;
    table.forEach((line, row) => {
      if (header && row < 2) return;
      const text = tableCells(line)
        .map((cell, column) =>
          names?.[column] && cell ? `${names[column]}: ${cell}` : cell,
        )
        .filter(Boolean)
        .join(' · ');
      add(`${at}/row${header ? row - 1 : row}`, text);
    });
    table = [];
  };
  const flush = () => {
    flushParagraph();
    flushList();
    flushTable();
  };

  const heading = (level: number, raw: string) => {
    flush();
    const text = inlineText(closeHeading(raw.trim()));
    const title = !seenHeading && level === 1 && !emitted;
    seenHeading = true;
    while (headings.length && headings[headings.length - 1].level >= level) {
      headings.pop();
    }
    headings.push({ level, text, title });
    const base = headingSlug(text);
    const count = slugs.get(base) ?? 0;
    slugs.set(base, count + 1);
    slug = count ? `${base}-${count}` : base;
    blockIndex = -1;
  };

  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let at = 0;
  // Front matter: `---` on the first line, to the next `---` or `...`.
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex(
      (line, index) =>
        index > 0 && (line.trim() === '---' || line.trim() === '...'),
    );
    if (end > 0) at = end + 1;
  }
  let fence: string | null = null;
  let blank = false;
  let comment = false;
  let html = false;
  for (; at < lines.length; at++) {
    const line = lines[at];
    const trimmed = line.trim();
    if (fence) {
      if (trimmed.startsWith(fence)) fence = null;
      continue;
    }
    if (comment) {
      if (trimmed.includes('-->')) comment = false;
      continue;
    }
    if (html) {
      if (!trimmed) html = false;
      continue;
    }
    const opens = FENCE.exec(line);
    if (opens) {
      flush();
      fence = opens[1][0].repeat(3);
      continue;
    }
    if (!trimmed) {
      flushParagraph();
      flushTable();
      blank = true;
      continue;
    }
    const afterBlank = blank;
    blank = false;
    if (trimmed.startsWith('<!--')) {
      flush();
      comment = !trimmed.includes('-->');
      continue;
    }
    if (/^<\/?[A-Za-z]/.test(trimmed)) {
      flush();
      html = true;
      continue;
    }
    if (/^(?:import|export)\s/.test(line) || REFERENCE.test(line)) continue;
    const atx = ATX.exec(line);
    if (atx) {
      heading(atx[1].length, atx[2]);
      continue;
    }
    const setext = SETEXT.exec(line);
    if (setext && paragraph.length === 1 && !list.length) {
      const [text] = paragraph;
      paragraph = [];
      heading(setext[1][0] === '=' ? 1 : 2, text);
      continue;
    }
    if (isThematic(line)) {
      flush();
      continue;
    }
    if (trimmed.startsWith('|')) {
      flushParagraph();
      flushList();
      table.push(trimmed);
      continue;
    }
    flushTable();
    const item = ITEM.exec(line);
    if (item) {
      flushParagraph();
      const indent = indentOf(item[1]);
      if (!list.length) {
        blockIndex++;
        root = { at: String(blockIndex), parts: [], children: 0 };
      }
      while (list.length && list[list.length - 1].indent > indent) list.pop();
      // A sibling of the open item at this indent replaces it.
      if (list.length && list[list.length - 1].indent === indent) list.pop();
      const parent = list[list.length - 1]?.item ?? root;
      const one: ListItem = {
        at: `${parent.at}.${parent.children++}`,
        parts: [item[2].replace(TASK, '')],
        children: 0,
      };
      list.push({ indent, item: one });
      items.push(one);
      continue;
    }
    const text = trimmed.replace(/^(?:>[ \t]?)+/, '');
    // A line goes on with the item above it; after a blank line, with the
    // innermost item it's indented under, if any.
    if (list.length && afterBlank) {
      const indent = indentOf(/^[ \t]*/.exec(line)![0]);
      while (list.length && list[list.length - 1].indent >= indent) list.pop();
    }
    if (list.length) list[list.length - 1].item.parts.push(text);
    else {
      flushList();
      if (text) paragraph.push(text);
    }
  }
  flush();
  return out;
}

/** Markdown files at HEAD as `doc` passages. */
export const docs: ItemExtractor = {
  id: 'knowledge.docs',
  version: 1,
  kinds: ['git.file'],
  extract(item) {
    if (item.kind !== 'git.file') return {};
    const { content } = item;
    if (content.rev !== 'HEAD' || !MARKDOWN.test(content.path)) return {};
    if ('deleted' in content && content.deleted) return {};
    return {
      passages: markdownPassages(content.path, content.text, {
        kind: 'doc',
        author: item.author,
        writtenAt: item.occurredAt,
      }),
    };
  },
};
