import { isApiError, isRateLimitError } from 'jira.js';
import { topics } from '../../../shared/data/topics';
import { isIssueKey } from '../../../shared/issue-key';
import { transaction } from '../../db/database';
import type {
  IssueDetailsRepository,
  IssueDetailsRow,
  IssueExtras,
} from '../../db/issue-details';
import {
  BULK_FETCH_SIZE,
  chunk,
  fetchIssueDetailsBatch,
  fetchIssueDevelopment,
  fetchRemoteLinks,
  isOfflineError,
  type JiraClient,
} from '../../jira';
import { fetchEditScreenRichFields } from '../../jira/fields';
import { countRequests } from '../../jira/requests';
import { DAY } from '../read-cache';
import { errorMessage } from '../../../shared/errors';
import { errorRefs } from '../../errors/log';
import type { ClientSource, TopicDeps } from '../deps';

/** Issue topics due within this long of each other share one bulk fetch. */
const DETAILS_BATCH_DELAY = 30;

const ISSUE_PREFIX = 'issue:';

type Fields = Pick<TopicDeps['site'], 'extraIssueFields' | 'richFieldIds'>;

/** An issue's project and type: what its edit screen depends on. */
type Kind = { projectKey: string; type: string };

/**
 * Issue details (description and whole comment thread) are fetched on
 * demand: when an issue is opened (its `issue:KEY` topic) or for every
 * listed issue by Fetch Everything. Regular list syncs stay light.
 * Topics due together share one `POST /issue/bulkfetch` (100 keys a call).
 */
export function createDetailsQueue(client: ClientSource, site: Fields) {
  type Waiter = {
    resolve: (row: IssueDetailsRow) => void;
    reject: (error: unknown) => void;
  };
  let queued = new Map<string, Waiter[]>();
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    flushTimer = undefined;
    const batch = queued;
    queued = new Map();
    const jira = client();
    const fail = (error: unknown) => {
      for (const waiters of batch.values())
        for (const waiter of waiters) waiter.reject(error);
    };
    if (!jira) return fail(new Error('Not connected to Jira.'));
    countRequests(`issue:* (${batch.size})`, () =>
      fetchIssueDetailsBatch(
        jira,
        [...batch.keys()],
        site.extraIssueFields(),
        site.richFieldIds(),
      ),
    )
      .then((results) => {
        for (const [key, waiters] of batch) {
          const result =
            results.get(key) ?? new Error(`Jira didn’t return ${key}.`);
          for (const waiter of waiters) {
            if (result instanceof Error) waiter.reject(result);
            else waiter.resolve(result);
          }
        }
      })
      .catch(fail);
  };
  return (key: string) =>
    new Promise<IssueDetailsRow>((resolve, reject) => {
      queued.set(key, [...(queued.get(key) ?? []), { resolve, reject }]);
      flushTimer ??= setTimeout(flush, DETAILS_BATCH_DELAY);
    });
}

/**
 * What an issue page shows besides the details: its remote links, the
 * Development panel (only with the issue's id) and, on a site with
 * rich-text fields, which its edit screen has (read once per project and
 * issue type, kept a day). Its moves aren't read here: the Move menu asks
 * for them when it opens (`issues.transitions`). Either may fail without
 * failing the refresh: it's logged, and the stored value stays. The
 * Development panel's source (Jira's internal dev-status API) answers only
 * an API token: with the browser sign-in no OAuth scope opens it, so it
 * isn't asked. Read, failed parts too, they hold as the details do
 * (`extras:KEY`), unless offline or a rate limit was why.
 */
