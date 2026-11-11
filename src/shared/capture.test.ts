import { describe, expect, it } from 'vitest';
import {
  captureSkillIssue,
  captureAttribution,
  captureComment,
  captureContext,
  captureDraft,
  captureItemId,
  captureIdOf,
  captureKeys,
  captureProject,
  captureSummary,
  captureTargets,
  captureTitle,
  captureWho,
  cleanSubject,
  normalizeCaptureText,
  personName,
  readCapture,
  readChatLines,
  readEmailHeaders,
  type Capture,
} from './capture';

const OUTLOOK = `From: Ana Pop <ana.pop@client.example>
Sent: Tuesday, November 4, 2026 10:12 AM
To: Alex Morgan <alex@northwind.example>; Sam Okafor
 <sam@northwind.example>
Subject: RE: [EXT] Fwd: Invoice totals

Hi Alex,

Totals are off by a cent on PAY-12 again.

Ana`;

const TEAMS = `[10:32 AM] Ana Pop: The export fails for PAY-7
[10:34 AM] Sam Okafor
Only on Mondays?
It looked fine on Friday.
[10:35 AM] Ana Pop: Yes, every Monday`;

const SLACK = `Ana Pop  10:32 AM
Can someone look at the rounding?
Sam Okafor  10:40 AM
On it`;

const capture = (over: Partial<Capture> = {}): Capture => ({
  id: 'cap-1',
  text: 'Something happened',
  source: 'other',
  meta: {},
  createdAt: Date.UTC(2026, 10, 4, 12),
  keys: [],
  issueKey: null,
  epicKey: null,
  projectKey: null,
  actions: [],
  ...over,
});

describe('reading a capture', () => {
  it('reads an email copied from Outlook: headers, wrapped To, body', () => {
    const read = readEmailHeaders(OUTLOOK);
    expect(read?.meta).toEqual({
      from: 'Ana Pop <ana.pop@client.example>',
      date: 'Tuesday, November 4, 2026 10:12 AM',
      to: 'Alex Morgan <alex@northwind.example>; Sam Okafor <sam@northwind.example>',
      subject: 'RE: [EXT] Fwd: Invoice totals',
    });
    expect(read?.body.startsWith('Hi Alex,')).toBe(true);
    expect(readCapture(OUTLOOK).source).toBe('email');
  });

  it('needs a sender and one more header to call it an email', () => {
    expect(readEmailHeaders('Subject: hello\n\nbody')).toBeNull();
    expect(readEmailHeaders('From: Ana\nhello')).toBeNull();
  });

  it("reads Teams' copied lines: who, when, and what they said over lines", () => {
    expect(readChatLines(TEAMS)).toEqual([
      { who: 'Ana Pop', at: '10:32 AM', text: 'The export fails for PAY-7' },
      {
        who: 'Sam Okafor',
        at: '10:34 AM',
        text: 'Only on Mondays?\nIt looked fine on Friday.',
      },
      { who: 'Ana Pop', at: '10:35 AM', text: 'Yes, every Monday' },
    ]);
    expect(readCapture(TEAMS)).toMatchObject({
      source: 'chat',
      meta: { speakers: ['Ana Pop', 'Sam Okafor'] },
    });
  });

  it("reads Slack's name-and-time headers", () => {
    expect(readChatLines(SLACK)).toEqual([
      {
        who: 'Ana Pop',
        at: '10:32 AM',
        text: 'Can someone look at the rounding?',
      },
      { who: 'Sam Okafor', at: '10:40 AM', text: 'On it' },
    ]);
  });

  it('calls one sentence with a colon just text', () => {
    expect(readChatLines('Note: call the supplier back')).toEqual([]);
    expect(readCapture('Note: call the supplier back').source).toBe('other');
  });

  it('finds the issue keys it names, once each, not inside longer ids', () => {
    expect(
      captureKeys('PAY-12 and PAY-12, also TNL-RCIP-0072723 and NW-3'),
    ).toEqual(['PAY-12', 'NW-3']);
  });

  it('normalises line ends, trailing spaces and runs of blank lines', () => {
    expect(normalizeCaptureText('a \r\n\r\n\r\n\r\nb c  \n')).toBe('a\n\nb c');
  });
});

