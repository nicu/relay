// @vitest-environment node
// Changes proposed from elsewhere wait in the review, never in Inbox;
// applied, they're written; undone, their review is back. With no window:
// e2e/flows/change-sets.spec.ts keeps the dialog and its keys.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

const propose = (app: TestApp) =>
  app.run('changes.propose', {
    source: { kind: 'mcp', label: 'Claude Code' },
    ops: [
      {
        kind: 'comment',
        issueKey: 'NW-118',
        body: 'Unknown codes show the row in red.',
        quote: 'unknown codes show in red',
      },
    ],
    sourceText: 'Standup: on NW-118 unknown codes show in red now.',
    scope: 'known',
  });

const comments = async (app: TestApp) =>
  (await app.read('issueDetails', { key: 'NW-118' }))?.comments.map(
    (comment) => comment.body,
  ) ?? [];

describe('a change set', { timeout: 20_000 }, () => {
  it('waits for review out of Inbox; applied, it writes; undone, it waits again', async () => {
    app = await createTestApp();
    const inboxBefore = await app.read('inbox', {} as never);
    const before = await comments(app);

    await propose(app);
    const [set] = await app.read('changeSets', {});
    expect(set).toMatchObject({ source: { label: 'Claude Code' } });
    expect(await app.read('inbox', {} as never)).toEqual(inboxBefore);
    expect(await comments(app)).toEqual(before);

    await app.run('changes.apply', { id: set.id });
    expect(await app.read('changeSets', {})).toEqual([]);
    expect(await comments(app)).toHaveLength(before.length + 1);
    expect(app.store('outbox').entries.map((entry) => entry.kind)).toEqual([
      'comment.add',
    ]);

    await app.run('app.undo');
    expect((await app.read('changeSets', {})).map((one) => one.id)).toEqual([
      set.id,
    ]);
    expect(await comments(app)).toEqual(before);
    expect(app.store('outbox').entries).toEqual([]);
  });
});
