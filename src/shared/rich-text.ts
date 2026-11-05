// Jira's rich text (ADF) ↔ the editor's (Tiptap JSON). Both are ProseMirror
// documents, so this is mostly renaming. What the editor has no node for
// (panels, media, smart links, status, dates, emoji, tables, macros…) is
// carried through whole as an atom with a label, so editing never drops it.
// See docs/data-layer.md › Rich text.

import { splitBareUrls } from './markdown';

/** A node of either document (`JSONContent` in Tiptap). */
export interface RichNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  marks?: RichMark[];
  text?: string;
}

export interface RichMark {
  type: string;
  attrs?: Record<string, unknown>;
}

/** An ADF document, as Jira takes it. */
export interface AdfDoc {
  type: 'doc';
  version: 1;
  content: RichNode[];
}

/** The editor's node types for ADF it carries through untouched. */
export const ADF_BLOCK = 'adfBlock';
export const ADF_INLINE = 'adfInline';
/** And for marks it has none of (text colour, sub/superscript…). */
export const ADF_MARK = 'adfMark';
/**
 * An issue tagged in the Assistant's box (`#PAY-12`, docs/assistant.md):
 * an atom in the editor, its `#KEY` text in ADF and Markdown.
 */
export const ISSUE_TAG = 'issueTag';

/** ADF and editor names that differ; the rest are the same. */
const NODE_TO_EDITOR: Record<string, string> = { rule: 'horizontalRule' };
const NODE_TO_ADF: Record<string, string> = { horizontalRule: 'rule' };
const MARK_TO_EDITOR: Record<string, string> = {
  strong: 'bold',
  em: 'italic',
};
const MARK_TO_ADF: Record<string, string> = { bold: 'strong', italic: 'em' };

/** Nodes the editor has (by their ADF name). */
const KNOWN_BLOCKS = new Set([
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'codeBlock',
  'rule',
  'taskList',
  'taskItem',
]);
const KNOWN_INLINE = new Set(['text', 'hardBreak', 'mention']);
const KNOWN_MARKS = new Set([
  'strong',
  'em',
  'strike',
  'code',
  'link',
  'underline',
]);

/** ADF's inline node types: carried as inline atoms, the rest as blocks. */
const ADF_INLINE_TYPES = new Set([
  'emoji',
  'inlineCard',
  'status',
  'date',
  'mediaInline',
  'placeholder',
  'inlineExtension',
]);

const str = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** What a carried-through node is called on its chip. */
function chipLabel(node: RichNode): string {
  const attrs = node.attrs ?? {};
  switch (node.type) {
    case 'panel':
      return `${str(attrs.panelType) || 'Info'} panel`;
    case 'mediaSingle':
    case 'mediaGroup':
    case 'media':
    case 'mediaInline': {
      const media = node.type.startsWith('media') && node.content?.[0];
      const name =
        str(attrs.alt) ||
        (media ? str(media.attrs?.alt) || str(media.attrs?.__fileName) : '');
      return name ? `File: ${name}` : 'File';
    }
    case 'inlineCard':
    case 'blockCard':
    case 'embedCard':
      return str(attrs.url) || 'Link';
    case 'status':
      return str(attrs.text).toUpperCase() || 'Status';
    case 'date': {
      const at = Number(attrs.timestamp);
      return Number.isFinite(at) && at > 0
        ? new Date(at).toISOString().slice(0, 10)
        : 'Date';
    }
    case 'emoji':
      return str(attrs.text) || str(attrs.shortName) || 'Emoji';
    case 'table':
      return 'Table';
    case 'expand':
    case 'nestedExpand':
      return str(attrs.title) ? `Expand: ${str(attrs.title)}` : 'Expand';
    case 'decisionList':
      return 'Decisions';
    case 'layoutSection':
      return 'Layout';
    default:
      return node.type;
  }
}

function marksToEditor(marks: RichMark[] | undefined): RichMark[] | undefined {
  if (!marks?.length) return undefined;
  return marks.map((mark) => {
    if (!KNOWN_MARKS.has(mark.type)) {
      return { type: ADF_MARK, attrs: { mark } };
    }
    const type = MARK_TO_EDITOR[mark.type] ?? mark.type;
    return mark.type === 'link'
      ? { type, attrs: { href: str(mark.attrs?.href) } }
      : { type };
  });
}