function createExtrasReader({
  settings,
  site,
  online,
  errors,
  cache,
}: Pick<TopicDeps, 'settings' | 'errors' | 'cache'> & {
  site: Fields;
  online: () => boolean;
}) {
  // A part that failed is recorded (not offline or a rate limit, which
  // only pass); the next read of it that works resolves it.
  const part = <T>(
    read: Promise<T>,
    key: string,
    what: string,
    passed: () => void,
  ): Promise<T | undefined> => {
    const ref = errorRefs.issuePart(key, what);
    return read.then(
      (value) => {
        errors.recovered(ref);
        return value;
      },
      (error: unknown) => {
        if (isRateLimitError(error) || isOfflineError(error)) {
          if (isRateLimitError(error) || !online()) passed();
          return undefined;
        }
        errors.record({
          source: 'sync',
          key,
          command: topics.issue(key),
          message: `${key}’s ${what} couldn’t be read: ${errorMessage(error)}`,
          ref,
        });
        return undefined;
      },
    );
  };
  const readDevelopment = (
    client: JiraClient,
    key: string,
    id: string,
    passed: () => void = () => undefined,
  ) =>
    settings.get('jira.auth') === 'oauth'
      ? Promise.resolve(undefined)
      : part(fetchIssueDevelopment(client, id), key, 'development', passed);
  /**
   * Which rich-text fields the edit screen has (its tabs): the same for
   * every issue of a project and type, so asked of one of them a day. An
   * issue whose type isn't known yet (never stored) is asked on its own.
   */
  const readEditScreen = (client: JiraClient, key: string, kind?: Kind) =>
    cache.read(
      kind ? `editScreen:${kind.projectKey}:${kind.type}` : `editScreen:${key}`,
      { window: DAY },
      () => fetchEditScreenRichFields(client, key),
    );
  const readExtras = async (
    client: JiraClient,
    key: string,
    id: string | undefined,
    kind?: Kind,
  ): Promise<{ extras: IssueExtras; holds: boolean }> => {
    let holds = true;
    const passed = () => void (holds = false);
    const [remoteLinks, development, fieldScreen] = await Promise.all([
      part(fetchRemoteLinks(client, key), key, 'remote links', passed),
      id ? readDevelopment(client, key, id, passed) : undefined,
      // Only on a site that has any.
      site.richFieldIds().length > 0
        ? part(readEditScreen(client, key, kind), key, 'edit screen', passed)
        : undefined,
    ]);
    return { extras: { remoteLinks, development, fieldScreen }, holds };
  };
  // Whoever wants one issue's at the same time shares the read.
  const reading = new Map<string, ReturnType<typeof readExtras>>();
  const readOnce = (
    client: JiraClient,
    key: string,
    id: string | undefined,
    kind?: Kind,
  ) => {
    const under = reading.get(key);
    if (under) return under;
    const read = readExtras(client, key, id, kind).finally(() =>
      reading.delete(key),
    );
    reading.set(key, read);
    return read;
  };
  return { readDevelopment, readExtras: readOnce };
}

type IssueTopicDeps = Pick<
  TopicDeps,
  'client' | 'db' | 'issues' | 'settings' | 'site' | 'sync' | 'cache' | 'errors'
> & {
  issueDetails: IssueDetailsRepository;
  /** Tells the user something the sync can't show (an issue out of reach). */
  toast: (message: string) => void;
  online: () => boolean;
};

/**
 * One topic per issue, fetched when a window or MCP reads it, never by the
 * background sweep: it's several requests, and every issue looked at would
 * stay in it. Its query also shows the issue's row and stored activity, so
 * it changes with the lists and the inbox too, and one on show is then read
 * again, from Jira if stale.
 */
