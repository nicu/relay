// @vitest-environment node
import type { Standup } from '../../../shared/standup';
import { emptyState } from '../../db/inbox';
import { buildInbox } from '../../data/inbox';
import { describe, expect, it } from 'vitest';
import { standingReleases } from '../../../shared/release-lanes';
import { CLEANUP_AFTER } from '../../../shared/settings';
import { BUILT_IN_RULES } from '../../../shared/rules/builtins';
import type { AssistantTurn } from '../../../shared/assistant';
import type { RunResult } from '../../../shared/rules/run';
import {
  ANY_CHANGE,
  changeRule,
  COMMENT,
  createWorld,
  dayRule,
  DAY,
  DONE,
  HOUR,
  INBOX,
  IN_REVIEW,
  issueRow,
  IN_REVIEW_NOW,
  ME,
  NOW,
  OTHER,
  STATUS_CHANGE,
  stateRule,
  summaryRule,
  yesterday,
} from './world';

const applied = (
  world: ReturnType<typeof createWorld>,
  events = world.inbox.events(),
) =>
  world.service.run({
    trigger: 'change',
    source: 'change',
    dryRun: false,
    events,
  });

const sync = (world: ReturnType<typeof createWorld>) =>
  world.service.run({ trigger: 'sync', source: 'sync', dryRun: false });

const slot = (world: ReturnType<typeof createWorld>, ...only: string[]) =>
  world.service.run({
    trigger: 'schedule',
    source: 'schedule',
    dryRun: false,
    only,
  });

/** A run's decisions, with what only tells dry from applied taken out. */
const decisions = (result: RunResult | null) =>
  result?.subjects.map((subject) => ({
    ...subject,
    rules: subject.rules.map((rule) => ({
      ...rule,
      actions: rule.actions.map(({ do: kind, status }) => ({
        do: kind,
        status: status === 'would_run' ? 'done' : status,
      })),
    })),
  }));

const reasons = (result: RunResult | null) =>
  result?.subjects.flatMap((s) =>
    s.rules.flatMap((r) => r.actions.map((a) => a.reason)),
  );

describe('a dry run and an applied run', () => {
  const built = () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.issue('PAY-2', { status: IN_REVIEW });
    world.rules.replaceAll([
      changeRule({
        id: 'comments',
        event: [COMMENT],
        then: [
          INBOX,
          { do: 'notify', title: '{key} {title}' },
          { do: 'comment', text: 'Thanks' },
        ],
      }),
      stateRule({
        id: 'review',
        when: [IN_REVIEW_NOW],
        then: [INBOX, { do: 'notify', title: '{key}' }],
      }),
    ]);
    world.event('PAY-1');
    world.event('PAY-2', { type: 'status', from: 'A', to: 'B' });
    return world;
  };

  it('decide the same for change rules', () => {
    const world = built();
    const dry = world.service.run({
      trigger: 'change',
      source: 'change',
      dryRun: true,
      events: world.inbox.events(),
    });
    const real = applied(world);
    expect(dry?.dryRun).toBe(true);
    expect(real?.dryRun).toBe(false);
    expect(dry?.subjects.length).toBe(2);
    expect(decisions(dry)).toEqual(decisions(real));
    expect(dry?.summary).toEqual(real?.summary);
  });

  it('decide the same for state rules', () => {
    const world = built();
    const dry = world.service.run({
      trigger: 'sync',
      source: 'sync',
      dryRun: true,
    });
    expect(decisions(dry)).toEqual(decisions(sync(world)));
    expect(dry?.subjects.map((s) => s.subject)).toEqual(['PAY-2']);
  });

  it('only the applied one stores or notifies', () => {
    const world = built();
    world.service.run({
      trigger: 'check',
      source: 'manual',
      dryRun: true,
      events: world.inbox.events(),
    });
    expect(world.rules.levels().size).toBe(0);
    expect(world.rules.matches()).toEqual([]);
    expect(world.rules.asks()).toEqual([]);
    expect(world.runLog()).toEqual([]);
    expect(world.shown).toEqual([]);

    applied(world);
    expect(world.rules.levels().size).toBe(2);
    expect(world.rules.asks()).toHaveLength(1);
    expect(world.runLog()).toEqual([
      { trigger: 'change', source: 'change', dry_run: 0 },
    ]);
    expect(world.shown).toHaveLength(1);
  });

  it('a check looks at every kind', () => {
    const world = built();
    world.rules.replaceAll([
      ...world.rules.list(),
      summaryRule({ id: 'digest', when: [IN_REVIEW_NOW], then: [INBOX] }),
    ]);
    const result = world.service.run({
      trigger: 'check',
      source: 'manual',
      dryRun: true,
      events: world.inbox.events(),
    });
    expect(
      result?.subjects.flatMap((s) => s.rules.map((r) => r.ruleId)),
    ).toEqual(['comments', 'review', 'digest']);
  });

  it('runs nothing without an account', () => {
    const world = built();
    world.signOut();
    expect(applied(world)).toBeNull();
    expect(world.rules.levels().size).toBe(0);
  });
});

