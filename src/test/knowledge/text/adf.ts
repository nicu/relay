// ADF builders for the text extractors' fixtures: the shapes Jira's editor
// writes (paragraphs with line breaks, nested lists, tables with a header
// row, panels, quotes, decisions, code blocks).

type Inline = string | { type: string; [key: string]: unknown };

const inline = (parts: Inline[]) =>
  parts.map((part) =>
    typeof part === 'string' ? { type: 'text', text: part } : part,
  );

export const br = { type: 'hardBreak' };
export const mention = (id: string, name: string) => ({
  type: 'mention',
  attrs: { id, text: `@${name}` },
});

export const p = (...parts: Inline[]) => ({
  type: 'paragraph',
  content: inline(parts),
});

/** A paragraph of lines joined by hard breaks. */
export const lines = (...values: string[]) =>
  p(...values.flatMap((value, at) => (at ? [br, value] : [value])));

export const h = (value: string, level = 2) => ({
  type: 'heading',
  attrs: { level },
  content: inline([value]),
});

/** A list item: its words, or its words and a nested list. */
export type Item = string | [string, ...Item[]];

const listItem = (item: Item): unknown => {
  if (typeof item === 'string') {
    return { type: 'listItem', content: [p(item)] };
  }
  const [words, ...nested] = item;
  return {
    type: 'listItem',
    content: [p(words), ul(...nested)],
  };
};

export const ul = (...items: Item[]) => ({
  type: 'bulletList',
  content: items.map(listItem),
});

export const ol = (...items: Item[]) => ({
  type: 'orderedList',
  attrs: { order: 1 },
  content: items.map(listItem),
});

const cell = (type: 'tableHeader' | 'tableCell') => (value: string) => ({
  type,
  attrs: {},
  content: [p(value)],
});

/** A table: the first row is its header. */
export const table = (header: string[], ...rows: string[][]) => ({
  type: 'table',
  attrs: { isNumberColumnEnabled: false, layout: 'default' },
  content: [
    { type: 'tableRow', content: header.map(cell('tableHeader')) },
    ...rows.map((row) => ({
      type: 'tableRow',
      content: row.map(cell('tableCell')),
    })),
  ],
});

export const panel = (...content: unknown[]) => ({
  type: 'panel',
  attrs: { panelType: 'info' },
  content,
});

export const quote = (...content: unknown[]) => ({
  type: 'blockquote',
  content,
});

export const code = (value: string, language = 'ts') => ({
  type: 'codeBlock',
  attrs: { language },
  content: [{ type: 'text', text: value }],
});

export const decisions = (...values: string[]) => ({
  type: 'decisionList',
  attrs: { localId: 'decisions' },
  content: values.map((value, at) => ({
    type: 'decisionItem',
    attrs: { localId: `decision-${at}`, state: 'DECIDED' },
    content: inline([value]),
  })),
});

export const doc = (...content: unknown[]) => ({
  type: 'doc',
  version: 1,
  content,
});
