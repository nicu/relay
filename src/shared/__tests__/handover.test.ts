import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../test/mocks/models.mock';
import { dayStart, HOUR_MS, parseIsoDate, WORK_WEEK } from '../calendar';
import type { IssueStatus } from '../data/models';
import { formatDay } from '../format';
import {
  blockingNotice,
  defaultHandoverComments,
  handoverAbsence,
  handoverDraft,
  handoverMessage,
  dayOffNotice,
  handoverNotice,
  handoverTagLabel,
  isDayBeforeDayOff,
  planHandover,
  type HandoverEvent,
  type HandoverInput,
} from '../handover';

// Thu 19 Nov 2026; Fri 20 Nov off; back Mon 23 Nov.
const THURSDAY = '2026-11-19';
const FRIDAY = '2026-11-20';
const MONDAY = '2026-11-23';
const ME = 'me';
const TOM = { id: 'tom', name: 'Tom Reyes' };
const MARA = { id: 'mara', name: 'Mara Lind' };
const BOGDAN = { id: 'bogdan', name: 'Bogdan Pop' };
const calendar = {
  workingDays: WORK_WEEK,
  daysOff: [{ start: FRIDAY, end: FRIDAY }],
};
const day = (iso: string) => formatDay(parseIsoDate(iso));

const status = (
  name: string,
  category: IssueStatus['category'] = 'indeterminate',
): IssueStatus => ({ id: name, name, category });

const mine = (key: string, extra: Parameters<typeof MockIssue>[0] = {}) =>
  MockIssue({
    key,
    summary: `Summary of ${key}`,
    status: status('In Progress'),
    assigneeId: ME,
    ...extra,
  });

const at = (iso: string, hour: number) => dayStart(iso) + hour * HOUR_MS;

const input = (extra: Partial<HandoverInput> = {}): HandoverInput => ({
  date: THURSDAY,
  calendar,
  me: ME,
  issues: [],
  blocked: [],
  events: [],
  ...extra,
});

describe('handoverAbsence', () => {
  it('is the last working day before a day off', () => {
    expect(handoverAbsence(THURSDAY, calendar)).toEqual({
      start: FRIDAY,
      end: FRIDAY,
      back: MONDAY,
    });
    expect(isDayBeforeDayOff(THURSDAY, calendar)).toBe(true);
  });

  it('is not a day before a plain weekend, nor a day already off', () => {
    expect(handoverAbsence('2026-11-13', calendar)).toBeNull();
    expect(handoverAbsence(FRIDAY, calendar)).toBeNull();
    expect(handoverAbsence('2026-11-18', calendar)).toBeNull();
  });

  it('reaches over a weekend to a Monday off', () => {
    const off = {
      ...calendar,
      daysOff: [{ start: MONDAY, end: '2026-11-24' }],
    };
    expect(handoverAbsence(FRIDAY, off)).toEqual({
      start: MONDAY,
      end: '2026-11-24',
      back: '2026-11-25',
    });
  });
});

