// @vitest-environment node
// What asks for review shows the moment it arrives (docs/plans/notifications.md
// › Asks): with Relay not in front, a notification names it and the dock
// bounces until Relay is; what waited before isn't told again. With no
// window in front: e2e keeps the dialog opening in the focused window.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

const told = (app: TestApp) =>
  app
    .outbound()
    .filter((one) => ['notification', 'attention'].includes(one.kind))
    .map((one) => [one.kind, one.target]);

describe('an ask for review', { timeout: 20_000 }, () => {
  it('is told at once while Relay is away, the dock bouncing until it’s back', async () => {
    app = await createTestApp();
    await app.settle();
    await app.run('demo.seed', {
      ruleAsks: [
        {
          id: 'ask:1',
          ruleId: 'missing',
          issueKey: 'NW-121',
          action: { do: 'comment', text: 'Passed dev testing' },
        },
      ],
    });
    await app.settle();
    // Both, in whichever order the system is handed them.
    expect(told(app)).toHaveLength(2);
    expect(told(app)).toEqual(
      expect.arrayContaining([
        ['notification', 'A rule asks to comment “Passed dev testing”'],
        ['attention', 'until-focused'],
      ]),
    );

    // Nothing new: nothing told again.
    await app.run('demo.seed', { ruleAsks: [] });
    await app.settle();
    expect(told(app)).toHaveLength(2);
  });
});
