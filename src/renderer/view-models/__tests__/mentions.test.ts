import { describe, expect, it, vi } from 'vitest';
import type { IssueMention } from '../../../shared/mentions';
import { mentionCounts, mentionRows } from '../mentions';

const TODO = { id: '1', name: 'To Do', category: 'new' as const };

const place = (
  key: string,
  linked: boolean,
  source: IssueMention['source'],
  sourceId = '',
): IssueMention => ({
  key: 'NW-1',
  source,
  sourceId,
  issue: { key, summary: `${key} summary`, status: TODO, type: 'Bug' },
  label: source === 'comment' ? 'Comment by Ana Pop' : 'Description',
  excerpt: [{ text: 'See ' }, { text: 'NW-1', hit: true }],
  linked,
});

describe('Mentioned in', () => {
  const link = vi.fn();
  const linkAs = vi.fn();
  const rows = mentionRows(
    [
      place('NW-3', false, 'description'),
      place('NW-3', false, 'comment', '100'),
      place('NW-4', true, 'description'),
      {
        ...place('NW-9', true, 'commit', 'repo@abc'),
        issue: undefined,
        label: 'NW-1 Parse columns',
      },
    ],
    { link, linkAs },
  );

  it('lists each issue, then its places; commits are the Code section’s', () => {
    expect(rows.map((row) => row.key)).toEqual([
      'issue:NW-3',
      'NW-3:description:',
      'NW-3:comment:100',
      'issue:NW-4',
      'NW-4:description:',
    ]);
    expect(mentionCounts(rows)).toEqual({ issues: 2, unlinked: 1 });
  });

  it('says Not linked and offers Link while an issue has no link to it', () => {
    const [unlinked, , , linked] = rows;
    expect(unlinked.kind === 'issue' && unlinked.view).toMatchObject({
      key: 'NW-3',
      relation: 'Not linked',
      action: { label: 'Link', menuLabel: 'Link as' },
    });
    expect(linked.kind === 'issue' && linked.view).toMatchObject({
      relation: 'Linked',
      action: undefined,
    });
    if (unlinked.kind !== 'issue') throw new Error('An issue row first');
    unlinked.view.action?.onClick();
    unlinked.view.action?.onMenu?.();
    expect(link).toHaveBeenCalledWith(unlinked.issue);
    expect(linkAs).toHaveBeenCalledWith(unlinked.issue);
  });

  it('draws a place as its glyph, its words with the key marked, and where', () => {
    const comment = rows[2];
    expect(comment.kind === 'place' && comment.view).toEqual({
      id: 'NW-3:comment:100',
      icon: 'comment',
      text: 'See NW-1',
      runs: [{ text: 'See ' }, { text: 'NW-1', hit: true }],
      where: 'Comment by Ana Pop',
    });
  });
});
