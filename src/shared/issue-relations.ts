// Issue links between two issues (Blocks, Relates, Duplicate…), as the app
// words and offers them (docs/data-layer.md › Issue links).

import type { IssueLinkType, LinkSide } from './data/models';

/**
 * Jira Cloud's link types, offered until the site's own are read (and the
 * words a link is shown with when its type isn't known).
 */
export const DEFAULT_LINK_TYPES: readonly IssueLinkType[] = [
  { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
  { name: 'Relates', inward: 'relates to', outward: 'relates to' },
  { name: 'Duplicate', inward: 'is duplicated by', outward: 'duplicates' },
  { name: 'Cloners', inward: 'is cloned by', outward: 'clones' },
];

/** "is blocked by" → "Blocked by", "relates to" → "Relates to". */
export function relationWords(text: unknown, fallback: string) {
  const words =
    typeof text === 'string' ? text.trim().replace(/^is\s+/i, '') : '';
  return words ? words[0].toUpperCase() + words.slice(1) : fallback;
}

/** How an issue on `side` of a link of `type` reads it ("Blocked by"). */
export const relationOf = (type: IssueLinkType, side: LinkSide) =>
  relationWords(side === 'inward' ? type.inward : type.outward, type.name);

/** The other issue's side of the same link. */
export const otherSide = (side: LinkSide): LinkSide =>
  side === 'inward' ? 'outward' : 'inward';

/** Jira's Blocks type (by name, else by its words). */
export const isBlocksType = (type: Partial<IssueLinkType>) =>
  type.name === 'Blocks' ||
  (/\bblocked by\b/i.test(type.inward ?? '') &&
    /\bblocks\b/i.test(type.outward ?? ''));

/** Both sides read the same ("relates to"): which is which doesn't matter. */
export const isSymmetric = (type: IssueLinkType) =>
  type.inward.trim().toLowerCase() === type.outward.trim().toLowerCase();

/**
 * The relations an issue can be given, one per side (one for a type both
 * sides read the same), Blocked by and Blocks first.
 */
export function relationChoices(types: readonly IssueLinkType[]) {
  const known = types.length > 0 ? types : DEFAULT_LINK_TYPES;
  const ordered = [
    ...known.filter((type) => isBlocksType(type)),
    ...known.filter((type) => !isBlocksType(type)),
  ];
  return ordered.flatMap((type) =>
    (isSymmetric(type)
      ? (['outward'] as const)
      : (['inward', 'outward'] as const)
    ).map((side) => ({ type, side, label: relationOf(type, side) })),
  );
}

/** What blocks an issue and isn't done yet, from its Related. */
export const openBlockers = <
  T extends { blocking?: 'by' | 'blocks'; status: { category: string } },
>(
  related: readonly T[],
) =>
  related.filter(
    (item) => item.blocking === 'by' && item.status.category !== 'done',
  );

/** Related's groups in order: the parent, subtasks, Blocked by, Blocks, then the rest as listed. */
export function relatedGroups<
  T extends {
    relation: string;
    blocking?: 'by' | 'blocks';
    status: { category: string };
  },
>(related: readonly T[]): { title: string; items: T[] }[] {
  const rank = (item: T) =>
    item.relation === 'Parent'
      ? 0
      : item.relation === 'Subtask'
        ? 1
        : item.blocking === 'by'
          ? 2
          : item.blocking === 'blocks'
            ? 3
            : 4;
  const groups = new Map<string, { rank: number; items: T[] }>();
  for (const item of related) {
    const title = item.relation === 'Subtask' ? 'Subtasks' : item.relation;
    const group = groups.get(title) ?? { rank: rank(item), items: [] };
    group.items.push(item);
    groups.set(title, group);
  }
  // Within a group, what's still open first.
  const open = (item: T) => (item.status.category === 'done' ? 1 : 0);
  return [...groups]
    .sort(([, a], [, b]) => a.rank - b.rank)
    .map(([title, group]) => ({
      title,
      items: [...group.items].sort((a, b) => open(a) - open(b)),
    }));
}
