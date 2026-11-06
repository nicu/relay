import { describe, expect, it } from 'vitest';
import { DEFAULT_LINK_TYPES } from '../issue-relations';
import {
  defaultMentionLink,
  keyMentions,
  mentionExcerpt,
  unlinkedMentioners,
  type IssueMention,
} from '../mentions';

const TODO = { id: '1', name: 'To Do', category: 'new' as const };

const mention = (
  key: string,
  linked: boolean,
  source: IssueMention['source'] = 'description',
): IssueMention => ({
  key: 'NW-1',
  source,
  sourceId: '',
  issue: { key, summary: `${key} summary`, status: TODO, type: 'Task' },
  label: 'Description',
  excerpt: [],
  linked,
});

describe('keyMentions', () => {
  it('finds each key once, where it first is, never the issue itself', () => {
    expect(
      keyMentions('See NW-1 and PAY-12; NW-1 again, NW-2 is me.', 'NW-2'),
    ).toEqual([
      { key: 'NW-1', offset: 4 },
      { key: 'PAY-12', offset: 13 },
    ]);
  });

  it('reads keys as Jira writes them, not inside longer ids', () => {
    expect(
      keyMentions('TNL-RCIP-0072723, nw-1, NW-01, UTF-8 and feature/NW-9-x'),
    ).toEqual([
      { key: 'UTF-8', offset: 31 },
      { key: 'NW-9', offset: 49 },
    ]);
  });
});

describe('mentionExcerpt', () => {
  it('marks the key in the words around it', () => {
    expect(mentionExcerpt('Prices come from the NW-1 import.', 'NW-1')).toEqual(
      [
        { text: 'Prices come from the ' },
        { text: 'NW-1', hit: true },
        { text: ' import.' },
      ],
    );
  });
});

describe('defaultMentionLink', () => {
  it('is Relates to, whatever order the site lists its types in', () => {
    expect(defaultMentionLink(DEFAULT_LINK_TYPES)).toMatchObject({
      type: { name: 'Relates' },
      side: 'outward',
    });
    expect(defaultMentionLink([])).toMatchObject({ type: { name: 'Relates' } });
  });

  it('falls back to the first type that isn’t Blocks', () => {
    expect(
      defaultMentionLink([
        { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        { name: 'Cloners', inward: 'is cloned by', outward: 'clones' },
      ]).type.name,
    ).toBe('Cloners');
  });
});

describe('unlinkedMentioners', () => {
  it('lists each issue not linked yet once, in order, and no commit', () => {
    expect(
      unlinkedMentioners([
        mention('NW-3', false),
        mention('NW-4', true),
        mention('NW-3', false, 'comment'),
        { ...mention('NW-5', true, 'commit'), issue: undefined },
        mention('NW-6', false),
      ]).map((issue) => issue.key),
    ).toEqual(['NW-3', 'NW-6']);
  });
});
