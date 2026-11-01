// What `RichTextPresenter` reads off stored ADF: each node's words and tone.
// The walk over the document is the presenter's, since it is the drawing.

import type { RichNode } from '../../shared/rich-text';

/** An attribute as text; anything else is nothing. */
export const str = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const isNode = (value: unknown): value is RichNode =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as RichNode).type === 'string';

/** Stored ADF, when it is a document; else null (Markdown draws instead). */
export const richDoc = (adf: unknown) =>
  isNode(adf) && adf.type === 'doc' && Array.isArray(adf.content) ? adf : null;

/** A node's children, what isn't a node left out. */
export const kids = (node: RichNode) => (node.content ?? []).filter(isNode);

/** All the text under some nodes. */
export const textOf = (nodes: RichNode[]): string =>
  nodes.map((node) => node.text ?? textOf(kids(node))).join('');

/** A status lozenge's colour, as Jira names it, in the app's tones. */
const STATUS_TONES = {
  blue: 'info',
  green: 'ok',
  yellow: 'turn',
  red: 'bad',
  purple: 'rev',
} as const;

/** A status lozenge's label and tone; none without a label. */
export function statusChip(attrs: Record<string, unknown>) {
  const label = str(attrs.text).toUpperCase();
  if (!label) return null;
  return {
    label,
    tone: STATUS_TONES[str(attrs.color) as keyof typeof STATUS_TONES],
  };
}

/** A date node's day, as Jira's own text shows it; none when it isn't one. */
export function dateLabel(timestamp: unknown) {
  const at = Number(timestamp);
  if (!Number.isFinite(at) || at <= 0) return null;
  return new Date(at).toLocaleDateString(undefined, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** A mention as read: one `@`, whatever the node holds. */
export const mentionLabel = (attrs: Record<string, unknown>) =>
  `@${str(attrs.text).replace(/^@/, '') || 'someone'}`;

/** A media node's file name, as main names it in the Markdown. */
export const mediaName = (node: RichNode) =>
  str(node.attrs?.alt) ||
  str(node.attrs?.__fileName) ||
  str(node.attrs?.fileName);

/** A media node with nothing to show: its name in words. */
export const attachmentNote = (name: string) =>
  `[attachment: ${name || 'file'}]`;

/** Block nodes that can sit in a task item (ADF's own hold only inline). */
const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'taskList',
  'codeBlock',
  'blockquote',
  'panel',
]);

/** Content with no block in it: it needs a paragraph around it. */
export const isInlineContent = (nodes: RichNode[]) =>
  nodes.every((node) => !BLOCK_TYPES.has(node.type));

/** ADF's inline nodes, drawn in a paragraph if they sit at block level. */
const INLINE_TYPES = new Set([
  'text',
  'mention',
  'emoji',
  'status',
  'date',
  'inlineCard',
  'mediaInline',
]);

export const isInlineNode = (node: RichNode) => INLINE_TYPES.has(node.type);