describe('a change rule on an event', () => {
  it('sets the level, says why, notifies and logs its hit', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'status',
        event: [STATUS_CHANGE],
        then: [
          { do: 'needs_me', reason: 'Moved' },
          {
            do: 'notify',
            title: '{key} went to {status.to}',
            body: '{actor} moved {title}',
          },
        ],
      }),
    ]);
    const moved = world.event('PAY-1', {
      type: 'status',
      from: 'To Do',
      to: 'In Review',
    });
    const comment = world.event('PAY-1');
    applied(world);

    expect(world.rules.levels().get(moved.id)).toEqual({
      eventId: moved.id,
      level: 'needs_me',
      ruleIds: ['status'],
    });
    expect(world.level(comment.id)).toBe('hidden');
    expect(world.shown).toEqual([
      [
        {
          title: 'PAY-1 went to In Review',
          body: 'Ana moved PAY-1 summary',
          issueKey: 'PAY-1',
          eventId: moved.id,
          ruleId: 'status',
        },
      ],
    ]);
  });

  it('Inbox wins over clearing, clearing over hiding', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({ id: 'hide', event: [ANY_CHANGE], then: [{ do: 'hide' }] }),
      changeRule({ id: 'clear', event: [COMMENT], then: [{ do: 'clear' }] }),
      changeRule({
        id: 'inbox',
        event: [COMMENT],
        on: [IN_REVIEW_NOW],
        then: [INBOX],
      }),
    ]);
    const hidden = world.event('PAY-1', { type: 'status' });
    const cleared = world.event('PAY-1');
    applied(world, [hidden, cleared]);
    expect(world.rules.levels().get(hidden.id)).toMatchObject({
      level: 'hidden',
      ruleIds: ['hide'],
    });
    expect(world.rules.levels().get(cleared.id)).toMatchObject({
      level: 'clears',
      ruleIds: ['clear'],
    });

    world.issue('PAY-1', { status: IN_REVIEW });
    const sent = world.event('PAY-1');
    applied(world, [sent]);
    expect(world.rules.levels().get(sent.id)).toMatchObject({
      level: 'needs_me',
      ruleIds: ['inbox'],
    });
  });

  it('an unstored issue decides nothing', () => {
    const world = createWorld();
    world.rules.replaceAll([changeRule({ id: 'all', then: [INBOX] })]);
    const lost = world.event('GONE-1');
    expect(applied(world)?.subjects).toEqual([]);
    expect(world.level(lost.id)).toBeUndefined();
  });

  it('a Notify already said is not said again by Notify for Inbox items', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'loud',
        event: [COMMENT],
        then: [INBOX, { do: 'notify', title: 'Rule says' }],
      }),
      changeRule({
        id: 'plain',
        event: [STATUS_CHANGE],
        then: [INBOX],
      }),
    ]);
    const comment = world.event('PAY-1');
    const moved = world.event('PAY-1', {
      type: 'status',
      from: 'A',
      to: 'B',
    });
    world.service.afterSync([comment, moved]);
    expect(world.shown).toHaveLength(1);
    expect(world.shown[0].map((n) => [n.title, n.body, n.ruleId])).toEqual([
      ['Rule says', undefined, 'loud'],
      ['PAY-1 PAY-1 summary', 'Ana changed status: A → B', 'plain'],
    ]);
  });
});

describe('Stop other rules on match', () => {
  const stopped = () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'stop',
        event: [STATUS_CHANGE],
        then: [{ do: 'hide' }],
        stop: true,
      }),
      changeRule({
        id: 'below',
        then: [INBOX, { do: 'notify', title: 'Below' }],
      }),
    ]);
    return world;
  };

  it('keeps the rules below from seeing that event', () => {
    const world = stopped();
    const moved = world.event('PAY-1', { type: 'status' });
    const result = applied(world);
    expect(result?.subjects[0].rules.map((r) => r.ruleId)).toEqual(['stop']);
    expect(world.rules.levels().get(moved.id)).toMatchObject({
      level: 'hidden',
      ruleIds: ['stop'],
    });
    expect(world.shown).toEqual([]);
  });

  it('leaves other events on the same issue alone', () => {
    const world = stopped();
    world.event('PAY-1', { type: 'status' });
    const comment = world.event('PAY-1');
    applied(world);
    expect(world.level(comment.id)).toBe('needs_me');
    expect(world.shown).toHaveLength(1);
  });
});

describe('a state rule', () => {
  const reviewed = () => {
    const world = createWorld();
    world.issue('PAY-1', { status: IN_REVIEW });
    world.rules.replaceAll([
      stateRule({
        id: 'review',
        when: [IN_REVIEW_NOW],
        then: [
          { do: 'needs_me', reason: 'Waits on {status}' },
          { do: 'notify', title: '{key} in {status}' },
        ],
      }),
    ]);
    return world;
  };

  it('fires its side effects when it starts to hold', () => {
    const world = reviewed();
    sync(world);
    expect(world.holding('review')).toEqual(['PAY-1']);
    expect(world.shown.flat().map((n) => n.title)).toEqual([
      'PAY-1 in In Review',
    ]);
  });

  it('stays quiet while it keeps holding', () => {
    const world = reviewed();
    sync(world);
    world.clock.now += HOUR;
    const again = sync(world);
    expect(world.shown).toHaveLength(1);
    expect(again?.subjects[0].rules[0].actions[1]).toMatchObject({
      do: 'notify',
      status: 'skipped',
      reason: 'Already held before this run',
    });
    expect(world.rules.matches()[0].since).toBe(NOW);
  });

  it('stops holding, and fires again when it holds again', () => {
    const world = reviewed();
    sync(world);
    world.issue('PAY-1', { status: DONE });
    world.clock.now += HOUR;
    sync(world);
    expect(world.holding('review')).toEqual([]);

    world.issue('PAY-1', { status: IN_REVIEW });
    world.clock.now += HOUR;
    sync(world);
    expect(world.holding('review')).toEqual(['PAY-1']);
    expect(world.shown).toHaveLength(2);
  });

  it('a run over some issues leaves what else holds alone', () => {
    const world = reviewed();
    world.issue('PAY-2', { status: IN_REVIEW });
    sync(world);
    world.issue('PAY-2', { status: DONE });
    world.service.run({
      trigger: 'sync',
      source: 'manual',
      dryRun: false,
      issueKeys: ['PAY-2'],
    });
    expect(world.holding('review').sort()).toEqual(['PAY-1', 'PAY-2']);
  });

  it('an edit re-checks silently: what holds counts as already holding', () => {
    const world = reviewed();
    world.service.recheckState();
    expect(world.holding('review')).toEqual(['PAY-1']);
    expect(world.shown).toEqual([]);
    expect(world.runLog()).toEqual([]);
    sync(world);
    expect(world.shown).toEqual([]);
  });

  it('a rule turned off holds for nothing after a re-check', () => {
    const world = reviewed();
    sync(world);
    const [rule] = world.rules.list();
    world.rules.replaceAll([{ ...rule, enabled: false }]);
    world.service.recheckState();
    expect(world.holding('review')).toEqual([]);
  });

  it('a re-check leaves a summary rule’s item until its next slot', () => {
    const world = createWorld();
    world.issue('PAY-1', { status: IN_REVIEW });
    world.rules.replaceAll([
      summaryRule({ id: 'digest', when: [IN_REVIEW_NOW], then: [INBOX] }),
    ]);
    slot(world, 'digest');
    world.service.recheckState();
    expect(world.holding('digest')).toEqual([String(NOW)]);
  });
});

