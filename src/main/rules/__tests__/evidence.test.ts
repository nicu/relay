// @vitest-environment node
// Rules that hold on evidence (board 4): Bounce-back, Blocker done and
// Waiting on another team, as the built-ins ship them, through the service
// on a real schema, with the line each Inbox item reads.
import { describe, expect, it } from 'vitest';
import { builtInRule } from '../../../shared/rules/builtins';
import { buildInbox } from '../../data/inbox';
import {
  createWorld,
  DAY,
  DONE,
  HOUR,
  IN_PROGRESS,
  IN_REVIEW,
  issueRow,
  NOW,
  OTHER,
} from './world';

const TODO = { id: '1', name: 'To Do', category: 'new' } as const;

const sync = (world: ReturnType<typeof createWorld>) =>
  world.service.run({ trigger: 'sync', source: 'sync', dryRun: false });

/** A link from `blocker` blocking the issue, as Jira's payload lists it. */
const blockedBy = (blocker: string, category: string) => ({
  type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
  inwardIssue: {
    key: blocker,
    fields: { status: { statusCategory: { key: category } } },
  },
});

function world(builtIn: string) {
  const w = createWorld();
  w.rules.replaceAll([builtInRule(builtIn)!]);
  const involve = (
    key: string,
    fields: Parameters<typeof issueRow>[1] & { links?: unknown[] } = {},
  ) =>
    w.issues.addToList('involved', [
      {
        ...issueRow(key, fields),
        raw: JSON.stringify({ fields: { issuelinks: fields.links ?? [] } }),
      },
    ]);
  const lines = () =>
    buildInbox(w.service.inboxInputs()).items.map((item) => [
      item.issue?.key,
      item.check?.text,
      item.rule?.name,
    ]);
  return { ...w, involve, lines };
}

describe('Bounce-back', () => {
  it('holds for an open issue of mine reopened, and says how often', () => {
    const w = world('bounceBack');
    w.involve('PAY-1');
    w.event('PAY-1', {
      type: 'status',
      from: 'In Progress',
      to: 'Done',
      at: NOW - 3 * DAY,
    });
    w.event('PAY-1', {
      type: 'status',
      from: 'Done',
      to: 'In Progress',
      at: NOW - 2 * DAY,
    });
    w.involve('PAY-2');
    w.event('PAY-2', { type: 'status', from: 'To Do', to: 'In Progress' });
    // Done, and statuses not seen on any issue are read by their words.
    w.involve('PAY-3', { status: DONE });
    w.event('PAY-3', { type: 'status', from: 'Closed', to: 'Reopened' });
    sync(w);
    expect(w.holding('builtin-bounce-back')).toEqual(['PAY-1']);
    expect(w.lines()).toEqual([['PAY-1', 'Reopened 1×', 'Bounce-back']]);
  });

  it('holds for moves between the same two statuses 3 times', () => {
    const w = world('bounceBack');
    w.involve('PAY-1', { status: IN_REVIEW });
    for (const [from, to] of [
      ['In Review', 'In Progress'],
      ['In Progress', 'In Review'],
      ['In Review', 'In Progress'],
      ['In Progress', 'In Review'],
    ])
      w.event('PAY-1', { type: 'status', from, to });
    sync(w);
    expect(w.lines()).toEqual([
      ['PAY-1', 'In Review ↔ In Progress 4×', 'Bounce-back'],
    ]);
  });
});

describe('Blocker done', () => {
  it('holds once its last blocker moved to Done, and nothing else blocks it', () => {
    const w = world('blockerDone');
    w.involve('PAY-1', {
      status: TODO,
      links: [blockedBy('PAY-9', 'done')],
    });
    w.event('PAY-1', {
      type: 'link',
      linkedKey: 'PAY-9',
      linkRelation: 'is blocked by',
      from: 'In Progress',
      to: 'Done',
      at: NOW - 2 * HOUR,
    });
    // Still blocked by PAY-8: not yet.
    w.involve('PAY-2', {
      status: TODO,
      links: [blockedBy('PAY-9', 'done'), blockedBy('PAY-8', 'indeterminate')],
    });
    w.event('PAY-2', {
      type: 'link',
      linkedKey: 'PAY-9',
      from: 'In Progress',
      to: 'Done',
      at: NOW - 2 * HOUR,
    });
    sync(w);
    expect(w.holding('builtin-blocker-done')).toEqual(['PAY-1']);
    expect(w.lines()).toEqual([
      ['PAY-1', 'Its blocker PAY-9 moved to Done today', 'Blocker done'],
    ]);
  });

  it('reads a blocker’s stored row over the link’s last read', () => {
    const w = world('blockerDone');
    w.involve('PAY-1', {
      status: TODO,
      links: [blockedBy('PAY-9', 'indeterminate')],
    });
    w.issues.addToList('tabs', [issueRow('PAY-9', { status: DONE })]);
    w.event('PAY-1', {
      type: 'link',
      linkedKey: 'PAY-9',
      to: 'Done',
      at: NOW - 2 * HOUR,
    });
    sync(w);
    expect(w.holding('builtin-blocker-done')).toEqual(['PAY-1']);
  });

  it('lets go a few working days later', () => {
    const w = world('blockerDone');
    w.involve('PAY-1', {
      status: TODO,
      links: [blockedBy('PAY-9', 'done')],
    });
    w.event('PAY-1', {
      type: 'link',
      linkedKey: 'PAY-9',
      to: 'Done',
      at: NOW - 7 * DAY,
    });
    sync(w);
    expect(w.holding('builtin-blocker-done')).toEqual([]);
  });
});

describe('Waiting on another team', () => {
  it('holds while another project’s blocker hasn’t moved for 5 working days', () => {
    const w = world('otherTeam');
    w.involve('PAY-1', {
      status: IN_PROGRESS,
      links: [blockedBy('PLAT-88', 'indeterminate')],
    });
    w.event('PAY-1', {
      type: 'link',
      linkedKey: 'PLAT-88',
      actor: OTHER,
      from: 'To Do',
      to: 'In Progress',
      at: NOW - 14 * DAY,
    });
    // Its own project's blocker, unchanged as long: not another team.
    w.involve('PAY-2', {
      links: [blockedBy('PAY-7', 'indeterminate')],
    });
    sync(w);
    expect(w.holding('builtin-other-team')).toEqual(['PAY-1']);
    expect(w.lines()).toEqual([
      [
        'PAY-1',
        'Blocked by PLAT-88 (PLAT), unchanged 10 working days',
        'Waiting on another team',
      ],
    ]);
  });

  it('waits while that blocker moved this week', () => {
    const w = world('otherTeam');
    w.involve('PAY-1', {
      links: [blockedBy('PLAT-88', 'indeterminate')],
    });
    w.event('PAY-1', {
      type: 'link',
      linkedKey: 'PLAT-88',
      to: 'In Progress',
      at: NOW - DAY,
    });
    sync(w);
    expect(w.holding('builtin-other-team')).toEqual([]);
  });
});
