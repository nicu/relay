// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withFeedDaysOff } from '../../../shared/calendar';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { createScope } from '../../account/scope';
import { CommandBus } from '../../core/commands';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import type { SecretName, Secrets } from '../../secrets';
import { fakeErrors } from '../../../test/errors';
import { registerCalendarFeed, workPreferences } from '../calendar-feed';

// The command bus and stores reach for windows; the feed itself needs none.
vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: () => null },
  webContents: { getAllWebContents: () => [] },
}));

const NOW = new Date(2026, 10, 24, 12);

const FEED = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:one@test',
  'DTSTAMP:20261101T000000Z',
  'SUMMARY:Vacation',
  'DTSTART;VALUE=DATE:20261207',
  'DTEND;VALUE=DATE:20261209',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const VACATION = { start: '2026-12-07', end: '2026-12-08', title: 'Vacation' };

/** What `fetch` answers: a body and status, or a failure to connect. */
type Answer = { status?: number; body?: string } | 'unreachable';

function setUp({
  url = null,
  saved,
  answer = { body: FEED },
}: {
  url?: string | null;
  saved?: unknown;
  answer?: Answer;
} = {}) {
  const fetched: string[] = [];
  const reply = { answer };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL | string) => {
      fetched.push(String(input));
      if (reply.answer === 'unreachable') throw new TypeError('fetch failed');
      return new Response(reply.answer.body ?? '', {
        status: reply.answer.status ?? 200,
      });
    }),
  );
  const kept = new Map<SecretName, string>(
    url === null ? [] : [['calendar.feedUrl', url]],
  );
  const secrets: Secrets = {
    get: (name) => kept.get(name) ?? null,
    set: (name, value) => void kept.set(name, value),
    delete: (name) => void kept.delete(name),
  };
  const stored = new Map<string, unknown>(
    saved === undefined ? [] : [['calendar.feed', saved]],
  );
  const commands = new CommandBus();
  const stores = new StoreHub();
  stores.define('app.preferences', DEFAULT_PREFERENCES);
  const scope = createScope();
  registerCalendarFeed({
    commands,
    stores,
    secrets,
    scope,
    errors: fakeErrors(),
    settings: {
      get: (key: string) => stored.get(key),
      set: (key: string, value: unknown) => void stored.set(key, value),
    },
  } as unknown as AppContext);
  const feed = () => stores.get('calendar.feed');
  /** Waits for the read registering started. */
  const settled = () => commands.run('calendar.refreshFeed', undefined, null);
  return {
    commands,
    stores,
    feed,
    fetched,
    stored,
    kept,
    reply,
    settled,
    scope,
  };
}

describe('the calendar feed', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reads nothing without a URL', async () => {
    const { feed, fetched, settled } = setUp();
    await settled();
    expect(fetched).toEqual([]);
    expect(feed()).toMatchObject({ connected: false, daysOff: [] });
  });

  it('reads the feed at startup, keeps its days and adds them to the days off', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    const { feed, stored, stores, settled } = setUp({
      url: 'https://calendar.example/private.ics',
    });
    await settled();
    expect(feed()).toMatchObject({
      connected: true,
      reading: false,
      error: null,
      daysOff: [VACATION],
      readAt: NOW.getTime(),
    });
    expect(stored.get('calendar.feed')).toEqual({
      daysOff: [VACATION],
      readAt: NOW.getTime(),
    });
    expect(workPreferences(stores).daysOff).toEqual(
      withFeedDaysOff(DEFAULT_PREFERENCES, [VACATION]).daysOff,
    );
  });

  it('starts from the days kept at the last read, offline too', () => {
    const { feed } = setUp({
      url: 'https://calendar.example/private.ics',
      saved: { daysOff: [VACATION], readAt: 5 },
      answer: 'unreachable',
    });
    expect(feed()).toMatchObject({ daysOff: [VACATION], readAt: 5 });
  });

  it('reads webcal:// over https', async () => {
    const { fetched, settled } = setUp({
      url: 'webcal://calendar.example/private.ics',
    });
    await settled();
    expect(fetched.at(-1)).toBe('https://calendar.example/private.ics');
  });

  it('refuses a URL that is not http(s), without fetching', async () => {
    const { feed, fetched, settled } = setUp({ url: 'file:///etc/passwd' });
    await settled();
    expect(fetched).toEqual([]);
    expect(feed().error).toBe('That isn’t a web address.');
  });

  it('says why a read failed and keeps the days read before', async () => {
    const { feed, reply, settled } = setUp({
      url: 'https://calendar.example/private.ics',
    });
    await settled();

    reply.answer = 'unreachable';
    await settled();
    expect(feed()).toMatchObject({
      error: 'Can’t reach calendar.example.',
      daysOff: [VACATION],
      reading: false,
    });

    reply.answer = { status: 404 };
    await settled();
    expect(feed().error).toBe(
      'The calendar refused the link. Copy it again from your calendar.',
    );

    reply.answer = { status: 500 };
    await settled();
    expect(feed().error).toBe('The calendar answered 500.');

    reply.answer = { body: '<html>Sign in</html>' };
    await settled();
    expect(feed().error).toBe('That link isn’t a calendar feed (iCal / ICS).');
    expect(feed().daysOff).toEqual([VACATION]);
  });

  it('keeps nothing from a read the account closed during', async () => {
    const { feed, stored, scope, settled } = setUp({
      url: 'https://calendar.example/private.ics',
      answer: 'unreachable',
    });
    await settled();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        scope.close();
        return new Response(FEED);
      }),
    );
    await settled();
    expect(stored.has('calendar.feed')).toBe(false);
    expect(feed().daysOff).toEqual([]);
  });

  it('stores a new URL and reads it; an empty one forgets the feed', async () => {
    const { commands, feed, kept, stored, settled } = setUp();
    await settled();

    await commands.run(
      'calendar.setFeedUrl',
      { url: '  https://calendar.example/private.ics ' },
      null,
    );
    expect(kept.get('calendar.feedUrl')).toBe(
      'https://calendar.example/private.ics',
    );
    expect(feed()).toMatchObject({ connected: true, daysOff: [VACATION] });

    await commands.run('calendar.setFeedUrl', { url: null }, null);
    expect(kept.has('calendar.feedUrl')).toBe(false);
    expect(feed()).toMatchObject({ connected: false, daysOff: [] });
    expect(stored.get('calendar.feed')).toEqual({ daysOff: [], readAt: 0 });
  });

  it('reads again when the working hours change, not on other preferences', async () => {
    const { stores, fetched, settled } = setUp({
      url: 'https://calendar.example/private.ics',
    });
    await settled();
    const before = fetched.length;

    stores.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      seed: '#123456',
    });
    await settled();
    expect(fetched.length).toBe(before + 1);

    stores.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      workingHours: { start: '08:00', end: '16:00' },
    });
    await settled();
    expect(fetched.length).toBe(before + 3);
  });
});
