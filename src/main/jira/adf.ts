// Atlassian Document Format (Jira rich text) stops here: plain text, Markdown
// and the account ids it mentions are all the rest of the app sees.

import { attachmentHref } from '../../shared/attachments';

interface AdfNode {
  type?: string;
  text?: string;
  attrs?: { id?: string; text?: string };
  content?: unknown[];
}

const BLOCKS = new Set([
  'paragraph',
  'heading',
  'listItem',
  'blockquote',
  'codeBlock',
]);

/** Plain text, mentions as their `@Name` text, blocks on their own lines. */
export function adfText(node: unknown): string {
  const walk = (value: unknown): string => {
    if (!value || typeof value !== 'object') return '';
    const n = value as AdfNode;
    if (n.type === 'mention') return n.attrs?.text ?? '';
    if (n.type === 'hardBreak') return '\n';
    if (typeof n.text === 'string') return n.text;
    const inner = (n.content ?? []).map(walk).join('');
    return n.type && BLOCKS.has(n.type) ? `${inner}\n` : inner;
  };
  return walk(node)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Account ids mentioned anywhere in the document. */
export function adfMentions(node: unknown): string[] {
  const ids: string[] = [];
  const walk = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    const n = value as AdfNode;
    if (n.type === 'mention' && n.attrs?.id) ids.push(n.attrs.id);
    for (const child of n.content ?? []) walk(child);
  };
  walk(node);
  return ids;
}

/** True when a field value (ADF, string or null) has no text. */
export function isEmptyField(value: unknown) {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  return adfText(value) === '';
}

// --- Markdown ---------------------------------------------------------------

interface AdfMark {
  type?: string;
  attrs?: { href?: string };
}

interface AdfAny {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: AdfMark[];
  content?: unknown[];
}

const isNode = (value: unknown): value is AdfAny =>
  !!value && typeof value === 'object';

const children = (node: AdfAny) => (node.content ?? []).filter(isNode);

const attr = (node: AdfAny, name: string) => {
  const value = node.attrs?.[name];
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : undefined;
};

/** Inline node types; anything else with content is drawn as blocks. */
const INLINE = new Set([
  'text',
  'mention',
  'emoji',
  'hardBreak',
  'inlineCard',
  'status',
  'date',
  'mediaInline',
  'placeholder',
  'inlineExtension',
]);