describe('a day rule', () => {
  const under = () => {
    const world = createWorld();
    world.syncWeeks();
    world.rules.replaceAll([
      dayRule({
        id: 'under',
        when: [
          { field: 'workingDay', op: 'is', value: true },
          { field: 'workingDaysAgo', op: 'lessThan', value: 2 },
          { field: 'loggedTime', op: 'lessThan', value: 'workday' },
        ],
        then: [
          { do: 'needs_me', reason: 'Under {hours}' },
          { do: 'notify', title: '{logged} on {day}' },
        ],
      }),
    ]);
    return world;
  };

  it('holds for a workday under its hours, and notifies once', () => {
    const world = under();
    world.logTime(yesterday(), 2 * 3600);
    sync(world);
    sync(world);
    expect(world.holding('under')).toEqual([yesterday()]);
    expect(world.shown.flat().map((n) => n.title)).toHaveLength(1);
    expect(world.shown[0][0].title).toContain('2h');
    expect(world.shown[0][0].issueKey).toBeUndefined();
  });

  it('leaves when the time is logged, silently', () => {
    const world = under();
    world.logTime(yesterday(), 3600);
    sync(world);
    world.logTime(yesterday(), 8 * 3600);
    world.service.recheckState();
    expect(world.holding('under')).toEqual([]);
    expect(world.shown).toHaveLength(1);
  });

  it('skips a week that never synced', () => {
    const world = createWorld();
    world.rules.replaceAll([
      dayRule({
        id: 'under',
        when: [{ field: 'loggedTime', op: 'lessThan', value: 8 }],
        then: [INBOX],
      }),
    ]);
    sync(world);
    expect(world.holding('under')).toEqual([]);
  });

  it('a run over some issues looks at no days', () => {
    const world = under();
    world.logTime(yesterday(), 3600);
    const result = world.service.run({
      trigger: 'sync',
      source: 'manual',
      dryRun: true,
      issueKeys: ['PAY-1'],
    });
    expect(result?.subjects).toEqual([]);
  });
});

describe('a summary slot', () => {
  const digest = () => {
    const world = createWorld();
    world.issue('PAY-1', { status: IN_REVIEW });
    world.issue('PAY-2', { status: IN_REVIEW });
    world.rules.replaceAll([
      summaryRule({
        id: 'digest',
        name: 'Review digest',
        when: [IN_REVIEW_NOW],
        then: [INBOX, { do: 'notify', title: '{count} waiting: {keys}' }],
      }),
    ]);
    return world;
  };

  it('holds one item listing what matched', () => {
    const world = digest();
    const result = slot(world, 'digest');
    const [match] = world.rules.matches();
    expect(match.subject).toBe(String(NOW));
    expect([...(match.keys ?? [])].sort()).toEqual(['PAY-1', 'PAY-2']);
    expect(world.shown.flat().map((n) => n.ruleId)).toEqual(['digest']);
    expect(world.shown[0][0].title).toMatch(/^2 waiting: PAY-/);
    expect(world.shown[0][0].body).toMatch(/^PAY-\d, PAY-\d$/);
    expect(result?.subjects[0]).toMatchObject({
      title: 'Review digest · 2 issues',
    });
  });

  it('replaces the previous slot’s item', () => {
    const world = digest();
    slot(world, 'digest');
    world.issue('PAY-2', { status: DONE });
    world.clock.now += DAY;
    slot(world, 'digest');
    expect(world.holding('digest')).toEqual([String(NOW + DAY)]);
    expect(world.rules.matches().find((m) => m.active)?.keys).toEqual([
      'PAY-1',
    ]);
  });

  it('a slot with no match does nothing and its item leaves', () => {
    const world = digest();
    slot(world, 'digest');
    world.issue('PAY-1', { status: DONE });
    world.issue('PAY-2', { status: DONE });
    world.clock.now += DAY;
    const result = slot(world, 'digest');
    expect(world.holding('digest')).toEqual([]);
    expect(world.shown).toHaveLength(1);
    expect(result?.subjects).toEqual([]);
  });

  it('with no If rows is a timer: it runs on no issues', () => {
    const world = createWorld();
    world.rules.replaceAll([
      summaryRule({
        id: 'timer',
        name: 'Standup',
        then: [
          INBOX,
          { do: 'notify', title: '' },
          {
            do: 'assistant',
            skillId: 'notes',
            skillName: 'Notes',
            scope: { kind: 'myWork' },
          },
          {
            do: 'assistant',
            skillId: 'matched',
            skillName: 'Matched',
          },
        ],
      }),
    ]);
    const result = slot(world, 'timer');
    expect(world.holding('timer')).toEqual([]);
    expect(world.shown.flat().map((n) => n.title)).toEqual(['Standup']);
    expect(world.drafts).toEqual([
      {
        ruleId: 'timer',
        skillId: 'notes',
        skillName: 'Notes',
        scope: { kind: 'myWork' },
        origin: { kind: 'schedule', ruleId: 'timer' },
      },
    ]);
    expect(reasons(result)).toEqual([
      'No issues matched',
      undefined,
      'Asked for “Notes”; it waits for you in Inbox when ready',
      'No issues matched',
    ]);
  });
});

describe('a standup slot', () => {
  // NOW is Wed 11 Mar 2026, noon.
  const WEDNESDAY = '2026-03-11';
  const notes = (date: string): Standup => ({
    date,
    previous: '2026-03-10',
    yesterday: [
      {
        issueKey: 'PAY-1',
        activity: 'discussed',
        summary: 'Fix it',
        said: '1 comment',
        evidence: [],
      },
    ],
    today: [],
    blockers: [],
  });
  const standup = () => {
    const world = createWorld();
    world.rules.replaceAll([
      summaryRule({
        id: 'standup',
        name: 'Standup in Inbox',
        then: [{ do: 'standup' }],
      }),
    ]);
    return world;
  };

  it('holds the day’s standup as one Inbox item', () => {
    const world = standup();
    world.standups.set(WEDNESDAY, notes(WEDNESDAY));
    const result = slot(world, 'standup');
    expect(world.holding('standup')).toEqual([`standup:${WEDNESDAY}`]);
    expect(reasons(result)).toEqual([
      expect.stringMatching(
        /^Standup for .*: 1 done before, 0 today, 0 blockers$/,
      ),
    ]);
    const { items } = buildInbox(world.service.inboxInputs());
    expect(items).toMatchObject([
      {
        id: `rule:standup:standup:${WEDNESDAY}`,
        group: 'check',
        check: { rule: 'standup', day: WEDNESDAY },
        rule: { name: 'Standup in Inbox' },
      },
    ]);
  });

  it('replaces the previous day’s item', () => {
    const world = standup();
    world.standups.set(WEDNESDAY, notes(WEDNESDAY));
    slot(world, 'standup');
    world.clock.now += DAY;
    world.standups.set('2026-03-12', notes('2026-03-12'));
    slot(world, 'standup');
    expect(world.holding('standup')).toEqual(['standup:2026-03-12']);
  });

  it('skips a day off and a day with nothing to report', () => {
    const off = createWorld({
      daysOff: [{ start: WEDNESDAY, end: WEDNESDAY }],
    });
    off.rules.replaceAll(standup().rules.list());
    off.standups.set(WEDNESDAY, notes(WEDNESDAY));
    expect(reasons(slot(off, 'standup'))).toEqual(['Not a working day']);
    expect(off.holding('standup')).toEqual([]);

    const quiet = standup();
    expect(reasons(slot(quiet, 'standup'))).toEqual([
      'Nothing to report: No activity in the last 14 days',
    ]);
    expect(quiet.holding('standup')).toEqual([]);
  });

  it('a dry run says what it would hold, and holds nothing', () => {
    const world = standup();
    world.standups.set(WEDNESDAY, notes(WEDNESDAY));
    const result = world.service.run({
      trigger: 'schedule',
      source: 'manual',
      dryRun: true,
      only: ['standup'],
    });
    expect(result?.subjects[0].rules[0].actions[0].status).toBe('would_run');
    expect(world.holding('standup')).toEqual([]);
  });
});