export function registerIssueTopics(deps: IssueTopicDeps) {
  const { db, issues, issueDetails, site, sync, cache, toast } = deps;
  const extrasId = (key: string) => `extras:${key}`;
  const extrasHold = (key: string) => cache.holds(extrasId(key));
  /** Refreshed by hand: what's kept of this issue beside its topic goes too. */
  const forgetIssue = (key: string) => {
    cache.forgetPrefix(`transitions:${key}:`);
    cache.forgetPrefix(`asks:${key}:`);
    cache.forget(`issue:${key}`);
    for (const file of issueDetails.attachments(key))
      cache.forgetPrefix(`file:${file.id}:`);
  };
  const queueDetails = createDetailsQueue(deps.client, site);
  const { readDevelopment, readExtras } = createExtrasReader(deps);
  sync.registerFamily(
    ISSUE_PREFIX,
    (topic) => {
      return async (stale, forced) => {
        const client = deps.client();
        const key = topic.slice(ISSUE_PREFIX.length);
        if (!client || !isIssueKey(key)) return;
        // The site's rich-text fields are read with the details.
        await site.loadFields(client);
        if (!site.knownKey(key)) return;
        if (forced) forgetIssue(key);
        const known = issues.byKeys([key]).get(key);
        const knownId = known?.id;
        // Stored in bulk inside the window (Fetch Everything, after a push):
        // only links and development, if due, and the topic is as fresh as
        // that read. A manual refresh reads it all.
        const stored = issueDetails.details(key);
        // (Its row gone, e.g. after Clear data, it's read again whole.)
        if (!forced && knownId && stored && sync.holds(stored.syncedAt)) {
          if (!extrasHold(key)) {
            const { extras, holds } = await readExtras(
              client,
              key,
              knownId,
              known,
            );
            if (stale()) return;
            issueDetails.replaceExtras(key, extras, Date.now());
            if (holds) cache.mark(extrasId(key));
          }
          return stored.syncedAt;
        }
        // In parallel with the details; never rejects.
        const reading = readExtras(client, key, knownId, known);
        let row;
        try {
          row = await queueDetails(key);
        } catch (error) {
          // Gone from Jira, or out of reach: the stored copy stays as last
          // stored until the user removes it; say why it didn't update.
          if (
            isApiError(error) &&
            error.status === 404 &&
            issues.entries('searched', [key]).length > 0
          ) {
            toast(`${key} isn’t in Jira any more, or you can’t see it`);
          }
          throw error;
        }
        const { extras, holds } = await reading;
        // Not stored before: the details brought the id development needs.
        if (!knownId && row.issue)
          extras.development = await readDevelopment(client, key, row.issue.id);
        if (stale()) return;
        transaction(db, () => {
          const now = Date.now();
          issueDetails.replace(row, now);
          issueDetails.replaceExtras(key, extras, now);
          // Read on its own (its page, a panel), the issue is stored even when
          // no synced list has it (an open tab after Clear data). It joins no
          // list: the tabs list takes open and recent ones in (data/tabs.ts).
          if (row.issue) issues.upsertRows([row.issue]);
        });
        if (holds) cache.mark(extrasId(key));
      };
    },
    { warm: false },
  );

  // Fetch Everything (features/offline.ts) drives these: every listed
  // issue's details in bulk, then each one's links and development.
  const storeDetails = async (
    keys: string[],
    onProgress: (done: number) => void,
    stop: () => boolean,
    onFailed?: (key: string, error: Error) => void,
  ): Promise<number> => {
    const client = deps.client();
    if (!client) throw new Error('Not connected to Jira.');
    let done = 0;
    let stored = 0;
    await countRequests('issues.fetchEverything', async () => {
      for (const batch of chunk(keys, BULK_FETCH_SIZE)) {
        if (stop()) return;
        const results = await fetchIssueDetailsBatch(
          client,
          batch,
          site.extraIssueFields(),
          site.richFieldIds(),
        );
        // Disconnected or switched account meanwhile: write nothing.
        if (deps.client() !== client) return;
        const rows = [...results.values()].filter(
          (row): row is IssueDetailsRow => !(row instanceof Error),
        );
        // A key Jira wouldn't give is listed as the issue's failed read,
        // as its own refresh's would be; one read now clears an earlier one.
        for (const [key, result] of results) {
          if (result instanceof Error) {
            sync.recordFailure(topics.issue(key), result);
            onFailed?.(key, result);
          } else {
            sync.recordSuccess(topics.issue(key));
          }
        }
        // Rows refresh in place; one not stored (an open tab whose row was
        // cleared) is stored, as when it's read on its own.
        const fetched = rows.flatMap((row) => (row.issue ? [row.issue] : []));
        const known = issues.byKeys(fetched.map((r) => r.key));
        transaction(db, () => {
          issueDetails.replaceMany(rows, Date.now());
          issues.refreshRows(fetched.filter((r) => known.has(r.key)));
          issues.upsertRows(fetched.filter((r) => !known.has(r.key)));
        });
        stored += rows.length;
        done += batch.length;
        onProgress(done);
      }
    });
    return stored;
  };

  const storeExtras = async (
    key: string,
    { force = false }: { force?: boolean } = {},
  ) => {
    const client = deps.client();
    if (!client) return;
    if (force) forgetIssue(key);
    else if (extrasHold(key)) return;
    const issue = issues.byKeys([key]).get(key);
    const { extras, holds } = await readExtras(client, key, issue?.id, issue);
    if (deps.client() !== client) return;
    issueDetails.replaceExtras(key, extras, Date.now());
    if (holds) cache.mark(extrasId(key));
  };

  return { storeDetails, storeExtras };
}
