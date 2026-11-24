// Rich text as the app draws it (`ProsePresenter`): blocks and their runs,
// read from Jira's ADF when it was stored, else from the Markdown main
// writes. Every link is already read here (an issue's is its key, a safe
// web link with the host to show, any other just its words), so drawing it
// decides nothing.

import type { ReactNode } from 'react';
import { isIssueKey } from '../../shared/issue-key';
import {
  inlineText,
  parseMarkdown,
  splitBareUrls,
  type MdBlock,
  type MdInline,
} from '../../shared/markdown';
import { richLink } from '../../shared/rich-link';
import type { RichMark, RichNode } from '../../shared/rich-text';
import {
  attachmentNote,
  dateLabel,
  isInlineContent,
  isInlineNode,
  kids,
  mediaName,
  mentionLabel,
  richDoc,
  statusChip,
  str,
  textOf,
} from './richText';

/** Draws an embedded file, named by its file name. */
export type RenderAttachment = (name: string, block: boolean) => ReactNode;

/** A run of rich text. */
export type ProseInline =
  /** Words, their keys, PRs and (`mentions`) `@Full Name`s linked (`LinkedTextPresenter`). */
  | { kind: 'text'; text: string; mentions?: boolean }
  /** Words drawn as they are (an emoji, a link going nowhere, a file's note). */
  | { kind: 'plain'; text: string }
  | { kind: 'break' }
  | { kind: 'code'; text: string }
  | {
      kind: 'strong' | 'em' | 'del' | 'underline';
      children: ProseInline[];
    }
  /** A link to an issue: drawn as its key. */
  | { kind: 'issue'; key: string }
  /** A safe web link; `target`: its real host, when it should show. */
  | { kind: 'web'; href: string; target?: string; children: ProseInline[] }
  /** An embedded file, by name, inline or as a block. */
  | { kind: 'attachment'; name: string; block: boolean }
  | { kind: 'mention'; label: string }
  /** A status lozenge or a date. */
  | {
      kind: 'chip';
      testId: 'rich-text-status' | 'rich-text-date';
      label: string;
      tone?: 'ok' | 'turn' | 'bad' | 'rev' | 'info';
    };

/** A table's cell: runs (Markdown's), or blocks (ADF's). */
export type ProseCell = { inline: ProseInline[] } | { blocks: ProseBlock[] };

export interface ProseItem {
  /** A task: done or not; undefined for a plain item. */
  task?: boolean;
  blocks: ProseBlock[];
}

export type ProseBlock =
  | { kind: 'paragraph'; children: ProseInline[] }
  | { kind: 'heading'; level: number; children: ProseInline[] }
  | { kind: 'code'; language: string; text: string }
  | { kind: 'quote'; blocks: ProseBlock[] }
  | { kind: 'rule' }
  | { kind: 'list'; ordered: boolean; start?: number; items: ProseItem[] }
  | { kind: 'table'; header: ProseCell[]; rows: ProseCell[][] };

export interface ProseOptions {
  /** Show the host after every web link: text a model wrote. */
  revealLinkTargets?: boolean;
}

/** A link's runs: an issue's key, a web link, or (going nowhere) its words. */
function linkRuns(
  href: string,
  label: string,
  children: ProseInline[],
  { revealLinkTargets }: ProseOptions,
): ProseInline[] {
  const link = richLink(href, label, revealLinkTargets);
  if (link.kind === 'issue') return [{ kind: 'issue', key: link.key }];
  if (link.kind === 'text') return children;
  return [{ kind: 'web', href, target: link.target, children }];
}

function mdInline(nodes: MdInline[], options: ProseOptions): ProseInline[] {
  return nodes.flatMap((node): ProseInline[] => {
    switch (node.kind) {
      case 'text':
        return [{ kind: 'text', text: node.text, mentions: true }];
      case 'break':
        return [{ kind: 'break' }];
      case 'code':
        // A key in backticks (models often write `PAY-12`) is still a key.
        return isIssueKey(node.text)
          ? [{ kind: 'text', text: node.text }]
          : [{ kind: 'code', text: node.text }];
      case 'strong':
      case 'em':
      case 'del':
        return [
          { kind: node.kind, children: mdInline(node.children, options) },
        ];
      case 'attachment':
        return [{ kind: 'attachment', name: node.name, block: node.block }];
      case 'link':
        return linkRuns(
          node.href,
          inlineText(node.children),
          mdInline(node.children, options),
          options,
        );
    }
  });
}