/** Characters Markdown would read as syntax inside running text. */
const escapeText = (text: string) =>
  text.replace(/[\\`*[\]]/g, (c) => `\\${c}`).replace(/~~/g, '\\~\\~');

/** Line starts that would turn a paragraph into another block. */
const escapeLineStarts = (text: string) =>
  text
    .split('\n')
    .map((line) =>
      line
        .replace(
          /^(\s*)(#{1,6}(?=\s|$)|>|[-+](?=\s|$)|-{3,}|={2,}|_{3,})/,
          '$1\\$2',
        )
        .replace(/^(\s*)(\d+)([.)])(?=\s|$)/, '$1$2\\$3'),
    )
    .join('\n');

/** A code span whose fence outlasts any backtick run inside it. */
function codeSpan(text: string) {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map((r) => r.length),
  );
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

/** A link target with nothing that would end it early. */
const safeHref = (href: string) =>
  href.replace(
    /[\s()<>]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );

const MARK_ORDER = ['code', 'strike', 'em', 'strong', 'link'];

const marksKey = (marks: AdfMark[] | undefined) =>
  (marks ?? [])
    .filter((mark) => mark.type && MARK_ORDER.includes(mark.type))
    .map((mark) =>
      mark.type === 'link' ? `link:${mark.attrs?.href ?? ''}` : mark.type,
    )
    .sort()
    .join('|');

/** One run of text with its marks, whitespace kept outside the markers. */
function markedText(text: string, marks: AdfMark[] = []) {
  const has = (type: string) => marks.find((mark) => mark.type === type);
  if (has('code')) {
    const link = has('link')?.attrs?.href;
    const code = codeSpan(text);
    return link ? `[${code}](${safeHref(link)})` : code;
  }
  const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? [
    '',
    '',
    text,
    '',
  ];
  if (!core) return text;
  let out = escapeText(core);
  if (has('strike')) out = `~~${out}~~`;
  if (has('em')) out = `*${out}*`;
  if (has('strong')) out = `**${out}**`;
  const href = has('link')?.attrs?.href;
  if (href) out = `[${out}](${safeHref(href)})`;
  return `${lead}${out}${trail}`;
}

function mediaName(node: AdfAny) {
  return (
    attr(node, 'alt') ?? attr(node, '__fileName') ?? attr(node, 'fileName')
  );
}

/**
 * An embedded file as a reference to the issue's attachment of that name
 * (`![name](attachment:name)` for a block, `[name](attachment:name)` inline),
 * which the renderer resolves. External media (a URL) is never loaded: it
 * stays a placeholder, like a file with no name.
 */
function mediaRef(node: AdfAny, block: boolean) {
  const name = mediaName(node);
  if (!name || attr(node, 'type') === 'external') {
    return `\\[attachment: ${escapeText(name ?? 'file')}\\]`;
  }
  return `${block ? '!' : ''}[${escapeText(name)}](${attachmentHref(name)})`;
}

function inlineAtom(node: AdfAny): string {
  switch (node.type) {
    case 'mention': {
      const name = (attr(node, 'text') ?? '').replace(/^@/, '');
      return name ? `@${escapeText(name)}` : '@someone';
    }
    case 'emoji':
      return attr(node, 'text') ?? attr(node, 'shortName') ?? '';
    case 'hardBreak':
      return '\\\n';
    case 'inlineCard': {
      const url = attr(node, 'url');
      return url ? `[${escapeText(url)}](${safeHref(url)})` : '';
    }
    case 'status': {
      const text = attr(node, 'text');
      return text ? codeSpan(text.toUpperCase()) : '';
    }
    case 'date': {
      const at = Number(attr(node, 'timestamp'));
      return Number.isFinite(at) && at > 0
        ? new Date(at).toISOString().slice(0, 10)
        : '';
    }
    case 'mediaInline':
      return mediaRef(node, false);
    case 'placeholder':
      return '';
    default:
      return typeof node.text === 'string'
        ? escapeText(node.text)
        : inline(children(node));
  }
}

/** Inline content; neighbouring text with the same marks is merged first. */
function inline(nodes: AdfAny[]): string {
  let out = '';
  for (let index = 0; index < nodes.length; ) {
    const node = nodes[index];
    if (node.type === 'text' && typeof node.text === 'string') {
      const key = marksKey(node.marks);
      let text = node.text;
      let next = index + 1;
      while (
        next < nodes.length &&
        nodes[next].type === 'text' &&
        marksKey(nodes[next].marks) === key
      ) {
        text += nodes[next].text ?? '';
        next++;
      }
      out += markedText(text, node.marks);
      index = next;
      continue;
    }
    out += inlineAtom(node);
    index++;
  }
  return out;
}

const indent = (text: string, by: string, first = by) =>
  text
    .split('\n')
    .map((line, index) => (line ? (index === 0 ? first : by) + line : line))
    .join('\n');

/** A list item's blocks: tight, so a nested list follows its line directly. */
function listItem(node: AdfAny, marker: string) {
  const body = blocks(children(node), '\n') || '';
  return indent(body, ' '.repeat(marker.length), marker);
}

function list(node: AdfAny) {
  const items = children(node);
  if (node.type === 'orderedList') {
    const start = Number(attr(node, 'order') ?? 1) || 1;
    return items
      .map((item, index) => listItem(item, `${start + index}. `))
      .join('\n');
  }
  return items.map((item) => listItem(item, '- ')).join('\n');
}

function table(node: AdfAny) {
  const rows = children(node).map((row) =>
    children(row).map((cell) =>
      blocks(children(cell), ' ')
        .replace(/\\\n/g, ' ')
        .replace(/\n+/g, ' ')
        .replace(/\|/g, '\\|')
        .trim(),
    ),
  );
  if (rows.length === 0) return '';
  const width = Math.max(1, ...rows.map((row) => row.length));
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
  const [header, ...body] = rows;
  return [
    line(header),
    `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
    ...body.map(line),
  ].join('\n');
}