describe('a Jira action', () => {
  const move = { do: 'transition', to: IN_REVIEW } as const;
  const asking = () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({ id: 'move', event: [COMMENT], then: [move] }),
    ]);
    return world;
  };

  it('asks first, without changing anything', () => {
    const world = asking();
    const comment = world.event('PAY-1');
    const result = applied(world);
    expect(world.openAsks()).toEqual([
      {
        id: `ask:move:${comment.id}`,
        ruleId: 'move',
        issueKey: 'PAY-1',
        action: { do: 'transition', to: { id: '3', name: 'In Review' } },
        createdAt: NOW,
        resolvedAt: null,
      },
    ]);
    expect(result?.subjects[0].rules[0].actions[0].status).toBe('asks_first');
    // It waits in the review, not Inbox: Inbox is for Jira.
    const { items } = buildInbox(world.service.inboxInputs());
    expect(items.filter((item) => item.group === 'ask')).toEqual([]);
  });

  it('asks once for one event', () => {
    const world = asking();
    world.event('PAY-1');
    applied(world);
    world.clock.now += HOUR;
    applied(world);
    expect(world.rules.asks()).toHaveLength(1);
  });

  it('asks per action when a rule has two', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'two',
        event: [COMMENT],
        then: [move, { do: 'comment', text: 'On it' }],
      }),
    ]);
    const comment = world.event('PAY-1');
    applied(world);
    expect(world.rules.asks().map((a) => a.id)).toEqual([
      `ask:two:${comment.id}`,
      `ask:two:${comment.id}:1`,
    ]);
  });

  it('resolves when the issue reaches the target', () => {
    const world = asking();
    world.event('PAY-1');
    applied(world);
    world.service.resolveAsks();
    expect(world.openAsks()).toHaveLength(1);

    world.issue('PAY-1', { status: IN_REVIEW });
    world.clock.now += HOUR;
    world.service.resolveAsks();
    expect(world.openAsks()).toEqual([]);
    expect(world.rules.asks()[0].resolvedAt).toBe(NOW + HOUR);
  });

  it('a target named only resolves by name', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'by-name',
        event: [COMMENT],
        then: [{ do: 'transition', to: { id: '', name: 'In Review' } }],
      }),
    ]);
    world.event('PAY-1');
    applied(world);
    world.issue('PAY-1', { status: IN_REVIEW });
    world.service.resolveAsks();
    expect(world.openAsks()).toEqual([]);
  });

  it('a comment resolves on the user’s next comment', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'reply',
        event: [COMMENT],
        then: [{ do: 'comment', text: 'Thanks' }],
      }),
    ]);
    const first = world.event('PAY-1');
    applied(world, [first]);
    world.clock.now += HOUR;
    world.event('PAY-1');
    world.service.resolveAsks();
    expect(world.openAsks()).toHaveLength(1);
    world.event('PAY-1', { self: true });
    world.service.resolveAsks();
    expect(world.openAsks()).toEqual([]);
  });

  it('a release resolves when its field changes', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'release',
        event: [COMMENT],
        then: [{ do: 'add_to_release', version: '1.0' }],
      }),
    ]);
    const first = world.event('PAY-1');
    applied(world, [first]);
    world.clock.now += HOUR;
    world.event('PAY-1', { type: 'field', field: 'Fix versions' });
    world.service.resolveAsks();
    expect(world.openAsks()).toEqual([]);
  });

  it('a state rule asks once, even when its match is lost', () => {
    const world = createWorld();
    world.issue('PAY-1', { status: IN_REVIEW });
    world.rules.replaceAll([
      stateRule({
        id: 'ship',
        when: [IN_REVIEW_NOW],
        then: [{ do: 'comment', text: 'Ready?' }],
      }),
    ]);
    sync(world);
    expect(world.rules.asks().map((a) => a.id)).toEqual([
      `ask:ship:PAY-1:${NOW}`,
    ]);

    world.clock.now += HOUR;
    sync(world);
    expect(world.rules.asks()).toHaveLength(1);

    world.rules.forgetMatches('ship');
    world.clock.now += HOUR;
    sync(world);
    expect(world.rules.asks()).toHaveLength(1);
  });

  it('afterSync resolves in the same step', () => {
    const world = asking();
    world.event('PAY-1');
    applied(world);
    world.issue('PAY-1', { status: IN_REVIEW });
    world.service.afterSync([]);
    expect(world.openAsks()).toEqual([]);
  });
});

describe('snooze and mark read', () => {
  it('both land on the event’s issue item in one run', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'later',
        then: [INBOX, { do: 'snooze', hours: 2 }, { do: 'mark_read' }],
      }),
    ]);
    const event = world.event('PAY-1', { at: NOW - HOUR });
    applied(world);
    expect(world.inbox.states().get('issue:PAY-1')).toMatchObject({
      snoozedAt: NOW,
      snoozeUntil: NOW + 2 * HOUR,
      snoozeCondition: null,
      readThrough: event.at,
    });
  });

  it('never read back further than the state stands', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({ id: 'read', then: [{ do: 'mark_read' }] }),
    ]);
    world.event('PAY-1', { at: NOW });
    applied(world);
    world.event('PAY-1', { at: NOW - DAY });
    applied(world, world.inbox.events().slice(0, 1));
    expect(world.inbox.states().get('issue:PAY-1')?.readThrough).toBe(NOW);
  });

  it('a state rule snoozes its own item, once', () => {
    const world = createWorld();
    world.issue('PAY-1', { status: IN_REVIEW });
    world.rules.replaceAll([
      stateRule({
        id: 'later',
        when: [IN_REVIEW_NOW],
        then: [INBOX, { do: 'snooze', hours: 1 }],
      }),
    ]);
    sync(world);
    world.clock.now += HOUR;
    sync(world);
    expect(world.inbox.states().get('rule:later:PAY-1')).toMatchObject({
      snoozedAt: NOW,
      snoozeUntil: NOW + HOUR,
    });
  });

  it('a snooze clears a waiting condition', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({ id: 'later', then: [{ do: 'snooze', hours: 1 }] }),
    ]);
    world.event('PAY-1');
    world.inbox.saveState({
      itemId: 'issue:PAY-1',
      readThrough: 5,
      clearedThrough: null,
      clearedAt: null,
      clearedHow: null,
      clearedLabel: null,
      clearedText: null,
      snoozedAt: 1,
      snoozeUntil: null,
      snoozeCondition: { kind: 'statusChange' } as never,
    });
    applied(world);
    expect(world.inbox.states().get('issue:PAY-1')).toMatchObject({
      readThrough: 5,
      snoozedAt: NOW,
      snoozeCondition: null,
    });
  });
});