function mdBlock(node: MdBlock, options: ProseOptions): ProseBlock {
  switch (node.kind) {
    case 'paragraph':
      return { kind: 'paragraph', children: mdInline(node.children, options) };
    case 'heading':
      return {
        kind: 'heading',
        level: node.level,
        children: mdInline(node.children, options),
      };
    case 'code':
    case 'rule':
      return node;
    case 'quote':
      return {
        kind: 'quote',
        blocks: node.blocks.map((block) => mdBlock(block, options)),
      };
    case 'list':
      return {
        kind: 'list',
        ordered: node.ordered,
        start: node.start,
        items: node.items.map((item) => ({
          task: item.task,
          blocks: item.blocks.map((block) => mdBlock(block, options)),
        })),
      };
    case 'table':
      return {
        kind: 'table',
        header: node.header.map((cell) => ({
          inline: mdInline(cell, options),
        })),
        rows: node.rows.map((row) =>
          row.map((cell) => ({ inline: mdInline(cell, options) })),
        ),
      };
  }
}

/** Markdown (as main writes it from Jira's rich text), as blocks. */
export function markdownBlocks(
  text: string,
  options: ProseOptions = {},
): ProseBlock[] {
  return parseMarkdown(text).map((block) => mdBlock(block, options));
}

const MARK_KINDS = {
  strong: 'strong',
  em: 'em',
  strike: 'del',
  underline: 'underline',
} as const;

/** A text node's runs, inside its marks (bold, a link, …). */
function markedRuns(
  content: ProseInline[],
  label: string,
  marks: RichMark[],
  options: ProseOptions,
): ProseInline[] {
  let out = content;
  let href = '';
  for (const mark of marks) {
    const kind = MARK_KINDS[mark.type as keyof typeof MARK_KINDS];
    if (kind) out = [{ kind, children: out }];
    else if (mark.type === 'link') href = str(mark.attrs?.href);
  }
  return href ? linkRuns(href, label, out, options) : out;
}

/** A media node: its file, or (none to draw) its name in words. */
const fileRun = (node: RichNode, block: boolean): ProseInline => {
  const name = mediaName(node);
  return name && node.attrs?.type !== 'external'
    ? { kind: 'attachment', name, block }
    : { kind: 'plain', text: attachmentNote(name) };
};

function richInline(nodes: RichNode[], options: ProseOptions): ProseInline[] {
  return nodes.flatMap((node): ProseInline[] => {
    const attrs = node.attrs ?? {};
    switch (node.type) {
      case 'text': {
        const marks = node.marks ?? [];
        const value = node.text ?? '';
        if (marks.some((mark) => mark.type === 'code')) {
          return markedRuns(
            [{ kind: 'code', text: value }],
            value,
            marks,
            options,
          );
        }
        const linked = marks.some((mark) => mark.type === 'link');
        const runs: ProseInline[] = linked
          ? [{ kind: 'plain', text: value }]
          : splitBareUrls(value).flatMap((part): ProseInline[] =>
              typeof part === 'string'
                ? [{ kind: 'text', text: part }]
                : linkRuns(
                    part.href,
                    part.href,
                    [{ kind: 'plain', text: part.href }],
                    options,
                  ),
            );
        return markedRuns(runs, value, marks, options);
      }
      case 'hardBreak':
        return [{ kind: 'break' }];
      case 'mention':
        return [{ kind: 'mention', label: mentionLabel(attrs) }];
      case 'emoji':
        return [
          { kind: 'plain', text: str(attrs.text) || str(attrs.shortName) },
        ];
      case 'status': {
        const chip = statusChip(attrs);
        return chip
          ? [{ kind: 'chip', testId: 'rich-text-status', ...chip }]
          : [];
      }
      case 'date': {
        const label = dateLabel(attrs.timestamp);
        return label ? [{ kind: 'chip', testId: 'rich-text-date', label }] : [];
      }
      case 'inlineCard': {
        const url = str(attrs.url);
        return url
          ? linkRuns(url, url, [{ kind: 'plain', text: url }], options)
          : [];
      }
      case 'mediaInline':
        return [fileRun(node, false)];
      case 'placeholder':
        return [];
      default:
        if (node.content) return richInline(kids(node), options);
        return node.text ? [{ kind: 'plain', text: node.text }] : [];
    }
  });
}