function codeBlock(node: AdfAny) {
  const text = children(node)
    .map((child) => child.text ?? '')
    .join('');
  const longest = Math.max(
    2,
    ...(text.match(/^`+/gm) ?? []).map((run) => run.length),
  );
  const fence = '`'.repeat(longest + 1);
  const language = (attr(node, 'language') ?? '').replace(/\s/g, '');
  return `${fence}${language}\n${text.replace(/\n$/, '')}\n${fence}`;
}

function block(node: AdfAny): string {
  switch (node.type) {
    case 'paragraph':
      return escapeLineStarts(inline(children(node)));
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(attr(node, 'level')) || 1));
      const text = inline(children(node)).replace(/\\\n/g, ' ');
      return text ? `${'#'.repeat(level)} ${text}` : '';
    }
    case 'bulletList':
    case 'orderedList':
      return list(node);
    case 'taskList':
    case 'decisionList':
      return children(node)
        .map((item) => {
          const done = attr(item, 'state') === 'DONE';
          const mark = item.type === 'taskItem' ? (done ? '[x] ' : '[ ] ') : '';
          // Task items hold inline content directly.
          const content = children(item);
          const body = content.some((c) => !INLINE.has(c.type ?? ''))
            ? blocks(content, '\n')
            : inline(content);
          return indent(`${mark}${body}`, '  ', '- ');
        })
        .join('\n');
    case 'codeBlock':
      return codeBlock(node);
    case 'blockquote':
    case 'panel':
      return blocks(children(node))
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n');
    case 'rule':
      return '---';
    case 'table':
      return table(node);
    case 'mediaSingle':
    case 'mediaGroup':
      return (
        children(node)
          .filter((child) => child.type === 'media')
          .map((child) => mediaRef(child, true))
          // A group's files sit side by side, as Jira shows them.
          .join(' ')
      );
    case 'media':
      return mediaRef(node, true);
    case 'expand':
    case 'nestedExpand': {
      const title = attr(node, 'title');
      const body = blocks(children(node));
      return title ? `**${escapeText(title)}**\n\n${body}` : body;
    }
    case 'blockCard':
    case 'embedCard': {
      const url = attr(node, 'url');
      return url ? `[${escapeText(url)}](${safeHref(url)})` : '';
    }
    default: {
      if (typeof node.text === 'string') return escapeText(node.text);
      const content = children(node);
      if (content.length === 0) {
        const text = attr(node, 'text');
        return text ? escapeText(text) : '';
      }
      return content.every((child) => INLINE.has(child.type ?? ''))
        ? escapeLineStarts(inline(content))
        : blocks(content);
    }
  }
}

function blocks(nodes: AdfAny[], separator = '\n\n'): string {
  const out: string[] = [];
  let run: AdfAny[] = [];
  // Stray inline nodes between blocks form a paragraph of their own.
  const flush = () => {
    if (run.length) out.push(escapeLineStarts(inline(run)));
    run = [];
  };
  for (const node of nodes) {
    if (INLINE.has(node.type ?? '')) {
      run.push(node);
      continue;
    }
    flush();
    out.push(block(node));
  }
  flush();
  return out.filter((text) => text.trim() !== '').join(separator);
}

/**
 * GitHub-flavoured Markdown: headings, emphasis, code, links, mentions as
 * `@Name`, nested lists, code blocks, quotes, rules, tables, and embedded
 * files as `attachment:` links (shared/attachments.ts). A plain string
 * (Jira's v2 text) passes through.
 */
export function adfMarkdown(node: unknown): string {
  if (typeof node === 'string') return node.trim();
  if (!isNode(node)) return '';
  const out = node.type === 'doc' ? blocks(children(node)) : block(node);
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

/** What a node or mark is called when an edit would drop it. */
const LOST: Record<string, string> = {
  mention: 'mentions',
  panel: 'panels',
  expand: 'expands',
  nestedExpand: 'expands',
  status: 'status lozenges',
  date: 'dates',
  inlineCard: 'smart links',
  blockCard: 'smart links',
  embedCard: 'smart links',
  media: 'images and files',
  mediaInline: 'images and files',
  mediaSingle: 'images and files',
  mediaGroup: 'images and files',
  decisionList: 'decisions',
  layoutSection: 'layouts',
  extension: 'macros',
  bodiedExtension: 'macros',
  inlineExtension: 'macros',
  textColor: 'text colours',
  backgroundColor: 'text colours',
  underline: 'underlines',
  subsup: 'sub- and superscripts',
  alignment: 'alignment',
  indentation: 'indentation',
};

/**
 * What a document holds that the app's Markdown can't write back (panels,
 * mentions, files…): editing it here would drop them. Empty when an edit
 * keeps everything.
 */
export function adfLoses(node: unknown): string[] {
  const lost = new Set<string>();
  const walk = (value: unknown) => {
    if (!isNode(value)) return;
    if (value.type && LOST[value.type]) lost.add(LOST[value.type]);
    for (const mark of value.marks ?? []) {
      if (mark.type && LOST[mark.type]) lost.add(LOST[mark.type]);
    }
    for (const child of children(value)) walk(child);
  };
  walk(node);
  return [...lost];
}
