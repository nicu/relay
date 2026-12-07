import { net } from 'electron';
import { epicList, RULE_SCOPE } from '../../shared/data/queries';
import { topics } from '../../shared/data/topics';
import { listed } from '../../shared/format';
import { FETCH_PHASES, type FetchPhase } from '../../shared/stores';
import { isIssueKey } from '../../shared/issue-key';
import type { AppContext } from '../core/context';
import { cacheRebuilt } from '../db/database';
import type { AttachmentsFeature } from './attachments';
import type { AvatarsFeature } from './avatars';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';
import { errorMessage } from '../../shared/errors';
import { olderInvolvedJql } from '../../shared/involvement';
import { SYNC_DAYS } from '../../shared/settings';
import { searchJqlPage } from '../jira';

/** Per-issue reads (links, development, images) in flight at once. */
const PARALLEL = 4;

type Phase = FetchPhase;

/** What a run couldn't read, in words: "3 issues and 2 images". */
function failureWords(failed: Partial<Record<Phase, number>>) {
  const nouns: Record<Phase, [string, string]> = {
    epics: ['epic', 'epics'],
    details: [
      'issue (see Sync failed at the foot of the sidebar)',
      'issues (see Sync failed at the foot of the sidebar)',
    ],
    links: ['issue’s links', 'issues’ links'],
    images: ['image', 'images'],
    avatars: ['avatar', 'avatars'],
    older: ['older issue', 'older issues'],
  };
  const parts = (Object.keys(failed) as Phase[]).map((phase) => {
    const count = failed[phase] ?? 0;
    return `${count} ${nouns[phase][count === 1 ? 0 : 1]}`;
  });
  return listed(parts);
}

