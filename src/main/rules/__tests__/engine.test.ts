// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Action, ConditionRow, Rule } from '../../../shared/rules/model';
import { builtInRule } from '../../../shared/rules/builtins';
import { ACTION_LABELS } from '../../../shared/rules/text';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import type { StoredEvent } from '../../db/inbox';
import { classifyEvents, runRules, type EngineInput } from '../engine';
import { workContext, type IssueFacts } from '../facts';
import {
  changeRule,
  COMMENT,
  dayRule,
  DONE,
  INBOX,
  ME,
  NOW,
  OTHER,
  stateRule,
  summaryRule,
} from './world';

const work = workContext(DEFAULT_PREFERENCES);
const issue: IssueFacts = {
  key: 'PAY-1',
  summary: 'Fix it',
  projectKey: 'PAY',
  status: DONE,
  issueType: 'Task',
  assigneeId: ME,
  watching: false,
  labels: [],
  fixVersions: [],
  components: [],
  updatedAt: NOW,
  testInstructions: 'unknown',
};
const event: StoredEvent = {
  id: 'e1',
  issueKey: 'PAY-1',
  type: 'comment',
  actor: OTHER,
  at: NOW,
};
const inProject: ConditionRow = { field: 'project', op: 'is', value: ['PAY'] };
const today: ConditionRow = {
  field: 'workingDaysAgo',
  op: 'lessThan',
  value: 2,
};

const run = (rules: Rule[], input: Partial<EngineInput> = {}) =>
  runRules({
    trigger: 'check',
    source: 'manual',
    dryRun: false,
    now: NOW,
    me: ME,
    work,
    rules,
    events: [{ event, issue }],
    issues: [issue],
    days: [
      {
        day: '2026-03-10',
        loggedSeconds: 0,
        workingDay: true,
        workingDaysAgo: 1,
      },
    ],
    holding: new Map(),
    ...input,
  });

const EVERY_ACTION: Action[] = [
  INBOX,
  { do: 'hide' },
  { do: 'clear' },
  { do: 'notify', title: 'Hello' },
  { do: 'snooze', hours: 1 },
  { do: 'mark_read' },
  { do: 'assistant', skillId: 'r', skillName: 'Skill' },
  { do: 'transition', to: { id: '3', name: 'In Review' } },
  { do: 'comment', text: 'Hi' },
  { do: 'set_field', field: 'f', value: 'v' },
  { do: 'add_to_release', version: '1' },
];

const statuses = (result: ReturnType<typeof run>['result']) =>
  result.subjects[0].rules[0].actions.map((a) => [
    a.do,
    a.status,
    a.reason ?? '',
  ]);

describe('every action, on every kind of subject', () => {
  it('has a label and an outcome on a change', () => {
    const { result } = run([changeRule({ id: 'r', then: EVERY_ACTION })]);
    const { actions } = result.subjects[0].rules[0];
    expect(actions.map((a) => a.do)).toEqual(EVERY_ACTION.map((a) => a.do));
    for (const action of actions) {
      expect(action.label).toContain(ACTION_LABELS[action.do]);
    }
    expect(result.summary).toMatchObject({ actions: 11, skipped: 0 });
  });

  it('on a state, only level actions run again while it holds', () => {
    const rule = stateRule({
      id: 'r',
      when: [inProject],
      then: EVERY_ACTION,
    });
    const { result, effects } = run([rule], {
      trigger: 'sync',
      holding: new Map([['r', new Set(['PAY-1'])]]),
    });
    expect(statuses(result).map(([kind, status]) => [kind, status])).toEqual([
      ['needs_me', 'done'],
      ['hide', 'done'],
      ['clear', 'skipped'],
      ...EVERY_ACTION.slice(3).map((a) => [a.do, 'skipped']),
    ]);
    expect(effects.map((e) => e.kind)).toEqual(['holds']);
  });

  it('on a day, a Jira action is about no issue', () => {
    const { result } = run(
      [
        dayRule({
          id: 'r',
          when: [today],
          then: [{ do: 'comment', text: 'Hi' }],
        }),
      ],
      { trigger: 'sync' },
    );
    expect(statuses(result)).toEqual([
      ['comment', 'skipped', 'Not about an issue'],
    ]);
  });

  it('on a summary, what has no slot meaning is skipped', () => {
    const { result } = run(
      [summaryRule({ id: 'r', when: [inProject], then: EVERY_ACTION })],
      { trigger: 'schedule' },
    );
    expect(statuses(result)).toEqual([
      ['needs_me', 'done', ''],
      ['hide', 'skipped', 'Not on a summary'],
      ['clear', 'skipped', 'Not on a summary'],
      ['notify', 'done', ''],
      ['snooze', 'skipped', 'Not on a summary'],
      ['mark_read', 'skipped', 'Not on a summary'],
      [
        'assistant',
        'done',
        'Asked for “Skill”; it waits for you in Inbox when ready',
      ],
      ['transition', 'skipped', 'Not on a summary'],
      ['comment', 'skipped', 'Not on a summary'],
      ['set_field', 'skipped', 'Not on a summary'],
      ['add_to_release', 'skipped', 'Not on a summary'],
    ]);
  });
});