function marksToAdf(marks: RichMark[] | undefined): RichMark[] | undefined {
  if (!marks?.length) return undefined;
  return marks.map((mark) => {
    if (mark.type === ADF_MARK) return mark.attrs?.mark as RichMark;
    const type = MARK_TO_ADF[mark.type] ?? mark.type;
    return mark.type === 'link'
      ? { type, attrs: { href: str(mark.attrs?.href) } }
      : { type };
  });
}

function nodeToEditor(node: RichNode): RichNode {
  const known = KNOWN_BLOCKS.has(node.type) || KNOWN_INLINE.has(node.type);
  if (!known) {
    const inline = ADF_INLINE_TYPES.has(node.type);
    return {
      type: inline ? ADF_INLINE : ADF_BLOCK,
      attrs: { adf: node, label: chipLabel(node) },
    };
  }
  const content = node.content?.map(nodeToEditor);
  switch (node.type) {
    case 'text':
      return {
        type: 'text',
        text: node.text ?? '',
        marks: marksToEditor(node.marks),
      };
    case 'mention':
      return {
        type: 'mention',
        attrs: {
          id: str(node.attrs?.id),
          label: str(node.attrs?.text).replace(/^@/, ''),
        },
      };
    case 'orderedList':
      return {
        type: 'orderedList',
        attrs: { start: Number(node.attrs?.order) || 1 },
        content,
      };
    case 'taskItem': {
      // ADF's task item holds inline content; the editor's holds blocks.
      const inline = (content ?? []).every(
        (child) =>
          child.type === 'text' ||
          child.type === 'hardBreak' ||
          child.type === 'mention' ||
          child.type === ADF_INLINE,
      );
      return {
        type: 'taskItem',
        attrs: { checked: node.attrs?.state === 'DONE' },
        content: inline ? [{ type: 'paragraph', content }] : content,
      };
    }
    default:
      return {
        type: NODE_TO_EDITOR[node.type] ?? node.type,
        ...(node.attrs ? { attrs: { ...node.attrs } } : {}),
        ...(content ? { content } : {}),
      };
  }
}

const localId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : String(Math.random()).slice(2);

/**
 * A text node's ADF: bare web addresses in it (`http://localhost:3000`,
 * left unlinked when nothing was typed after them) become links, as Jira's
 * own editor makes them; not in code.
 */
function textToAdf(node: RichNode, inCode: boolean): RichNode[] {
  const marks = marksToAdf(node.marks);
  const text = (value: string, extra?: RichMark): RichNode => {
    const all = [...(marks ?? []), ...(extra ? [extra] : [])];
    return { type: 'text', text: value, ...(all.length ? { marks: all } : {}) };
  };
  const plain =
    !inCode &&
    !node.marks?.some((mark) => mark.type === 'link' || mark.type === 'code');
  if (!plain) return [text(node.text ?? '')];
  return splitBareUrls(node.text ?? '').map((part) =>
    typeof part === 'string'
      ? text(part)
      : text(part.href, { type: 'link', attrs: { href: part.href } }),
  );
}