describe('planHandover', () => {
  it('names who waits and why, each from a stored fact', () => {
    const events: HandoverEvent[] = [
      {
        issueKey: 'NW-238',
        kind: 'comment',
        at: at('2026-11-16', 10),
        by: { id: ME, name: 'Me' },
      },
      {
        issueKey: 'NW-238',
        kind: 'mention',
        at: at('2026-11-17', 11),
        by: MARA,
      },
      {
        issueKey: 'APP-61',
        kind: 'assigned',
        at: at('2026-11-17', 9),
        by: BOGDAN,
      },
    ];
    const handover = planHandover(
      input({
        issues: [
          mine('NW-233'),
          mine('NW-230'),
          mine('NW-238'),
          mine('APP-61', { status: status('In Review') }),
          mine('NW-221', { blocks: ['NW-226'] }),
        ],
        blocked: [
          MockIssue({
            key: 'NW-226',
            status: status('To Do', 'new'),
            assigneeId: TOM.id,
            assignee: { ...TOM, isMe: false },
          }),
        ],
        events,
        code: new Map([
          [
            'NW-230',
            { releases: [{ name: '2.4.0', date: FRIDAY, released: false }] },
          ],
        ]),
      }),
    );
    expect(
      handover.waiting.map((item) => [
        item.key,
        item.reasons.map((r) => r.kind),
      ]),
    ).toEqual([
      ['NW-221', ['blocks']],
      ['APP-61', ['review']],
      ['NW-238', ['mention']],
      ['NW-230', ['release']],
    ]);
    expect(handover.onlyYou.map((item) => item.key)).toEqual(['NW-233']);
    expect(handover.people.map((p) => p.name)).toEqual([
      'Tom Reyes',
      'Bogdan Pop',
      'Mara Lind',
    ]);
    expect(handoverTagLabel(handover.waiting[0])).toBe(
      'Blocks NW-226 (Tom Reyes)',
    );
    expect(handover.waiting[0].reasons[0].evidence).toEqual({
      text: 'NW-221 blocks NW-226, Tom Reyes’s, still open',
      keys: ['NW-221', 'NW-226'],
      people: ['Tom Reyes'],
    });
    expect(handover.waiting[0].reassignTo).toEqual(TOM);
    expect(handover.waiting[3].reasons[0].label).toBe(
      `In 2.4.0, due ${day(FRIDAY)}`,
    );
    expect(handoverNotice(handover)).toBe(
      `You’re off tomorrow (${day(FRIDAY)}). 3 people are waiting on you.`,
    );
  });

  it('shows nothing on weak evidence', () => {
    const handover = planHandover(
      input({
        issues: [
          // Blocks a done issue, and one the user holds.
          mine('A-1', { blocks: ['A-2', 'A-3'] }),
          // Mentioned before the user's last comment.
          mine('A-4'),
          // In review, but the user took it themself.
          mine('A-5', { status: status('In Review') }),
          // A release after the user is back, and one already out.
          mine('A-6'),
          // Done: no handover.
          mine('A-7', { status: status('Done', 'done'), blocks: ['A-3'] }),
        ],
        blocked: [
          MockIssue({
            key: 'A-2',
            status: status('Done', 'done'),
            assigneeId: TOM.id,
            assignee: { ...TOM, isMe: false },
          }),
          MockIssue({
            key: 'A-3',
            status: status('To Do', 'new'),
            assigneeId: ME,
            assignee: { id: ME, name: 'Me', isMe: true },
          }),
        ],
        events: [
          {
            issueKey: 'A-4',
            kind: 'mention',
            at: at('2026-11-16', 9),
            by: MARA,
          },
          {
            issueKey: 'A-4',
            kind: 'comment',
            at: at('2026-11-17', 9),
            by: { id: ME, name: 'Me' },
          },
          {
            issueKey: 'A-5',
            kind: 'assigned',
            at: at('2026-11-17', 9),
            by: { id: ME, name: 'Me' },
          },
        ],
        code: new Map([
          [
            'A-6',
            {
              releases: [
                { name: '2.5.0', date: MONDAY, released: false },
                { name: '2.3.0', date: FRIDAY, released: true },
              ],
            },
          ],
        ]),
      }),
    );
    expect(handover.waiting).toEqual([]);
    expect(handover.onlyYou.map((item) => item.key)).toEqual([
      'A-1',
      'A-4',
      'A-5',
      'A-6',
    ]);
    expect(handoverNotice(handover)).toBe(
      `You’re off tomorrow (${day(FRIDAY)}). Nobody is waiting on you.`,
    );
  });

  it('with no day off coming: no notice, and a release due within the week still waits', () => {
    const release = (date: string) =>
      planHandover(
        input({
          date: '2026-11-18',
          issues: [mine('A-1')],
          code: new Map([
            ['A-1', { releases: [{ name: '2.4.0', date, released: false }] }],
          ]),
        }),
      );
    const soon = release('2026-11-19');
    expect(soon.absence).toBeNull();
    expect(handoverNotice(soon)).toBeNull();
    expect(soon.waiting[0].reasons[0]).toMatchObject({
      kind: 'release',
      evidence: { text: 'It’s in 2.4.0, due Thu, Nov 19' },
    });
    expect(soon.waiting[0].draft).not.toMatch(/^Off /);
    // Later than a week: no reason.
    expect(release('2026-12-01').waiting).toEqual([]);
  });

  it('says a day off is coming from the calendar alone (My work’s notice)', () => {
    const calendar = {
      workingDays: [1, 2, 3, 4, 5],
      daysOff: [{ start: '2026-11-20', end: '2026-11-20' }],
    };
    expect(dayOffNotice('2026-11-19', calendar)).toMatch(
      /^You’re off tomorrow \(.+\)\.$/,
    );
    expect(dayOffNotice('2026-11-18', calendar)).toBeNull();
  });

  it('gives the same handover for the same input', () => {
    const given = input({ issues: [mine('A-1', { blocks: ['A-2'] })] });
    expect(planHandover(given)).toEqual(planHandover(given));
  });
});

