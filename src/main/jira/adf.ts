// Atlassian Document Format (Jira rich text) stops here: plain text and the
// account ids it mentions are all the rest of the app sees.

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