describe('after a sync', () => {
  const synced = (preferences = {}) => {
    const world = createWorld(preferences);
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'comments',
        event: [COMMENT],
        then: [
          INBOX,
          { do: 'assistant', skillId: 'reply', skillName: 'Reply' },
        ],
      }),
    ]);
    return world;
  };

  it('a first full run decides levels but doesn’t notify or draft', () => {
    const world = synced();
    const comment = world.event('PAY-1');
    world.service.afterSync([comment], { first: true });
    expect(world.level(comment.id)).toBe('needs_me');
    expect(world.shown).toEqual([]);
    expect(world.drafts).toEqual([]);
    expect(world.runLog().map((r) => r.trigger)).toEqual(['change', 'sync']);
    const [entry] = world.rules.ruleRuns('comments', 1);
    expect(entry.matches[0].outcome.actions[1]).toMatchObject({
      do: 'assistant',
      status: 'skipped',
      reason: 'Not on a first sync: those changes aren’t new',
    });
  });

  it('what a first run decided isn’t announced by the next', () => {
    const world = synced();
    const comment = world.event('PAY-1');
    world.service.afterSync([comment], { first: true });
    world.clock.now += HOUR;
    world.service.afterSync([]);
    expect(world.shown).toEqual([]);
    expect(world.drafts).toEqual([]);

    const next = world.event('PAY-1');
    world.service.afterSync([next]);
    expect(world.shown.flat().map((n) => n.eventId)).toEqual([next.id]);
    expect(world.drafts).toHaveLength(1);
  });

  it('a state that already holds on a first run isn’t new later', () => {
    const world = createWorld();
    world.issue('PAY-1', { status: IN_REVIEW });
    world.rules.replaceAll([
      stateRule({
        id: 'review',
        when: [IN_REVIEW_NOW],
        then: [INBOX, { do: 'notify', title: 'Held' }],
      }),
    ]);
    world.service.afterSync([], { first: true, quiet: true });
    expect(world.shown).toEqual([]);
    world.clock.now += HOUR;
    world.service.afterSync([]);
    expect(world.shown).toEqual([]);
  });

  it('a quiet run applies its effects but shows nothing', () => {
    const world = synced();
    const comment = world.event('PAY-1');
    world.service.afterSync([comment], { quiet: true });
    expect(world.level(comment.id)).toBe('needs_me');
    expect(world.shown).toEqual([]);
    expect(world.drafts).toHaveLength(1);
  });

  it('with rules off after sync, new events are only decided', () => {
    const world = synced({ rulesRunAfterSync: false });
    const comment = world.event('PAY-1');
    world.service.afterSync([comment]);
    expect(world.level(comment.id)).toBe('needs_me');
    expect(world.shown).toEqual([]);
    expect(world.runLog()).toEqual([]);
  });

  it('events gone from the store are left out', () => {
    const world = synced();
    const comment = world.event('PAY-1');
    world.service.afterSync([{ ...comment, id: 'pruned' }]);
    expect(world.level(comment.id)).toBe('needs_me');
    expect(world.shown).toEqual([]);
    expect(world.runLog().map((r) => r.trigger)).toEqual(['sync']);
  });

  it('prunes logs and notifications older than CLEANUP_AFTER', () => {
    const world = synced();
    world.notifications.add([
      { at: NOW - CLEANUP_AFTER - DAY, batch: 1, title: 'Old' },
      { at: NOW, batch: 2, title: 'New' },
    ]);
    world.service.afterSync([]);
    expect(world.notifications.list(10).map((n) => n.title)).toEqual(['New']);
  });

  it('Notify for rules only leaves Inbox events out', () => {
    const world = synced({ notifyFor: 'rules' });
    world.service.afterSync([world.event('PAY-1')]);
    expect(world.shown).toEqual([]);
  });
});

describe('deciding stored changes again', () => {
  it('backfill decides what has no level, silently', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'all',
        then: [INBOX, { do: 'notify', title: 'No' }],
      }),
    ]);
    const known = world.event('PAY-1');
    const lost = world.event('GONE-1');
    world.service.backfill();
    expect(world.level(known.id)).toBe('needs_me');
    expect(world.level(lost.id)).toBe('hidden');
    expect(world.shown).toEqual([]);
    expect(world.runLog()).toEqual([]);
  });

  it('a resort plans what moves, and writes levels only', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.issue('PAY-2');
    const off = changeRule({ id: 'hide', then: [{ do: 'hide' }] });
    world.rules.replaceAll([off]);
    const event = world.event('PAY-1');
    world.service.backfill();

    const inboxRule = changeRule({
      id: 'inbox',
      then: [INBOX, { do: 'notify', title: 'No' }],
    });
    world.rules.replaceAll([inboxRule]);
    expect(world.service.saveImpact()).toEqual({
      comesIn: 1,
      leaves: 0,
      comesInKeys: ['PAY-1'],
      leavesKeys: [],
    });
    expect(world.level(event.id)).toBe('hidden');

    world.service.resort();
    expect(world.level(event.id)).toBe('needs_me');
    expect(world.shown).toEqual([]);
    expect(world.service.saveImpact([off])).toEqual({
      comesIn: 0,
      leaves: 1,
      comesInKeys: [],
      leavesKeys: ['PAY-1'],
    });
  });

  it('nothing moves without an account', () => {
    const world = createWorld();
    world.signOut();
    expect(world.service.resortPlan().changes).toEqual([]);
  });
});

