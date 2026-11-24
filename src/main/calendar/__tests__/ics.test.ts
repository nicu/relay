// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { NotAFeedError, outOfOfficeDays } from '../ics';

vi.mock('electron', () => {
  throw new Error('The calendar feed parser needs no Electron.');
});

const NOW = new Date(2026, 10, 24, 12).getTime();
const HOURS = { start: '09:00', end: '18:00' };

/** A feed of these events, with the line breaks a calendar sends. */
const feed = (...events: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Relay//Test//EN',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

let uid = 0;
/** One VEVENT; `fields` are its other lines (`DTSTART;VALUE=DATE:…`). */
const event = (summary: string | null, ...fields: string[]) =>
  [
    'BEGIN:VEVENT',
    `UID:event-${(uid += 1)}@test`,
    'DTSTAMP:20261101T000000Z',
    ...(summary === null ? [] : [`SUMMARY:${summary}`]),
    ...fields,
    'END:VEVENT',
  ].join('\r\n');

const days = (text: string, workingHours = HOURS) =>
  outOfOfficeDays(text, { workingHours, now: NOW });

describe('outOfOfficeDays', () => {
  it('takes an all-day event to the day before its end', () => {
    const text = feed(
      event(
        'Vacation',
        'DTSTART;VALUE=DATE:20261207',
        'DTEND;VALUE=DATE:20261210',
      ),
    );
    expect(days(text)).toEqual([
      { start: '2026-12-07', end: '2026-12-09', title: 'Vacation' },
    ]);
  });

  it('takes an all-day event without an end as its one day', () => {
    const text = feed(event('PTO', 'DTSTART;VALUE=DATE:20261203'));
    expect(days(text)).toEqual([
      { start: '2026-12-03', end: '2026-12-03', title: 'PTO' },
    ]);
  });

  it('knows out of office by its title, as whole words in any case', () => {
    const text = feed(
      event('OOO', 'DTSTART;VALUE=DATE:20261201'),
      event('Out of the office', 'DTSTART;VALUE=DATE:20261202'),
      event('sick day', 'DTSTART;VALUE=DATE:20261203'),
      event('Team lunch', 'DTSTART;VALUE=DATE:20261204'),
      event('Leaver drinks', 'DTSTART;VALUE=DATE:20261205'),
    );
    expect(days(text).map((day) => day.start)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
  });

  it("counts Outlook's out-of-office status whatever the title, and names an untitled one", () => {
    const text = feed(
      event(
        'Conference',
        'DTSTART;VALUE=DATE:20261201',
        'X-MICROSOFT-CDO-BUSYSTATUS:OOF',
      ),
      event(
        null,
        'DTSTART;VALUE=DATE:20261203',
        'X-MICROSOFT-CDO-BUSYSTATUS:OOF',
      ),
      event(
        'Workshop',
        'DTSTART;VALUE=DATE:20261205',
        'X-MICROSOFT-CDO-BUSYSTATUS:BUSY',
      ),
    );
    expect(days(text)).toEqual([
      { start: '2026-12-01', end: '2026-12-01', title: 'Conference' },
      { start: '2026-12-03', end: '2026-12-03', title: 'Out of office' },
    ]);
  });

  it('leaves out a cancelled event', () => {
    const text = feed(
      event('Vacation', 'DTSTART;VALUE=DATE:20261201', 'STATUS:CANCELLED'),
    );
    expect(days(text)).toEqual([]);
  });

  it('counts a timed event only on a day whose working hours it covers', () => {
    const text = feed(
      // Covers 09:00–18:00.
      event('Time off', 'DTSTART:20261201T083000', 'DTEND:20261201T183000'),
      // Only the morning.
      event('Time off', 'DTSTART:20261202T090000', 'DTEND:20261202T120000'),
    );
    expect(days(text)).toEqual([
      { start: '2026-12-01', end: '2026-12-01', title: 'Time off' },
    ]);
  });

  it('takes every day a timed event spans, by the working hours given', () => {
    const text = feed(
      event('Leave', 'DTSTART:20261201T070000', 'DTEND:20261203T130000'),
    );
    expect(days(text)).toEqual([
      { start: '2026-12-01', end: '2026-12-02', title: 'Leave' },
    ]);
    expect(days(text, { start: '08:00', end: '12:00' })).toEqual([
      { start: '2026-12-01', end: '2026-12-03', title: 'Leave' },
    ]);
  });

  it('joins consecutive days under one title, and keeps the first title of a day', () => {
    const text = feed(
      event(
        'Vacation',
        'DTSTART;VALUE=DATE:20261214',
        'DTEND;VALUE=DATE:20261216',
      ),
      event(
        'Holiday',
        'DTSTART;VALUE=DATE:20261215',
        'DTEND;VALUE=DATE:20261218',
      ),
      event('Vacation', 'DTSTART;VALUE=DATE:20261218'),
    );
    expect(days(text)).toEqual([
      { start: '2026-12-14', end: '2026-12-15', title: 'Vacation' },
      { start: '2026-12-16', end: '2026-12-17', title: 'Holiday' },
      { start: '2026-12-18', end: '2026-12-18', title: 'Vacation' },
    ]);
  });

  it('expands a recurring event, with a moved or retitled occurrence as itself', () => {
    const series = [
      'BEGIN:VEVENT',
      'UID:weekly@test',
      'DTSTAMP:20261101T000000Z',
      'SUMMARY:Day off',
      'DTSTART;VALUE=DATE:20261204',
      'RRULE:FREQ=WEEKLY;COUNT=4',
      'END:VEVENT',
    ].join('\r\n');
    const retitled = [
      'BEGIN:VEVENT',
      'UID:weekly@test',
      'DTSTAMP:20261101T000000Z',
      'RECURRENCE-ID;VALUE=DATE:20261211',
      'SUMMARY:Dentist',
      'DTSTART;VALUE=DATE:20261211',
      'END:VEVENT',
    ].join('\r\n');
    const moved = [
      'BEGIN:VEVENT',
      'UID:weekly@test',
      'DTSTAMP:20261101T000000Z',
      'RECURRENCE-ID;VALUE=DATE:20261218',
      'SUMMARY:Day off',
      'DTSTART;VALUE=DATE:20261217',
      'END:VEVENT',
    ].join('\r\n');
    expect(days(feed(series, retitled, moved)).map((day) => day.start)).toEqual(
      ['2026-12-04', '2026-12-17', '2026-12-25'],
    );
  });

  it('reads a year either side of now, no further', () => {
    const text = feed(
      event('Vacation', 'DTSTART;VALUE=DATE:20241201'),
      event('Vacation', 'DTSTART;VALUE=DATE:20260105'),
      event('Vacation', 'DTSTART;VALUE=DATE:20281201'),
    );
    expect(days(text).map((day) => day.start)).toEqual(['2026-01-05']);
  });

  it('stops an endless rule at the end of the window', () => {
    const text = feed(
      event('PTO', 'DTSTART;VALUE=DATE:20261102', 'RRULE:FREQ=MONTHLY'),
    );
    const found = days(text);
    expect(found[0].start).toBe('2026-11-02');
    expect(found.at(-1)?.start).toBe('2027-11-02');
    expect(found).toHaveLength(13);
  });

  it('says an empty calendar has no days off', () => {
    expect(days(feed())).toEqual([]);
  });

  it('refuses what is not a calendar', () => {
    expect(() => days('<html><body>Sign in</body></html>')).toThrow(
      NotAFeedError,
    );
    expect(() =>
      days(['BEGIN:VCARD', 'VERSION:4.0', 'FN:Ana', 'END:VCARD'].join('\r\n')),
    ).toThrow(NotAFeedError);
  });
});