/** Task items hold inline content; a nested task list follows its item. */
function taskItems(node: RichNode, options: ProseOptions): ProseItem[] {
  const items: ProseItem[] = [];
  for (const child of kids(node)) {
    if (child.type === 'taskItem') {
      const content = kids(child);
      items.push({
        task: child.attrs?.state === 'DONE',
        blocks: isInlineContent(content)
          ? [{ kind: 'paragraph', children: richInline(content, options) }]
          : richBlockList(content, options),
      });
    } else if (items.length) {
      items[items.length - 1].blocks.push(...richBlock(child, options));
    } else {
      items.push({ task: false, blocks: richBlock(child, options) });
    }
  }
  return items.map((item) => ({ ...item, task: item.task ?? false }));
}

const richBlockList = (nodes: RichNode[], options: ProseOptions) =>
  nodes.flatMap((node) => richBlock(node, options));

function richBlock(node: RichNode, options: ProseOptions): ProseBlock[] {
  const attrs = node.attrs ?? {};
  const inline = () => richInline(kids(node), options);
  switch (node.type) {
    case 'paragraph':
      return [{ kind: 'paragraph', children: inline() }];
    case 'heading':
      return [
        {
          kind: 'heading',
          level: Number(attrs.level) || 1,
          children: inline(),
        },
      ];
    case 'codeBlock':
      return [
        {
          kind: 'code',
          language: str(attrs.language),
          text: textOf(kids(node)),
        },
      ];
    case 'blockquote':
    case 'panel':
      return [{ kind: 'quote', blocks: richBlockList(kids(node), options) }];
    case 'rule':
      return [{ kind: 'rule' }];
    case 'bulletList':
    case 'orderedList':
      return [
        {
          kind: 'list',
          ordered: node.type === 'orderedList',
          start:
            node.type === 'orderedList' ? Number(attrs.order) || 1 : undefined,
          items: kids(node).map((item) => ({
            blocks: richBlockList(kids(item), options),
          })),
        },
      ];
    case 'taskList':
      return [
        { kind: 'list', ordered: false, items: taskItems(node, options) },
      ];
    case 'decisionList':
      return [
        {
          kind: 'list',
          ordered: false,
          items: kids(node).map((item) => ({
            blocks: [
              { kind: 'paragraph', children: richInline(kids(item), options) },
            ],
          })),
        },
      ];
    case 'table': {
      const rows = kids(node)
        .filter((row) => row.type === 'tableRow')
        .map((row) =>
          kids(row).map((cell) => ({
            blocks: richBlockList(kids(cell), options),
          })),
        );
      const [header = [], ...rest] = rows;
      return [{ kind: 'table', header, rows: rest }];
    }
    case 'mediaSingle':
    case 'mediaGroup':
      // A group's files sit side by side, as Jira shows them.
      return [
        {
          kind: 'paragraph',
          children: kids(node)
            .filter((child) => child.type === 'media')
            .map((child) => fileRun(child, true)),
        },
      ];
    case 'media':
      return [{ kind: 'paragraph', children: [fileRun(node, true)] }];
    case 'expand':
    case 'nestedExpand': {
      const title = str(attrs.title);
      return [
        ...(title
          ? [
              {
                kind: 'paragraph' as const,
                children: [
                  {
                    kind: 'strong' as const,
                    children: [{ kind: 'plain' as const, text: title }],
                  },
                ],
              },
            ]
          : []),
        ...richBlockList(kids(node), options),
      ];
    }
    case 'blockCard':
    case 'embedCard': {
      const url = str(attrs.url);
      return url
        ? [
            {
              kind: 'paragraph',
              children: linkRuns(
                url,
                url,
                [{ kind: 'plain', text: url }],
                options,
              ),
            },
          ]
        : [];
    }
    default:
      // Layouts, bodied macros and whatever comes next: their content.
      if (node.content) return richBlockList(kids(node), options);
      return isInlineNode(node)
        ? [{ kind: 'paragraph', children: richInline([node], options) }]
        : [];
  }
}

/**
 * Jira rich text as blocks: from its ADF when it was stored with the text
 * (mentions as names, task boxes, panels as quotes, status lozenges and
 * dates as chips), else (rows stored before it was kept) the Markdown.
 */
export function richBlocks(
  adf: unknown,
  text: string,
  options: ProseOptions = {},
): ProseBlock[] {
  const doc = richDoc(adf);
  return doc
    ? richBlockList(kids(doc), options)
    : markdownBlocks(text, options);
}