describe('built-ins', () => {
  it('put back what’s missing, after the one it follows', () => {
    const world = createWorld();
    const without = BUILT_IN_RULES.filter((r) => r.builtIn !== 'release');
    world.rules.replaceAll(without);
    world.service.ensureBuiltIns();
    const ids = world.rules.list().map((r) => r.builtIn);
    expect(ids).toEqual(BUILT_IN_RULES.map((r) => r.builtIn));
  });

  it('a new one lands after the one it follows: release soon after In progress, stale', () => {
    const world = createWorld();
    const without = BUILT_IN_RULES.filter((r) => r.builtIn !== 'releaseSoon');
    world.rules.replaceAll(without);
    world.service.ensureBuiltIns();
    const ids = world.rules.list().map((r) => r.builtIn);
    expect(ids.indexOf('releaseSoon')).toBe(ids.indexOf('stale') + 1);
    expect(ids).toEqual(BUILT_IN_RULES.map((r) => r.builtIn));
  });

  it('Added to a release: under Releases, saying which; mine and removals stay hidden', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.issue('PAY-2');
    world.issue('PAY-3');
    world.rules.replaceAll(
      BUILT_IN_RULES.filter((r) => r.builtIn === 'release'),
    );
    const fixVersion = {
      type: 'field',
      field: 'Fix Version',
      fieldId: 'fixVersions',
    } as const;
    world.event('PAY-1', { ...fixVersion, to: '4.2' });
    world.event('PAY-2', { ...fixVersion, from: '4.2' });
    world.event('PAY-3', {
      ...fixVersion,
      to: '4.2',
      actor: { id: ME, name: 'Me' },
      self: true,
    });
    applied(world);
    const { items } = buildInbox(world.service.inboxInputs());
    expect(items).toMatchObject([
      {
        id: 'issue:PAY-1',
        group: 'release',
        rule: {
          name: 'Added to a release by someone else',
          reason: 'Added to 4.2',
        },
      },
    ]);
  });

  it('Added to a release says when it ships', () => {
    const world = createWorld();
    // Wed 11 Mar 2026, noon: Mon 16 Mar is 3.5 working days off.
    world.releases.push({
      key: '#4.2',
      name: '4.2',
      date: '2026-03-16',
      projects: ['PAY'],
    });
    world.issue('PAY-1');
    world.rules.replaceAll(
      BUILT_IN_RULES.filter((r) => r.builtIn === 'release'),
    );
    world.event('PAY-1', {
      type: 'field',
      field: 'Fix Version',
      fieldId: 'fixVersions',
      to: '4.2',
    });
    applied(world);
    const { items } = buildInbox(world.service.inboxInputs());
    expect(items[0]?.rule?.reason).toBe(
      'Added to 4.2 · Mon 16 · 3 working days left',
    );
  });

  it('Release in under 3 working days: off until turned on, then under Releases, late ones too', () => {
    const world = createWorld();
    const soon = BUILT_IN_RULES.find((r) => r.builtIn === 'releaseSoon')!;
    expect(soon.enabled).toBe(false);
    world.releases.push(
      { key: '#4.1', name: '4.1', date: '2026-03-09', projects: ['PAY'] },
      { key: '#4.2', name: '4.2', date: '2026-03-13', projects: ['PAY'] },
      { key: '#4.3', name: '4.3', date: '2026-03-30', projects: ['PAY'] },
    );
    world.issue('PAY-1', { fixVersions: ['4.1'] });
    world.issue('PAY-2', { fixVersions: ['4.2'] });
    world.issue('PAY-3', { fixVersions: ['4.3'] });
    world.issue('PAY-4', { fixVersions: ['4.2'], status: DONE });
    world.issue('PAY-5');
    world.rules.replaceAll([{ ...soon, enabled: true }]);
    sync(world);
    expect(world.holding('builtin-release-soon')).toEqual(['PAY-1', 'PAY-2']);
    const { items } = buildInbox(world.service.inboxInputs());
    expect(
      items.map((item) => [item.issue?.key, item.group, item.rule?.reason]),
    ).toEqual([
      ['PAY-1', 'release', '4.1 · Mon 9 · 2 working days late'],
      ['PAY-2', 'release', '4.2 · Fri 13 · 2 working days left'],
    ]);
  });

  describe('versions nobody marked released', () => {
    // Wed 11 Mar 2026: 3.8.3 is BE's overdue Current; 3.8.0 and 2.85.0 are
    // under it.
    const withStale = () => {
      const world = createWorld();
      world.releases.push(
        ...standingReleases(
          {
            PAY: [
              { name: 'BE - 2.85.0', releaseDate: '2025-12-10' },
              { name: 'BE - 3.8.0', releaseDate: '2026-03-06' },
              { name: 'BE - 3.8.3', releaseDate: '2026-03-09' },
            ],
          },
          {},
          '2026-03-11',
        ),
      );
      const soon = BUILT_IN_RULES.find((r) => r.builtIn === 'releaseSoon')!;
      return { world, soon: { ...soon, enabled: true } };
    };

    it('Release in goes by Current and skips those left behind', () => {
      const { world, soon } = withStale();
      world.issue('PAY-1', { fixVersions: ['BE - 3.8.0', 'BE - 3.8.3'] });
      world.issue('PAY-2', { fixVersions: ['BE - 2.85.0'] });
      world.rules.replaceAll([soon]);
      sync(world);
      expect(world.holding('builtin-release-soon')).toEqual(['PAY-1']);
      const { items } = buildInbox(world.service.inboxInputs());
      expect(items.map((item) => item.rule?.reason)).toEqual([
        'BE - 3.8.3 · Mon 9 · 2 working days late',
      ]);
    });

    it('Added to one left behind says so, not late', () => {
      const { world } = withStale();
      world.issue('PAY-1');
      world.rules.replaceAll(
        BUILT_IN_RULES.filter((r) => r.builtIn === 'release'),
      );
      world.event('PAY-1', {
        type: 'field',
        field: 'Fix Version',
        fieldId: 'fixVersions',
        to: 'BE - 2.85.0',
      });
      applied(world);
      const reason = buildInbox(world.service.inboxInputs()).items[0]?.rule
        ?.reason;
      expect(reason).toMatch(
        /^Added to BE - 2\.85\.0 · .*not marked released$/,
      );
    });

    it('the preview’s example is never on one', () => {
      const { world, soon } = withStale();
      world.issue('PAY-1');
      const seen = world.service.examine({ draft: soon }, []);
      const match = seen?.examples[0];
      expect(match).toMatchObject({ kind: 'match', matched: true });
      // Its words give the day alone: 3.8.3's, not 2.85.0's of last December.
      expect(JSON.stringify(match)).toContain('Mon 9 · 2 working days late');
    });
  });

  it('Commented: an issue passed on to test still counts; one I only got mentioned on does not', () => {
    const world = createWorld();
    // Mine once: someone else holds it now, and I worked on it.
    world.issue('PAY-1', { assignee: OTHER.id });
    world.workedOn.mark([{ id: '1', at: NOW - DAY }]);
    world.issues.addToList('mentioned', [
      issueRow('PAY-2', { assignee: OTHER.id }),
    ]);
    world.rules.replaceAll(
      BUILT_IN_RULES.filter((r) => r.builtIn === 'comment'),
    );
    const passedOn = world.event('PAY-1', { type: 'comment' });
    const others = world.event('PAY-2', { type: 'comment' });
    applied(world);
    expect(world.level(passedOn.id)).toBe('needs_me');
    expect(world.level(others.id)).not.toBe('needs_me');
  });

  it('Not mine sets worked on aside until newer work', () => {
    const world = createWorld();
    world.issue('PAY-1', { assignee: OTHER.id });
    world.workedOn.mark([{ id: '1', at: NOW - DAY }]);
    world.inbox.saveState({
      ...emptyState('issue:PAY-1'),
      clearedAt: NOW - HOUR,
      clearedHow: 'dismissed',
    });
    expect(world.workedOn.keys().has('PAY-1')).toBe(false);
    world.workedOn.mark([{ id: '1', at: NOW }]);
    expect(world.workedOn.keys().has('PAY-1')).toBe(true);
  });

  it('upgrades each once, and keeps what the user edited', () => {
    const world = createWorld();
    world.service.ensureBuiltIns();
    const done = world.service.upgradeBuiltIns([]);
    expect(done.sort()).toEqual([
      'contributor',
      'ownChange',
      'roles',
      'workdays',
    ]);
    expect(world.service.upgradeBuiltIns(done).sort()).toEqual(done);
  });

  it('own changes wait for an account', () => {
    const world = createWorld();
    world.signOut();
    expect(world.service.upgradeBuiltIns([])).not.toContain('ownChange');
  });

  it('own changes are decided again once', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({ id: 'clear', then: [{ do: 'clear' }] }),
    ]);
    const own = world.event('PAY-1', { self: true });
    world.service.upgradeBuiltIns(['roles', 'workdays']);
    expect(world.level(own.id)).toBe('clears');
  });

  it('resets to what shipped, under the rule’s id', () => {
    const world = createWorld();
    const [shipped] = BUILT_IN_RULES;
    expect(
      world.service.resetBuiltIn({ ...shipped, id: 'mine', name: 'Edited' }),
    ).toEqual({ ...shipped, id: 'mine' });
    expect(
      world.service.resetBuiltIn(changeRule({ id: 'x', then: [] })),
    ).toBeNull();
  });
});

