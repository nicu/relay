import {
  NO_CALENDAR_FEED,
  withFeedDaysOff,
  type CalendarFeed,
} from '../../shared/calendar';
import { errorMessage } from '../../shared/errors';
import type { Preferences } from '../../shared/settings';
import { NotAFeedError, outOfOfficeDays } from '../calendar/ics';
import type { AppContext } from '../core/context';
import type { StoreHub } from '../core/stores';

/** How often the feed is read again while the app runs. */
const REFRESH_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20_000;

/**
 * The preferences every reader of working days should get: the days off
 * with the calendar feed's added (`withFeedDaysOff`).
 */
export const workPreferences = (stores: StoreHub): Preferences =>
  withFeedDaysOff(
    stores.get('app.preferences'),
    stores.get('calendar.feed').daysOff,
  );

/** `webcal://` is the same feed over https; anything else but http(s) is refused. */
function feedUrl(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value.replace(/^webcals?:\/\//i, 'https://'));
  } catch {
    return null;
  }
  return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
}

/**
 * The calendar feed (docs/settings.md › Days off): its private URL in the
 * keychain, read at startup, hourly, when the URL or working hours change,
 * and on `calendar.refreshFeed`. The out-of-office days found go to store
 * `calendar.feed` and are kept, so they hold offline and across launches.
 */
export function registerCalendarFeed(context: AppContext) {
  const { commands, stores, settings, secrets } = context;
  const saved = settings.get('calendar.feed');
  stores.define('calendar.feed', {
    ...NO_CALENDAR_FEED,
    connected: secrets.get('calendar.feedUrl') !== null,
    readAt: saved?.readAt || null,
    daysOff: saved?.daysOff ?? [],
  });
  const update = (change: Partial<CalendarFeed>) =>
    stores.set('calendar.feed', { ...stores.get('calendar.feed'), ...change });

  let reading: Promise<void> | null = null;
  const read = async () => {
    const stored = secrets.get('calendar.feedUrl');
    if (stored === null) return;
    const url = feedUrl(stored);
    if (!url) {
      update({ error: 'That isn’t a web address.' });
      return;
    }
    update({ reading: true });
    try {
      let response: Response;
      try {
        response = await fetch(url, {
          headers: { Accept: 'text/calendar' },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
      } catch {
        if (context.scope.closed) return;
        update({ error: `Can’t reach ${url.host}.` });
        return;
      }
      // The account closed (a switch) while it downloaded: nothing to keep.
      if (context.scope.closed) return;
      if (!response.ok) {
        update({
          error:
            response.status === 404 || response.status === 401
              ? 'The calendar refused the link. Copy it again from your calendar.'
              : `The calendar answered ${response.status}.`,
        });
        return;
      }
      const text = await response.text();
      if (context.scope.closed) return;
      // The URL may have changed or gone while the feed downloaded.
      if (secrets.get('calendar.feedUrl') !== stored) return;
      const daysOff = outOfOfficeDays(text, {
        workingHours: stores.get('app.preferences').workingHours,
      });
      const readAt = Date.now();
      settings.set('calendar.feed', { daysOff, readAt });
      update({ daysOff, readAt, error: null });
    } catch (error) {
      if (context.scope.closed) return;
      update({
        error:
          error instanceof NotAFeedError
            ? 'That link isn’t a calendar feed (iCal / ICS).'
            : 'The calendar feed couldn’t be read.',
      });
      if (!(error instanceof NotAFeedError)) {
        // Never the feed's address: its path is often its secret.
        context.errors.record({
          source: 'sync',
          command: 'calendar.refreshFeed',
          message: `The calendar feed couldn’t be read: ${errorMessage(error)}`,
        });
      }
    } finally {
      if (!context.scope.closed) update({ reading: false });
    }
  };
  /** One read at a time; a request during one waits for it to end. */
  const refresh = async () => {
    while (reading) await reading;
    reading = read().finally(() => {
      reading = null;
    });
    await reading;
  };

  commands.handle('calendar.setFeedUrl', async ({ url }) => {
    const value = typeof url === 'string' ? url.trim() : '';
    if (value) {
      secrets.set('calendar.feedUrl', value);
      update({ connected: true, error: null });
      await refresh();
    } else {
      secrets.delete('calendar.feedUrl');
      settings.set('calendar.feed', { daysOff: [], readAt: 0 });
      update({ ...NO_CALENDAR_FEED });
    }
  });

  commands.handle('calendar.refreshFeed', () => refresh());

  // Working hours decide which timed events cover a day.
  let hours = JSON.stringify(stores.get('app.preferences').workingHours);
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = JSON.stringify(stores.get('app.preferences').workingHours);
    if (next === hours) return;
    hours = next;
    void refresh();
  });

  void refresh();
  context.scope.interval(() => void refresh(), REFRESH_MS).unref();
}
