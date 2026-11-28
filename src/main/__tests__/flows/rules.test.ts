// @vitest-environment node
// A rule turned off: the dry run says what would leave Inbox and changes
// nothing; applied, it leaves. With no window: e2e/flows/rules.spec.ts keeps
// the Rules page and its question strip.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

const inInbox = async (app: TestApp) =>
  (await app.read('inbox', {})).items.flatMap((item) =>
    item.issue ? [item.issue.key] : [],
  );

describe('rules', { timeout: 20_000 }, () => {
  it('a rule turned off says what leaves Inbox first, and applied, it leaves', async () => {
    app = await createTestApp();
    expect(await inInbox(app)).toContain('NW-118');

    await app.mutate('ruleToggle', {
      ids: ['builtin-mention'],
      enabled: false,
    });
    const impact = await app.run('rules.saveImpact', {});
    expect(impact?.leavesKeys).toContain('NW-118');
    // Asked, not done: Inbox is as it was.
    expect(await inInbox(app)).toContain('NW-118');

    // Apply: what `rules.resort` writes from the window.
    await app.mutate('rulesResort', {});
    expect(await inInbox(app)).not.toContain('NW-118');
  });
});
