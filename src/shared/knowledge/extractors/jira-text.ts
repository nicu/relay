// Jira issues and comments as passages (plan §4.1): split along the ADF's
// own structure, one passage per paragraph, list item and table row, each
// under the headings above it and at a locator that names where it is:
// `description/3` (a paragraph), `description/5.2.1` (a nested list item),
// `description/7/row2` (a table row), `description/4/0` (a paragraph in a
// panel). Code blocks are skipped.

import { adfText } from '../../adf';
import type {
  ConceptCandidate,
  ItemExtractor,
  PassageDraft,
  PassageKind,
} from '../types';

interface AdfNode {
  type?: string;
  attrs?: { level?: number };
  content?: unknown[];
}

const node = (value: unknown): AdfNode =>
  value && typeof value === 'object' ? (value as AdfNode) : {};

/** Blocks that hold nothing to read. */
const SKIPPED = new Set([
  'codeBlock',
  'rule',
  'mediaSingle',
  'mediaGroup',
  'extension',
  'bodiedExtension',
]);
/** Lists whose items are passages, and the items. */
const LISTS = new Set([
  'bulletList',
  'orderedList',
  'taskList',
  'decisionList',
]);
const ITEMS = new Set(['listItem', 'taskItem', 'decisionItem']);
/** Inline nodes: a block holding these is read as one passage. */
const INLINE = new Set([
  'text',
  'mention',
  'hardBreak',
  'emoji',
  'inlineCard',
  'status',
  'date',
]);

const DECISION = ['Decision'];

type Base = Omit<PassageDraft, 'locator' | 'headingPath' | 'text'>;

/** One line: a cell's or an item's text without its line breaks. */
const oneLine = (value: unknown) => adfText(value).replace(/\s+/g, ' ').trim();

/** The passages of an ADF document, under `prefix`. */
export function adfPassages(
  value: unknown,
  base: Base,
  prefix: string,
): PassageDraft[] {
  const out: PassageDraft[] = [];
  const headings: { level: number; text: string }[] = [];
  const path = () => headings.map((one) => one.text);
  const add = (locator: string, text: string, headingPath = path()) => {
    if (text) out.push({ ...base, locator, headingPath, text });
  };

  const isInline = (block: AdfNode) =>
    (block.content ?? []).some((child) => INLINE.has(node(child).type ?? ''));

  /**
   * A list item: its own paragraphs as one passage, then its nested items
   * (`5.2` → `5.2.0`, `5.2.1`, numbered across its nested lists) and any
   * other block in it.
   */
  const item = (value: unknown, locator: string, decision: boolean) => {
    const one = node(value);
    const headingPath = decision ? DECISION : path();
    if (isInline(one)) return add(locator, adfText(one), headingPath);
    const blocks = one.content ?? [];
    const own = blocks
      .filter((child) => node(child).type === 'paragraph')
      .map(adfText)
      .filter(Boolean)
      .join('\n');
    add(locator, own, headingPath);
    let nested = 0;
    blocks.forEach((child, at) => {
      const type = node(child).type ?? '';
      if (type === 'paragraph' || SKIPPED.has(type)) return;
      if (LISTS.has(type)) {
        for (const inner of node(child).content ?? []) {
          item(inner, `${locator}.${nested++}`, type === 'decisionList');
        }
      } else if (ITEMS.has(type)) {
        item(child, `${locator}.${nested++}`, type === 'decisionItem');
      } else block(child, `${locator}/${at}`);
    });
  };

  const table = (value: unknown, locator: string) => {
    const rows = node(value).content ?? [];
    const cells = (row: unknown) => node(row).content ?? [];
    const first = rows[0];
    const header =
      first !== undefined &&
      cells(first).length > 0 &&
      cells(first).every((cell) => node(cell).type === 'tableHeader')
        ? cells(first).map(oneLine)
        : null;
    rows.forEach((row, index) => {
      if (header && index === 0) return;
      const values = cells(row).map(oneLine);
      const text = values
        .map((cell, at) =>
          header?.[at] && cell ? `${header[at]}: ${cell}` : cell,
        )
        .filter(Boolean)
        .join(' · ');
      add(`${locator}/row${index}`, text);
    });
  };

  const block = (value: unknown, locator: string) => {
    const one = node(value);
    const type = one.type ?? '';
    if (SKIPPED.has(type)) return;
    if (type === 'heading') {
      const level = one.attrs?.level ?? 1;
      while (headings.length && headings[headings.length - 1].level >= level) {
        headings.pop();
      }
      const text = oneLine(one);
      if (text) headings.push({ level, text });
      return;
    }
    if (type === 'paragraph') return add(locator, adfText(one));
    if (LISTS.has(type)) {
      (one.content ?? []).forEach((child, at) =>
        item(child, `${locator}.${at}`, type === 'decisionList'),
      );
      return;
    }
    if (ITEMS.has(type)) return item(one, locator, type === 'decisionItem');
    if (type === 'table') return table(one, locator);
    if (isInline(one)) return add(locator, adfText(one));
    // Panels, quotes, expands, layouts: their blocks, each its own passage.
    children(one.content ?? [], locator);
  };

  const children = (blocks: unknown[], locator: string) =>
    blocks.forEach((child, at) => block(child, `${locator}/${at}`));

  children(node(value).content ?? [], prefix);
  return out;
}

const issueType = (name: string) => name.trim().toLowerCase();

/**
 * An issue's summary and its description's passages, with its components,
 * labels and (for an epic) its name as concept candidates; a comment's
 * passages, with its author and time.
 */
export const jiraText: ItemExtractor = {
  id: 'knowledge.jira-text',
  version: 1,
  kinds: ['jira.issue', 'jira.comment'],
  extract(item) {
    if (item.kind === 'jira.comment') {
      return {
        passages: adfPassages(
          item.content.body,
          {
            kind: 'comment',
            author: item.author,
            writtenAt: item.occurredAt,
            issueKey: item.content.issueKey,
          },
          'body',
        ),
      };
    }
    if (item.kind !== 'jira.issue') return {};
    const { key, summary, description, components, labels } = item.content;
    const base = (kind: PassageKind): Base => ({
      kind,
      author: item.author,
      writtenAt: item.occurredAt,
      issueKey: key,
    });
    const passages: PassageDraft[] = [];
    if (summary.trim()) {
      passages.push({
        ...base('summary'),
        locator: 'summary',
        headingPath: [],
        text: summary.trim(),
      });
    }
    passages.push(...adfPassages(description, base('spec'), 'description'));
    const candidates: ConceptCandidate[] = [
      ...components.map((name) => ({ name, origin: 'component' as const })),
      ...labels.map((name) => ({ name, origin: 'label' as const })),
    ];
    if (issueType(item.content.issueType) === 'epic' && summary.trim()) {
      candidates.push({ name: summary.trim(), origin: 'epic' });
    }
    return { passages, candidates };
  },
};