describe('what a run looks at', () => {
  const rules = [
    changeRule({ id: 'change', event: [COMMENT], then: [INBOX] }),
    stateRule({ id: 'state', when: [inProject], then: [INBOX] }),
    dayRule({ id: 'day', when: [today], then: [INBOX] }),
    summaryRule({ id: 'summary', when: [inProject], then: [INBOX] }),
  ];
  const matched = (input: Partial<EngineInput>) =>
    run(rules, input).result.subjects.flatMap((s) =>
      s.rules.map((r) => r.ruleId),
    );

  it('is the kinds of its trigger', () => {
    expect(matched({ trigger: 'change' })).toEqual(['change']);
    expect(matched({ trigger: 'sync' })).toEqual(['state', 'day']);
    expect(matched({ trigger: 'schedule' })).toEqual(['summary']);
    expect(matched({ trigger: 'check' })).toEqual([
      'change',
      'state',
      'day',
      'summary',
    ]);
  });

  it('skips what’s off, has a problem, or isn’t asked for', () => {
    const off = { ...rules[0], enabled: false };
    expect(run([off], { trigger: 'change' }).result.subjects[0].rules).toEqual(
      [],
    );
    const stuck = { ...rules[0], problem: 'Unknown status' };
    expect(
      run([stuck], { trigger: 'change' }).result.subjects[0].rules,
    ).toEqual([]);
    expect(matched({ trigger: 'check', only: ['day'] })).toEqual(['day']);
  });

  it('a preview keeps the effects of a dry run', () => {
    // A state rule's `holds` is kept only by a preview.
    const rule = rules[1];
    const dry = run([rule], { trigger: 'sync', dryRun: true });
    const preview = run([rule], {
      trigger: 'sync',
      dryRun: true,
      keepEffects: true,
    });
    expect(dry.effects.map((e) => e.kind)).toEqual([]);
    expect(preview.effects.map((e) => e.kind)).toEqual(['holds']);
    expect(preview.result.dryRun).toBe(true);
  });

  it('is deterministic: the same input gives the same output', () => {
    const everything = [
      changeRule({ id: 'all', then: EVERY_ACTION }),
      ...rules,
    ];
    expect(run(everything)).toEqual(run(everything));
  });

  it('classifying matches a run’s levels and touches nothing', () => {
    const levels = classifyEvents({
      rules,
      me: ME,
      now: NOW,
      work,
      events: [{ event, issue }],
    });
    expect(levels.get('e1')).toEqual({
      level: 'needs_me',
      ruleIds: ['change'],
    });
  });
});

describe('the day before a day off', () => {
  const beforeDayOff: ConditionRow = {
    field: 'beforeDayOff',
    op: 'is',
    value: true,
  };
  const rule = stateRule({ id: 'off', when: [beforeDayOff], then: [INBOX] });
  // NOW is Wed 11 Mar 2026.
  const offThursday = {
    ...work,
    calendar: {
      ...work.calendar,
      daysOff: [{ start: '2026-03-12', end: '2026-03-12' }],
    },
  };

  it('holds on the last working day before one', () => {
    const { effects } = run([rule], { trigger: 'sync', work: offThursday });
    expect(effects).toEqual([
      { kind: 'holds', ruleId: 'off', subjects: ['PAY-1'] },
    ]);
  });

  it('holds on no other day', () => {
    const { effects } = run([rule], { trigger: 'sync' });
    expect(effects).toEqual([{ kind: 'holds', ruleId: 'off', subjects: [] }]);
  });
});

describe('Possible regression (product knowledge’s evidence)', () => {
  const regression: ConditionRow = {
    field: 'possibleRegression',
    op: 'is',
    value: true,
  };
  const rule = stateRule({ id: 'r', when: [regression], then: [INBOX] });
  const matched = (facts: Partial<IssueFacts>) =>
    run([rule], {
      trigger: 'sync',
      issues: [{ ...issue, ...facts }],
    }).result.subjects.flatMap((s) => s.rules.map((r) => r.ruleId));

  it('holds for a bug with a possible regression, while it has one', () => {
    expect(matched({ regressionOf: ['PAY-0'] })).toEqual(['r']);
    expect(matched({ regressionOf: [] })).toEqual([]);
    // Not read yet: no answer, so no match.
    expect(matched({})).toEqual([]);
  });

  it('says what it saw, and reads “is not” the other way', () => {
    const seen = run([rule], {
      trigger: 'sync',
      issues: [{ ...issue, regressionOf: ['PAY-0'] }],
    }).result.subjects[0].rules[0];
    expect(JSON.stringify(seen)).toContain('yes, of PAY-0');
    const not = stateRule({
      id: 'n',
      when: [{ ...regression, op: 'isNot' }],
      then: [INBOX],
    });
    expect(
      run([not], {
        trigger: 'sync',
        issues: [{ ...issue, regressionOf: [] }],
      }).result.subjects.flatMap((s) => s.rules.map((r) => r.ruleId)),
    ).toEqual(['n']);
  });
});

describe('Waiting on someone quiet', () => {
  const quiet = builtInRule('quietReviewer')!;
  const matched = (facts: IssueFacts) =>
    run([quiet], { trigger: 'sync', issues: [facts], events: [] })
      .result.subjects.filter((subject) =>
        subject.rules.some((rule) => rule.matched),
      )
      .map((subject) => subject.subject);

  it('holds for your issue waiting on someone quiet more than 3 working days', () => {
    const waiting = { name: 'Ana Pop', quietDays: 4 };
    expect(matched({ ...issue, waiting })).toEqual(['PAY-1']);
  });

  it('holds for nobody quiet enough, or waiting on nobody', () => {
    expect(
      matched({ ...issue, waiting: { name: 'Ana Pop', quietDays: 3 } }),
    ).toEqual([]);
    expect(matched(issue)).toEqual([]);
  });
});