describe('what a capture says of itself', () => {
  it('takes its title from the subject, without Re:, Fwd: or tags', () => {
    expect(cleanSubject('RE: [EXT] Fwd: Invoice totals')).toBe(
      'Invoice totals',
    );
    const email = capture({ ...readCapture(OUTLOOK), text: OUTLOOK });
    expect(captureTitle(email)).toBe('Invoice totals');
  });

  it("takes a chat's title from its first message, other text's from its first line", () => {
    expect(captureTitle(capture({ ...readCapture(TEAMS), text: TEAMS }))).toBe(
      'The export fails for PAY-7',
    );
    expect(captureTitle(capture({ text: '\n  First line\nsecond' }))).toBe(
      'First line',
    );
  });

  it('names who wrote it: the sender, or the speakers', () => {
    expect(personName('"Ana Pop" <ana@x.example>')).toBe('Ana Pop');
    expect(personName('ana@x.example')).toBe('ana');
    expect(
      captureWho(capture({ meta: { speakers: ['A', 'B', 'C', 'D'] } })),
    ).toBe('A, B and 2 more');
    expect(captureWho(capture())).toBeNull();
  });

  it('says where from, who and when', () => {
    const email = capture({ ...readCapture(OUTLOOK), text: OUTLOOK });
    expect(captureAttribution(email)).toBe(
      'From Email · Ana Pop · Tuesday, November 4, 2026 10:12 AM',
    );
  });
});

describe('what a capture makes', () => {
  const email = capture({
    ...readCapture(OUTLOOK),
    text: OUTLOOK,
    keys: ['PAY-12'],
  });

  it('comments with who said it and when, then the words quoted, headers left out', () => {
    expect(captureComment(email)).toBe(
      [
        '_From Email · Ana Pop · Tuesday, November 4, 2026 10:12 AM · “Invoice totals”_',
        '',
        '> Hi Alex,',
        '>',
        '> Totals are off by a cent on PAY-12 again.',
        '>',
        '> Ana',
      ].join('\n'),
    );
  });

  it('drafts an issue titled by the subject, the capture quoted as its description', () => {
    expect(captureDraft(email)).toEqual({
      summary: 'Invoice totals',
      description: captureComment(email),
    });
  });

  it('puts a draft in its context’s project, else a named issue’s, else the first followed', () => {
    expect(captureProject(capture({ projectKey: 'OPS' }), ['PAY'])).toBe('OPS');
    expect(captureProject(capture({ keys: ['PAY-12'] }), ['PAY', 'NW'])).toBe(
      'PAY',
    );
    // A key of a project not followed: the followed one.
    expect(captureProject(capture({ keys: ['ZZ-1'] }), ['NW'])).toBe('NW');
    expect(captureProject(capture(), [])).toBeNull();
  });

  it('offers the linked issue first, then those it names', () => {
    expect(
      captureTargets(capture({ issueKey: 'NW-1', keys: ['NW-2', 'NW-1'] })),
    ).toEqual(['NW-1', 'NW-2']);
  });

  it('gives skills its text and context in one shape, and one prompt block', () => {
    const context = captureContext({
      ...email,
      issueKey: 'PAY-12',
      projectKey: 'PAY',
    });
    expect(context).toMatchObject({
      id: 'cap-1',
      source: 'email',
      title: 'Invoice totals',
      who: 'Ana Pop',
      keys: ['PAY-12'],
      issueKey: 'PAY-12',
      projectKey: 'PAY',
    });
    expect(context.prompt.split('\n').slice(0, 7)).toEqual([
      'Source: Email',
      'From: Ana Pop',
      'Date: Tuesday, November 4, 2026 10:12 AM',
      'Subject: RE: [EXT] Fwd: Invoice totals',
      'Issues named: PAY-12',
      'Linked to: PAY-12',
      'Project: PAY',
    ]);
    expect(context.prompt).toContain('---\nHi Alex,');
  });

  it('summarises for lists: excerpt, saved, what was made', () => {
    const summary = captureSummary({
      ...email,
      actions: [
        { kind: 'comment', key: 'PAY-12', at: 1 },
        { kind: 'knowledge', at: 2 },
      ],
    });
    expect(summary).toMatchObject({
      title: 'Invoice totals',
      who: 'Ana Pop',
      saved: true,
      made: ['Commented on PAY-12', 'Saved to knowledge'],
    });
    expect(summary.excerpt.startsWith('Hi Alex, Totals are off')).toBe(true);
  });

  it('names its Inbox item', () => {
    expect(captureItemId('cap-1')).toBe('capture:cap-1');
    expect(captureIdOf('capture:cap-1')).toBe('cap-1');
    expect(captureIdOf('issue:PAY-1')).toBeNull();
  });
});

describe('captureSkillIssue', () => {
  it('is the linked issue, else the only one named, else none', () => {
    expect(captureSkillIssue({ issueKey: 'NW-1', keys: ['NW-2'] })).toBe(
      'NW-1',
    );
    expect(captureSkillIssue({ issueKey: null, keys: ['NW-2'] })).toBe('NW-2');
    expect(
      captureSkillIssue({ issueKey: null, keys: ['NW-2', 'NW-3'] }),
    ).toBeNull();
    expect(captureSkillIssue({ issueKey: null, keys: [] })).toBeNull();
  });
});