describe('Ask the Assistant', () => {
  const skill = {
    do: 'assistant',
    skillId: 'r',
    skillName: 'Skill',
  } as const;

  it('a change rule runs in the issue’s conversation', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([changeRule({ id: 'ask', then: [skill] })]);
    world.event('PAY-1');
    applied(world);
    expect(world.drafts).toEqual([
      {
        ruleId: 'ask',
        skillId: 'r',
        skillName: 'Skill',
        issueKey: 'PAY-1',
        origin: { kind: 'rule', ruleId: 'ask' },
      },
    ]);
  });

  it('a general skill runs once, gathering what the run matched', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.issue('PAY-2');
    world.rules.replaceAll([
      changeRule({
        id: 'ask',
        then: [{ ...skill, scope: { kind: 'issues', keys: [] } }],
      }),
    ]);
    world.event('PAY-1');
    world.event('PAY-2');
    world.event('PAY-2');
    const result = applied(world);
    expect(world.drafts).toEqual([
      {
        ruleId: 'ask',
        skillId: 'r',
        skillName: 'Skill',
        scope: { kind: 'issues', keys: ['PAY-1', 'PAY-2'] },
        origin: { kind: 'rule', ruleId: 'ask' },
      },
    ]);
    expect(reasons(result)?.[1]).toBe('In the same “Skill” run');
  });

  it('a day rule is a scheduled run on My work', () => {
    const world = createWorld();
    world.syncWeeks();
    world.rules.replaceAll([
      dayRule({
        id: 'ask',
        when: [{ field: 'workingDaysAgo', op: 'lessThan', value: 2 }],
        then: [skill],
      }),
    ]);
    sync(world);
    expect(world.drafts).toEqual([
      {
        ruleId: 'ask',
        skillId: 'r',
        skillName: 'Skill',
        scope: { kind: 'myWork' },
        origin: { kind: 'schedule', ruleId: 'ask' },
      },
    ]);
  });

  it('no skill picked skips', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({ id: 'ask', then: [{ ...skill, skillId: '' }] }),
    ]);
    world.event('PAY-1');
    expect(reasons(applied(world))).toEqual(['Pick a skill']);
    expect(world.drafts).toEqual([]);
  });

  it('a dry run says what it would ask', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([changeRule({ id: 'ask', then: [skill] })]);
    world.event('PAY-1');
    const result = world.service.run({
      trigger: 'change',
      source: 'manual',
      dryRun: true,
      events: world.inbox.events(),
    });
    expect(reasons(result)).toEqual(['Would ask for “Skill” on PAY-1']);
    expect(world.drafts).toEqual([]);
  });

  const turn = (fields: Partial<AssistantTurn>): AssistantTurn => ({
    id: 't1',
    conversationId: 'c1',
    issueKey: 'PAY-1',
    skillId: 'r',
    skillName: 'Skill',
    drafts: true,
    origin: { kind: 'rule', ruleId: 'ask' },
    state: 'done',
    queuedAt: NOW,
    endedAt: NOW + 5,
    steps: [],
    ...fields,
  });

  it('a finished turn becomes one item, and notifies', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([changeRule({ id: 'ask', then: [skill] })]);
    expect(world.service.reviewTurn(turn({ messageId: 'm1' }))).toBe(true);
    expect(world.service.reviewTurn(turn({ messageId: 'm1' }))).toBe(false);
    expect(world.openAsks()).toEqual([
      {
        id: 'assistant:t1',
        ruleId: 'ask',
        issueKey: 'PAY-1',
        action: { do: 'assistant', skillId: 'r', skillName: 'Skill' },
        review: { conversationId: 'c1', messageId: 'm1' },
        createdAt: NOW + 5,
        resolvedAt: null,
      },
    ]);
    expect(world.shown.flat()).toEqual([
      {
        title: 'PAY-1 PAY-1 summary',
        body: 'Skill ready to review',
        issueKey: 'PAY-1',
        ruleId: 'ask',
      },
    ]);
  });

  it('a note and a failure say so', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.service.reviewTurn(turn({ id: 'n', drafts: false }));
    world.service.reviewTurn(
      turn({ id: 'f', state: 'failed', error: 'No model' }),
    );
    expect(world.shown.flat().map((n) => n.body)).toEqual([
      'Skill ready',
      'Skill failed: No model',
    ]);
    expect(world.openAsks().map((a) => a.review)).toEqual([
      { conversationId: 'c1', note: true },
      { conversationId: 'c1', error: 'No model' },
    ]);
  });

  it('with Only Notify rules, only a rule that notifies does', () => {
    const world = createWorld({ notifyFor: 'rules' });
    world.issue('PAY-1');
    world.rules.replaceAll([changeRule({ id: 'ask', then: [skill] })]);
    world.service.reviewTurn(turn({}));
    expect(world.shown).toEqual([]);
    world.rules.replaceAll([
      changeRule({
        id: 'ask',
        then: [skill, { do: 'notify', title: 'Yes' }],
      }),
    ]);
    world.service.reviewTurn(turn({ id: 't2' }));
    expect(world.shown).toHaveLength(1);
  });

  it('a user’s turn or one still running is no item', () => {
    const world = createWorld();
    expect(world.service.reviewTurn(turn({ origin: { kind: 'app' } }))).toBe(
      false,
    );
    expect(world.service.reviewTurn(turn({ state: 'running' }))).toBe(false);
  });

  it('an item with no conversation left resolves', () => {
    const world = createWorld();
    world.service.reviewTurn(turn({}));
    expect(world.service.resolveReviews()).toBe(true);
    expect(world.openAsks()).toEqual([]);
    expect(world.service.resolveReviews()).toBe(false);
  });
});

