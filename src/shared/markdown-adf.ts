// Markdown → Atlassian Document Format, for text written in the app (comments,
// descriptions). The inverse of `adfMarkdown`: reads the same subset through
// the shared reader, so what the app shows is what Jira gets. Embedded files
// can't be uploaded from here: they go as their name in brackets.

import {
  inlineText,
  mentionId,
  parseMarkdown,
  type MdBlock,
  type MdInline,
  type MdItem,
} from './markdown';

interface AdfMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface AdfNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: AdfMark[];
  content?: AdfNode[];
}

export interface AdfDoc {
  type: 'doc';
  version: 1;
  content: AdfNode[];
}

const MARK: Record<'strong' | 'em' | 'del', string> = {
  strong: 'strong',
  em: 'em',
  del: 'strike',
};

function inline(nodes: MdInline[], marks: AdfMark[] = []): AdfNode[] {
  const text = (value: string, extra: AdfMark[] = marks): AdfNode[] =>
    value
      ? [{ type: 'text', text: value, ...(extra.length && { marks: extra }) }]
      : [];
  return nodes.flatMap((node): AdfNode[] => {
    switch (node.kind) {
      case 'text':
        return text(node.text);
      case 'break':
        return [{ type: 'hardBreak' }];
      // Code takes no other mark but a link.
      case 'code':
        return text(node.text, [
          { type: 'code' },
          ...marks.filter((mark) => mark.type === 'link'),
        ]);
      case 'link': {
        const id = mentionId(node.href);
        if (id) {
          const name = inlineText(node.children).trim().replace(/^@/, '');
          return [{ type: 'mention', attrs: { id, text: `@${name}` } }];
        }
        return inline(node.children, [
          ...marks.filter((mark) => mark.type !== 'link'),
          { type: 'link', attrs: { href: node.href } },
        ]);
      }
      case 'attachment':
        return text(`[${node.name}]`);
      default:
        return inline(node.children, [...marks, { type: MARK[node.kind] }]);
    }
  });
}

const paragraph = (children: MdInline[]): AdfNode => ({
  type: 'paragraph',
  content: inline(children),
});

/** A cell, or a block where only inline content may go, as one paragraph. */
const asParagraph = (block: MdBlock): AdfNode[] => {
  if (block.kind === 'paragraph' || block.kind === 'heading')
    return [paragraph(block.children)];
  return blocks([block]);
};

/** A list item starts with a paragraph or a list; anything else is wrapped. */
function itemBlocks(node: AdfNode): AdfNode[] {
  if (node.type === 'heading') {
    return [{ type: 'paragraph', content: node.content ?? [] }];
  }
  if (
    node.type === 'blockquote' ||
    node.type === 'rule' ||
    node.type === 'table'
  ) {
    return (node.content ?? []).filter((child) => child.type === 'paragraph');
  }
  return [node];
}

function listItem(item: MdItem): AdfNode {
  const content = blocks(item.blocks).flatMap((node) => itemBlocks(node));
  return {
    type: 'listItem',
    content: content.length ? content : [{ type: 'paragraph', content: [] }],
  };
}

function list(block: Extract<MdBlock, { kind: 'list' }>): AdfNode {
  // Task items hold inline content only: a list of plain one-line tasks
  // becomes Jira's checklist, anything else a list with [x] kept as text.
  const tasks = block.items.every(
    (item) =>
      item.task !== undefined &&
      item.blocks.length <= 1 &&
      (item.blocks[0]?.kind ?? 'paragraph') === 'paragraph',
  );
  if (tasks) {
    return {
      type: 'taskList',
      attrs: { localId: crypto.randomUUID() },
      content: block.items.map((item) => {
        const first = item.blocks[0];
        return {
          type: 'taskItem',
          attrs: {
            localId: crypto.randomUUID(),
            state: item.task ? 'DONE' : 'TODO',
          },
          content: first?.kind === 'paragraph' ? inline(first.children) : [],
        };
      }),
    };
  }
  const items = block.items.map((item) =>
    item.task === undefined
      ? item
      : {
          blocks: [
            {
              kind: 'paragraph' as const,
              children: [
                { kind: 'text' as const, text: item.task ? '[x] ' : '[ ] ' },
                ...(item.blocks[0]?.kind === 'paragraph'
                  ? item.blocks[0].children
                  : []),
              ],
            },
            ...item.blocks.slice(item.blocks[0]?.kind === 'paragraph' ? 1 : 0),
          ],
        },
  );
  return block.ordered
    ? {
        type: 'orderedList',
        attrs: { order: block.start },
        content: items.map(listItem),
      }
    : { type: 'bulletList', content: items.map(listItem) };
}

function blocks(source: MdBlock[]): AdfNode[] {
  return source.flatMap((block): AdfNode[] => {
    switch (block.kind) {
      case 'paragraph':
        return [paragraph(block.children)];
      case 'heading':
        return [
          {
            type: 'heading',
            attrs: { level: block.level },
            content: inline(block.children),
          },
        ];
      case 'code':
        return [
          {
            type: 'codeBlock',
            ...(block.language && { attrs: { language: block.language } }),
            content: block.text ? [{ type: 'text', text: block.text }] : [],
          },
        ];
      case 'quote':
        // A quote holds paragraphs, lists and code; a heading reads as a paragraph.
        return [
          {
            type: 'blockquote',
            content: block.blocks.flatMap((inner) =>
              inner.kind === 'heading' ? asParagraph(inner) : blocks([inner]),
            ),
          },
        ];
      case 'rule':
        return [{ type: 'rule' }];
      case 'list':
        return [list(block)];
      case 'table': {
        const row = (cells: MdInline[][], type: string): AdfNode => ({
          type: 'tableRow',
          content: cells.map((cell) => ({
            type,
            content: [paragraph(cell)],
          })),
        });
        return [
          {
            type: 'table',
            content: [
              row(block.header, 'tableHeader'),
              ...block.rows.map((cells) => row(cells, 'tableCell')),
            ],
          },
        ];
      }
    }
  });
}

/** Markdown as a Jira document. Blank text is an empty document. */
export function markdownAdf(source: string): AdfDoc {
  return { type: 'doc', version: 1, content: blocks(parseMarkdown(source)) };
}