/** A phase as a stopped run's message names it. */
const PHASE_WORDS: Record<Phase, string> = {
  epics: 'epics',
  details: 'issues',
  links: 'links',
  images: 'images',
  avatars: 'avatars',
  older: 'older issues',
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** A Jira user's 48px avatar URL, from a raw issue field. */
function avatarOf(user: unknown): string | undefined {
  if (!isObject(user) || !isObject(user.avatarUrls)) return undefined;
  const url = user.avatarUrls['48x48'];
  return typeof url === 'string' ? url : undefined;
}

/** Runs `work` over `items`, a few at a time, reporting each one done. */
async function each<T>(
  items: T[],
  work: (item: T) => Promise<unknown>,
  onDone: () => void,
  stop: () => boolean,
  onFailed?: () => void,
) {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !stop()) {
      const item = items[next++];
      // One failure (a deleted file, a 403) never stops the rest; it's
      // counted, and the run says so when it ends.
      await work(item).catch((error: unknown) => {
        console.warn('[offline] skipped', item, error);
        onFailed?.();
      });
      onDone();
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

/**
 * Fetch Everything (docs/data-layer.md): makes every listed issue's page
 * work offline, like downloading an offline map. Five phases, each skipping
 * what the cache still answers (a failure too: its Try again is by hand),
 * so running it again is cheap: the sidebar's epics'
 * issue lists (their pages, and those issues join the rest), details and
 * comment threads in bulk, then each issue's links and development, then its image
 * attachments (thumbnail and full file) into the attachment cache, then the
 * avatars of the people on them (assignee, reporter, commenters, you).
 */
export function registerOffline(
  context: AppContext,
  {
    jira,
    data,
    attachments,
    avatars,
  }: {
    jira: JiraService;
    data: IssueData;
    attachments: AttachmentsFeature;
    avatars: AvatarsFeature;
  },
) {
  const { commands, stores, settings } = context;
  stores.define('issues.fetchEverything', {
    running: false,
    phase: 'details',
    done: 0,
    total: 0,
  });

  let cancelled = false;
  const run = async (
    requested?: string[],
    only?: Phase[],
    /** Jira's copy was made again (`cacheRebuilt`): refilling it, so it says so. */
    refill = false,
  ): Promise<number> => {
    const why = refill ? { refill: true as const } : {};
    const client = jira.client();
    if (!client) throw new Error('Not connected to Jira.');
    if (!net.isOnline()) throw new Error('Jira is offline; try again later.');
    const wanted = [
      ...new Set(
        (requested ?? data.issues.listKeys(RULE_SCOPE))
          .map((key) => key.trim().toUpperCase())
          .filter((key) => isIssueKey(key)),
      ),
    ];
    // Cancelled, disconnected, switched account or offline: stop at the
    // next step. Offline, every read would fail at once and count as done.
    cancelled = false;
    let wentOffline = false;
    let limited = false;
    const stop = () => {
      if (!cancelled && !net.isOnline()) wentOffline = true;
      if (!cancelled && client.pause?.until()) limited = true;
      return cancelled || wentOffline || limited || jira.client() !== client;
    };
    // The sidebar's epics (My work's and the site's projects'), unless
    // asked for given issues: each epic's page waits for its whole issue
    // list.
    const epics = requested ? [] : data.issues.epicKeys('assigned', 'epics');
    // Only the phases asked for (⌘K › Fetch Links), in their usual order.
    const phases = FETCH_PHASES.filter(
      (name) => !only?.length || only.includes(name),
    );
    const runs = (name: Phase) => phases.includes(name);
    const chosen = phases.length < FETCH_PHASES.length ? phases : undefined;
    let keys = wanted;
    let phase: Phase = phases[0] ?? 'epics';
    let done = 0;
    let total = 0;
    let finished: Partial<Record<Phase, number>> = {};
    // What each phase couldn't read (issues: also in the sidebar's
    // Sync failed list, with Try again).
    let failed: Partial<Record<Phase, number>> = {};
    const countFailure = (count = 1) => {
      failed = { ...failed, [phase]: (failed[phase] ?? 0) + count };
    };
    const report = () =>
      stores.set('issues.fetchEverything', {
        running: true,
        phase,
        done,
        total,
        phases: chosen,
        finished,
        failed,
        ...why,
      });
    const finish = (stored: number) => {
      // Gone offline part way: say how far it got, here and in a toast.
      const error = wentOffline
        ? `Went offline at ${PHASE_WORDS[phase]} ${done} / ${total}. What was read stays; run it again once back online.`
        : limited
          ? `Jira rate limited it at ${PHASE_WORDS[phase]} ${done} / ${total}. What was read stays; run it again once sync resumes.`
          : undefined;
      stores.set('issues.fetchEverything', {
        running: false,
        phase,
        done,
        total,
        phases: chosen,
        finished,
        failed,
        ...why,
        ...(error ? { error } : {}),
      });
      if (error) {
        void commands.run(
          'app.toast',
          {
            message: `Couldn’t fetch everything for offline: ${error}`,
          },
          null,
        );
      } else if (Object.keys(failed).length > 0) {
        void commands.run(
          'app.toast',
          {
            message: `Couldn’t fetch ${failureWords(failed)} for offline.`,
          },
          null,
        );
      }
      return stored;
    };
    const start = (next: Phase, count: number) => {
      if (next !== phase) finished = { ...finished, [phase]: done };
      phase = next;
      done = 0;
      total = count;
      report();
    };
    try {
      if (runs('epics')) {
        start('epics', epics.length);
        await each(
          epics,
          (key) => data.sync.refresh(topics.list(epicList(key))),
          () => {
            done++;
            report();
          },
          stop,
          () => countFailure(),
        );
        if (stop()) return finish(0);
      }
      // The epics and every issue in them (as last read) join the rest.
      keys = [
        ...new Set([
          ...wanted,
          ...epics.flatMap((key) => [
            key,
            ...data.issues.listKeys([epicList(key)]),
          ]),
        ]),
      ];
      let stored = 0;
      if (runs('details')) {
        start('details', keys.length);
        const held = keys.filter((key) => {
          const details = data.issueDetails.details(key);
          return (
            !!details &&
            data.issues.has(key) &&
            data.sync.holds(details.syncedAt)
          );
        });
        const fresh = new Set(held);
        const due = keys.filter(
          (key) =>
            !fresh.has(key) && !data.sync.failureHolds(topics.issue(key)),
        );
        // What the cache answered is done already.
        const skipped = keys.length - due.length;
        done = skipped;
        report();
        const read = await data.storeDetails(
          due,
          (count) => {
            done = skipped + count;
            report();
          },
          stop,
        );
        stored = held.length + read;
        if (stop()) return finish(stored);
        // Each one Jira wouldn't give is in the sidebar's Sync failed list.
        if (stored < keys.length) countFailure(keys.length - stored);
      }

      if (runs('links')) {
        start('links', keys.length);
        await each(
          keys,
          (key) => data.storeExtras(key),
          () => {
            done++;
            report();
          },
          stop,
          () => countFailure(),
        );
        if (stop()) return finish(stored);
      }

      if (runs('images')) {
        // From the stored details: they hold the attachment lists.
        const images = keys.flatMap((key) =>
          data.issueDetails.attachments(key).map((attachment) => attachment.id),
        );
        start('images', images.length);
        await each(
          images,
          (id) => attachments.cache(id),
          () => {
            done++;
            report();
          },
          stop,
          () => countFailure(),
        );
        if (stop()) return finish(stored);
      }

      if (runs('avatars')) {
        const people = new Set<string>();
        const add = (url: string | undefined) => url && people.add(url);
        add(settings.get('jira.account')?.avatarUrl);
        for (const key of keys) {
          const raw = data.issues.withRaw(key)?.raw;
          const fields =
            isObject(raw) && isObject(raw.fields) ? raw.fields : {};
          add(avatarOf(fields.assignee));
          add(avatarOf(fields.reporter));
          for (const comment of data.issueDetails.comments(key)) {
            add(comment.author?.avatarUrl);
          }
        }
        start('avatars', people.size);
        await each(
          [...people],
          (url) => avatars.cache(url),
          () => {
            done++;
            report();
          },
          stop,
          () => countFailure(),
        );
        if (stop()) return finish(stored);
      }

      // Older issues: the user's done before the sync window, newest first,
      // a page of 100 at a time, each stored with its details and links
      // before the next; where it got is kept, so a stopped run goes on
      // from there. Not for given issues.
      if (runs('older') && !requested) {
        const reached = settings.get('offline.olderBefore');
        start('older', 0);
        if (reached !== 'all') {
          const jql = olderInvolvedJql(SYNC_DAYS, reached);
          const extra = data.extraIssueFields();
          let token: string | undefined;
          do {
            const page = await searchJqlPage(client, jql, token, extra);
            if (stop()) return finish(stored);
            token = page.next;
            const batch = page.rows.map((row) => row.key);
            data.issues.upsertRows(page.rows);
            // More to come: the count grows a page ahead.
            total = done + batch.length + (token ? page.rows.length : 0);
            const due = batch.filter((key) => !data.issueDetails.details(key));
            const before = done;
            stored += await data.storeDetails(
              due,
              (count) => {
                done = before + count;
                report();
              },
              stop,
            );
            if (stop()) return finish(stored);
            await each(
              batch,
              (key) => data.storeExtras(key),
              () => undefined,
              stop,
              () => countFailure(),
            );
            if (stop()) return finish(stored);
            done = before + batch.length;
            report();
            const oldest = page.rows.at(-1)?.updated_at;
            if (oldest !== undefined)
              settings.set('offline.olderBefore', oldest);
          } while (token);
          settings.set('offline.olderBefore', 'all');
        }
      }

      return finish(stored);
    } catch (error) {
      stores.set('issues.fetchEverything', {
        running: false,
        phase,
        done,
        total,
        finished,
        ...why,
        error: errorMessage(error),
      });
      throw error;
    }
  };

  commands.handle('issues.cancelFetchEverything', () => {
    cancelled = true;
  });

  let running: Promise<number> | undefined;
  commands.handle('issues.fetchEverything', (params) => {
    running ??= run(params?.keys, params?.phases).finally(() => {
      running = undefined;
    });
    return running;
  });

  // Jira's copy was made again on open (docs/data-layer.md › Two files): a
  // new version keeps it differently, so it's empty but for the user's own
  // data. Once connected and online, its lists are read, then everything
  // as Fetch Everything does, its progress showing why. Stopped part way
  // (offline, Jira's rate limit, an error), it starts again on the next
  // connection; stopped by the user, it doesn't.
  let refill = cacheRebuilt(context.db);
  const refillNow = async () => {
    if (!refill || running) return;
    if (!jira.client() || !net.isOnline()) return;
    refill = false;
    stores.set('issues.fetchEverything', {
      running: true,
      phase: FETCH_PHASES[0],
      done: 0,
      total: 0,
      refill: true,
    });
    const refilled = (async () => {
      await data.sync.refreshAll();
      return run(undefined, undefined, true);
    })();
    running = refilled.finally(() => {
      running = undefined;
    });
    try {
      await running;
      if (stores.get('issues.fetchEverything').error && !cancelled)
        refill = true;
    } catch (error) {
      refill = !cancelled;
      // Failed before its fetch could say so (reading the lists).
      if (stores.get('issues.fetchEverything').running)
        stores.set('issues.fetchEverything', {
          running: false,
          phase: FETCH_PHASES[0],
          done: 0,
          total: 0,
          refill: true,
          error: errorMessage(error),
        });
    }
  };
  const later = () => void refillNow();
  context.scope.add(data.sync.onOnline(later));
  context.scope.add(
    stores.subscribe((id) => {
      if (id === 'jira.connection') later();
    }),
  );
  setImmediate(later);
}
