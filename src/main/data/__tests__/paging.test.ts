// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { clampLimit, pageOf } from '../../../shared/data/params';
import { toolHarness } from '../../mcp/__tests__/harness';
import { createNotificationRepository } from '../../db/notifications';
import { runQuery } from '../queries';

// One shape for list reads (docs/data-layer.md › Paging): `{ limit?,
// before? }` in, `{ items, more }` out.
describe('paging list reads', () => {
  it('keeps a limit in range and says when more follow', () => {
    expect(clampLimit(undefined, 8, 50)).toBe(8);
    expect(clampLimit(-3, 8, 50)).toBe(1);
    expect(clampLimit(500, 8, 50)).toBe(50);
    expect(pageOf([1, 2, 3], 2)).toEqual({ items: [1, 2], more: true });
    expect(pageOf([1, 2], 2)).toEqual({ items: [1, 2], more: false });
  });

  it('pages notifications newest first, after the one `before` names', async () => {
    const { queries, db } = toolHarness();
    createNotificationRepository(db).add(
      [1, 2, 3, 4, 5].map((n) => ({ at: n * 1000, batch: n, title: `n${n}` })),
    );
    const first = await runQuery(queries, 'notifications', { limit: 2 });
    expect(first.data.items.map((n) => n.title)).toEqual(['n5', 'n4']);
    expect(first.data.more).toBe(true);
    const next = await runQuery(queries, 'notifications', {
      limit: 2,
      before: first.data.items[1].id,
    });
    expect(next.data.items.map((n) => n.title)).toEqual(['n3', 'n2']);
    const last = await runQuery(queries, 'notifications', {
      limit: 2,
      before: next.data.items[1].id,
    });
    expect(last.data).toMatchObject({ more: false });
    expect(last.data.items.map((n) => n.title)).toEqual(['n1']);
  });

  it('says when a search has more than it shows', async () => {
    const { queries, addIssue, catchUpSearch } = toolHarness();
    for (const n of [1, 2, 3]) addIssue(`NW-${n}`, { summary: 'Refund' });
    catchUpSearch();
    const page = await runQuery(queries, 'findIssues', {
      text: 'refund',
      limit: 2,
    });
    expect(page.data.items).toHaveLength(2);
    expect(page.data.more).toBe(true);
  });
});