describe('examining a draft', () => {
  const editor = () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({ id: 'mine', event: [COMMENT], then: [INBOX] }),
    ]);
    world.event('PAY-1', { at: NOW - DAY });
    world.event('PAY-1', { at: NOW - 60 * DAY });
    return world;
  };

  it('counts the last 30 days and names who else sends them', () => {
    const world = editor();
    const draft = changeRule({
      id: 'draft',
      event: [COMMENT],
      then: [INBOX],
      stop: true,
    });
    const seen = world.service.examine({ draft }, []);
    expect(seen?.sentToInbox).toBe(1);
    expect(seen?.inboxAlso).toEqual([
      { id: 'mine', name: 'mine', above: false },
    ]);
    expect(seen?.known).toEqual(new Set(['PAY-1']));
    expect(seen?.examples[0]).toMatchObject({ kind: 'match', matched: true });
  });

  it('stores nothing and notifies nobody', () => {
    const world = editor();
    world.service.examine(
      {
        draft: changeRule({
          id: 'draft',
          then: [INBOX, { do: 'notify', title: 'No' }],
        }),
      },
      [],
    );
    expect(world.rules.list().map((r) => r.id)).toEqual(['mine']);
    expect(world.rules.levels().size).toBe(0);
    expect(world.runLog()).toEqual([]);
    expect(world.shown).toEqual([]);
  });

  it('takes the place of the rule it replaces', () => {
    const world = editor();
    world.rules.replaceAll([
      changeRule({ id: 'first', event: [COMMENT], then: [INBOX] }),
      ...world.rules.list(),
    ]);
    const draft = changeRule({ id: 'mine', event: [COMMENT], then: [INBOX] });
    const seen = world.service.examine({ draft, replaces: 'mine' }, []);
    expect(seen?.inboxAlso).toEqual([
      { id: 'first', name: 'first', above: true },
    ]);
  });

  it('a state rule counts what it holds for now', () => {
    const world = editor();
    world.issue('PAY-2', { status: IN_REVIEW });
    const seen = world.service.examine(
      {
        draft: stateRule({
          id: 'draft',
          when: [IN_REVIEW_NOW],
          then: [INBOX],
        }),
      },
      [],
    );
    expect(seen?.sentToInbox).toBe(1);
    expect(seen?.inboxAlso).toEqual([]);
  });

  it('is nothing without an account', () => {
    const world = editor();
    world.signOut();
    expect(
      world.service.examine(
        { draft: changeRule({ id: 'draft', then: [] }) },
        [],
      ),
    ).toBeNull();
  });
});

describe('inputs', () => {
  it('Inbox reads active matches and open asks', () => {
    const world = createWorld();
    world.issue('PAY-1', { status: IN_REVIEW });
    world.rules.replaceAll([
      stateRule({
        id: 'review',
        when: [IN_REVIEW_NOW],
        then: [INBOX, { do: 'comment', text: 'Hi' }],
      }),
    ]);
    sync(world);
    const inputs = world.service.inboxInputs();
    expect(inputs.matches.map((m) => m.subject)).toEqual(['PAY-1']);
    expect(inputs.asks).toHaveLength(1);
    expect([...inputs.issues.keys()]).toEqual(['PAY-1']);
    expect(inputs.now).toBe(NOW);
  });

  it('the weeks read cover the days day rules look at', () => {
    const world = createWorld();
    expect(world.service.checkedWeeks()).toEqual([
      '2026-03-09',
      '2026-03-02',
      '2026-02-23',
    ]);
  });

  it('testInUse is the settings’ template over a learned one', () => {
    const world = createWorld({ testTemplate: 'Steps' });
    expect(world.service.testInUse()).toEqual({ field: null, template: null });
  });

  it('holding lists the active subjects per rule', () => {
    const world = createWorld();
    world.rules.syncMatches('a', ['PAY-1'], NOW);
    world.rules.syncMatches('b', ['PAY-2'], NOW);
    world.rules.syncMatches('b', [], NOW);
    expect(world.service.holding()).toEqual(
      new Map([['a', new Set(['PAY-1'])]]),
    );
  });

  it('counts the user as the account the service was given', () => {
    const world = createWorld();
    world.issue('PAY-1');
    world.rules.replaceAll([
      changeRule({
        id: 'mine',
        event: [{ field: 'changedBy', op: 'is', value: [{ id: 'me' }] }],
        then: [INBOX],
      }),
    ]);
    const own = world.event('PAY-1', {
      actor: { id: ME, name: 'Me' },
      self: true,
    });
    const other = world.event('PAY-1', { actor: OTHER });
    applied(world);
    expect(world.level(own.id)).toBe('needs_me');
    expect(world.level(other.id)).toBe('hidden');
  });
});