describe('what the handover counts', () => {
  it('counts a mention only from the last two weeks', () => {
    const mention = (iso: string): HandoverEvent => ({
      issueKey: 'NW-1',
      kind: 'mention',
      at: at(iso, 10),
      by: MARA,
    });
    const reasons = (iso: string) =>
      planHandover(input({ issues: [mine('NW-1')], events: [mention(iso)] }))
        .waiting.length;
    expect(reasons('2026-11-10')).toBe(1);
    expect(reasons('2026-10-20')).toBe(0);
  });

  it('says what blocks an issue, for whoever picks it up', () => {
    const [item] = planHandover(
      input({ issues: [mine('NW-1', { blockedBy: ['NW-40'] })] }),
    ).onlyYou;
    expect(item.blockedBy).toEqual(['NW-40']);
    expect(item.draft).toContain('Blocked by NW-40.');
  });
});

describe('handoverDraft', () => {
  const absence = { start: FRIDAY, end: FRIDAY, back: MONDAY };

  it('says only what is known, and leaves a gap for what is left', () => {
    expect(
      handoverDraft(absence, [], {
        branch: 'nw-238-rounding',
        merged: false,
      }),
    ).toBe(
      `Off ${day(FRIDAY)}, back ${day(MONDAY)}. Branch \`nw-238-rounding\`, not merged yet. Left: `,
    );
    expect(handoverDraft(null, [], undefined)).toBe('Left: ');
  });

  it('names who waits', () => {
    const handover = planHandover(
      input({
        issues: [mine('NW-221', { blocks: ['NW-226'] })],
        blocked: [
          MockIssue({
            key: 'NW-226',
            status: status('To Do', 'new'),
            assigneeId: TOM.id,
            assignee: { ...TOM, isMe: false },
          }),
        ],
      }),
    );
    expect(handover.waiting[0].draft).toBe(
      `Off ${day(FRIDAY)}, back ${day(MONDAY)}. Waiting: Tom Reyes (NW-226 is blocked by this). Left: `,
    );
  });
});

describe('handoverMessage', () => {
  it('puts every comment under its issue', () => {
    const comments = [
      { key: 'A-1', body: 'One. ' },
      { key: 'A-2', body: 'Two.' },
    ];
    expect(handoverMessage(comments, new Map([['A-1', 'First']]))).toBe(
      '**A-1 First**\nOne.\n\n**A-2**\nTwo.',
    );
  });

  it('posts the waiting issues by default', () => {
    const handover = planHandover(
      input({
        issues: [mine('A-1'), mine('A-2', { blocks: ['B-1'] })],
        blocked: [
          MockIssue({
            key: 'B-1',
            status: status('To Do', 'new'),
            assigneeId: TOM.id,
            assignee: { ...TOM, isMe: false },
          }),
        ],
      }),
    );
    expect(defaultHandoverComments(handover).map((c) => c.key)).toEqual([
      'A-2',
    ]);
  });
});

describe('blockingNotice', () => {
  it('names the one issue and what it blocks', () => {
    expect(blockingNotice([{ key: 'NW-204', blocks: ['NW-212'] }])).toBe(
      'NW-204 blocks NW-212.',
    );
  });

  it('counts several, and says nothing when none blocks', () => {
    expect(
      blockingNotice([
        { key: 'NW-204', blocks: ['NW-212'] },
        { key: 'NW-118', blocks: ['NW-300', 'NW-301'] },
        { key: 'NW-1', blocks: [] },
      ]),
    ).toBe('2 of your issues block others: NW-204, NW-118.');
    expect(blockingNotice([{ key: 'NW-1' }])).toBeNull();
  });
});