function nodeToAdf(node: RichNode, inCode = false): RichNode[] {
  if (node.type === ADF_BLOCK || node.type === ADF_INLINE) {
    const adf = node.attrs?.adf as RichNode | undefined;
    return adf ? [adf] : [];
  }
  const content = node.content?.flatMap((child) =>
    nodeToAdf(child, inCode || node.type === 'codeBlock'),
  );
  switch (node.type) {
    case 'text':
      return node.text ? textToAdf(node, inCode) : [];
    case ISSUE_TAG:
      return [{ type: 'text', text: `#${str(node.attrs?.key)}` }];
    case 'mention': {
      const label = str(node.attrs?.label);
      return [
        {
          type: 'mention',
          attrs: { id: str(node.attrs?.id), text: `@${label}` },
        },
      ];
    }
    case 'orderedList':
      return [
        {
          type: 'orderedList',
          attrs: { order: Number(node.attrs?.start) || 1 },
          content: content ?? [],
        },
      ];
    case 'taskList':
      return [
        {
          type: 'taskList',
          attrs: { localId: localId() },
          content: content ?? [],
        },
      ];
    case 'taskItem': {
      // Back to inline content: the item's paragraphs, joined by breaks.
      const inline: RichNode[] = [];
      for (const child of content ?? []) {
        if (child.type !== 'paragraph') continue;
        if (inline.length) inline.push({ type: 'hardBreak' });
        inline.push(...(child.content ?? []));
      }
      return [
        {
          type: 'taskItem',
          attrs: {
            localId: localId(),
            state: node.attrs?.checked ? 'DONE' : 'TODO',
          },
          content: inline,
        },
      ];
    }
    case 'codeBlock': {
      const language = str(node.attrs?.language);
      return [
        {
          type: 'codeBlock',
          ...(language ? { attrs: { language } } : {}),
          content: content ?? [],
        },
      ];
    }
    case 'heading':
      return [
        {
          type: 'heading',
          attrs: { level: Number(node.attrs?.level) || 1 },
          content: content ?? [],
        },
      ];
    default: {
      const type = NODE_TO_ADF[node.type] ?? node.type;
      if (content) return [{ type, content }];
      // Only a rule and a hard break go without a content list.
      const leaf = type === 'rule' || type === 'hardBreak';
      return [{ type, ...(leaf ? {} : { content: [] }) }];
    }
  }
}

const isNode = (value: unknown): value is RichNode =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as RichNode).type === 'string';

/** Jira's ADF → the editor's document. Anything else is an empty one. */
export function adfToEditor(adf: unknown): RichNode {
  const content =
    isNode(adf) && adf.type === 'doc' ? (adf.content ?? []).filter(isNode) : [];
  return {
    type: 'doc',
    content: content.length
      ? content.map(nodeToEditor)
      : [{ type: 'paragraph' }],
  };
}

/** The editor's document → Jira's ADF. Empty paragraphs at the ends go. */
export function editorToAdf(doc: RichNode): AdfDoc {
  const content = (doc.content ?? []).flatMap((node) => nodeToAdf(node));
  const blank = (node: RichNode) =>
    node.type === 'paragraph' && !node.content?.length;
  while (content.length && blank(content[content.length - 1])) content.pop();
  while (content.length && blank(content[0])) content.shift();
  return { type: 'doc', version: 1, content };
}

/** True when the document has nothing in it (no text, no atoms). */
export function isEmptyAdf(adf: AdfDoc) {
  return adf.content.length === 0;
}

/** An issue's tag as the editor inserts it: `#KEY`, then a space. */
export const issueTagNodes = (key: string): RichNode[] => [
  { type: ISSUE_TAG, attrs: { key } },
  { type: 'text', text: ' ' },
];

/** Someone mentioned as the editor inserts it: `@Name`, then a space. */
export const mentionNodes = (person: {
  id: string;
  name: string;
}): RichNode[] => [
  { type: 'mention', attrs: { id: person.id, label: person.name } },
  { type: 'text', text: ' ' },
];

const isTagOf = (node: RichNode, key: string) =>
  node.type === ISSUE_TAG && node.attrs?.key === key;

const tags = (node: RichNode, key: string): boolean =>
  isTagOf(node, key) || (node.content ?? []).some((child) => tags(child, key));

/**
 * The editor's document with `key` tagged: as it is when tagged already;
 * else in place of `replace`'s tag, or before the first line's words,
 * keeping everything written.
 */
export function tagIssue(
  doc: RichNode,
  key: string,
  replace: string | null,
): RichNode {
  if (tags(doc, key)) return doc;
  if (replace && tags(doc, replace)) {
    const swap = (node: RichNode): RichNode =>
      isTagOf(node, replace)
        ? { ...node, attrs: { key } }
        : node.content
          ? { ...node, content: node.content.map(swap) }
          : node;
    return swap(doc);
  }
  const [first, ...rest] = doc.content ?? [];
  const line =
    first?.type === 'paragraph'
      ? { ...first, content: [...issueTagNodes(key), ...(first.content ?? [])] }
      : { type: 'paragraph', content: issueTagNodes(key) };
  return {
    ...doc,
    content:
      first?.type === 'paragraph'
        ? [line, ...rest]
        : [line, ...(doc.content ?? [])],
  };
}
