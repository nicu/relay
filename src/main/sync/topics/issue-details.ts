import { isApiError } from 'jira.js';
import { topics, type Topic } from '../../../shared/data/topics';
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
  type JiraClient,
} from '../../jira';
import { fetchEditScreenRichFields } from '../../jira/fields';
import { countRequests } from '../../jira/requests';
import { fetchTransitions } from '../../jira/transitions';
import type { ClientSource, TopicDeps } from '../deps';
import { FRESH_FOR } from '../engine';

/** Issue topics due within this long of each other share one bulk fetch. */
const DETAILS_BATCH_DELAY = 30;

const ISSUE_PREFIX = 'issue:';

type Fields = Pick<TopicDeps['site'], 'extraIssueFields' | 'richFieldIds'>;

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
            results.get(key) ?? new Error(`Jira didn't return ${key}.`);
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
 * What an issue page shows besides the details: its remote links and the
 * Development panel (only with the issue's id). Either may fail without
 * failing the refresh: it's logged, and the stored value stays. The
 * Development panel's source (Jira's internal dev-status API) answers only
 * an API token: with the browser sign-in no OAuth scope opens it, so it
 * isn't asked.
 */
function createExtrasReader({
  settings,
  site,
}: Pick<TopicDeps, 'settings'> & { site: Fields }) {
  const readDevelopment = (client: JiraClient, key: string, id: string) =>
    settings.get('jira.auth') === 'oauth'
      ? Promise.resolve(undefined)
      : fetchIssueDevelopment(client, id).catch((error: unknown) => {
          console.warn(`[jira] ${key}: development not read`, error);
          return undefined;
        });
  const readExtras = async (
    client: JiraClient,
    key: string,
    id: string | undefined,
  ): Promise<IssueExtras> => {
    const [remoteLinks, development, transitions, fieldScreen] =
      await Promise.all([
        fetchRemoteLinks(client, key).catch((error: unknown) => {
          console.warn(`[jira] ${key}: remote links not read`, error);
          return undefined;
        }),
        id ? readDevelopment(client, key, id) : undefined,
        fetchTransitions(client, key).catch((error: unknown) => {
          console.warn(`[jira] ${key}: transitions not read`, error);
          return undefined;
        }),
        // Which rich-text fields its edit screen has (its tabs); only on a
        // site that has any.
        site.richFieldIds().length > 0
          ? fetchEditScreenRichFields(client, key).catch((error: unknown) => {
              console.warn(`[jira] ${key}: edit screen not read`, error);
              return undefined;
            })
          : undefined,
      ]);
    return { remoteLinks, development, transitions, fieldScreen };
  };
  return { readDevelopment, readExtras };
}

type IssueTopicDeps = Pick<
  TopicDeps,
  'client' | 'db' | 'issues' | 'settings' | 'site' | 'sync'
> & {
  issueDetails: IssueDetailsRepository;
  /** Tells the user something the sync can't show (an issue out of reach). */
  toast: (message: string) => void;
};

/**
 * One topic per issue, fetched when a window or MCP reads it and kept warm
 * in the background sweep after that. Its query also shows the issue's row
 * and stored activity, so it changes with the lists and the inbox too.
 */
export function registerIssueTopics(deps: IssueTopicDeps) {
  const { db, issues, issueDetails, site, sync, toast } = deps;
  const queueDetails = createDetailsQueue(deps.client, site);
  const { readDevelopment, readExtras } = createExtrasReader(deps);
  const detailTopics = new Set<Topic>();

  sync.registerFamily(ISSUE_PREFIX, (topic) => {
    detailTopics.add(topic);
    return async (stale) => {
      const client = deps.client();
      const key = topic.slice(ISSUE_PREFIX.length);
      if (!client || !isIssueKey(key)) return;
      // The site's rich-text fields are read with the details.
      await site.loadFields(client);
      if (!site.knownKey(key)) return;
      const knownId = issues.byKeys([key]).get(key)?.id;
      // Fetched moments ago by Fetch Everything's first phase: only links
      // and development, if never read.
      const stored = issueDetails.details(key);
      // (Its row gone, e.g. after Clear data, it's read again whole.)
      if (knownId && stored && Date.now() - stored.syncedAt < FRESH_FOR) {
        if (issueDetails.developmentSyncedAt(key) !== null) return;
        const extras = await readExtras(client, key, knownId);
        if (!stale()) issueDetails.replaceExtras(key, extras, Date.now());
        return;
      }
      // In parallel with the details; never rejects.
      const reading = readExtras(client, key, knownId);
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
      const extras = await reading;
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
    };
  });

  // Fetch Everything (features/offline.ts) drives these: every listed
  // issue's details in bulk, then each one's links and development.
  const storeDetails = async (
    keys: string[],
    onProgress: (done: number) => void,
    stop: () => boolean,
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
            console.warn(`[fetch] ${key} could not be read`, result.message);
            sync.recordFailure(topics.issue(key), result);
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
        sync.changed(rows.map((row) => topics.issue(row.key)));
        done += batch.length;
        onProgress(done);
      }
    });
    return stored;
  };

  /**
   * `announce`: told of the issue's topic once stored; by default
   * `sync.changed` at once (Fetch Everything gathers them into batches).
   */
  const storeExtras = async (
    key: string,
    {
      force = false,
      announce = (topic: Topic) => sync.changed([topic]),
    }: { force?: boolean; announce?: (topic: Topic) => void } = {},
  ) => {
    const client = deps.client();
    if (!client) return;
    const read = issueDetails.developmentSyncedAt(key);
    if (!force && read !== null && Date.now() - read < FRESH_FOR) return;
    const id = issues.byKeys([key]).get(key)?.id;
    const extras = await readExtras(client, key, id);
    if (deps.client() !== client) return;
    issueDetails.replaceExtras(key, extras, Date.now());
    announce(topics.issue(key));
  };

  return { detailTopics, storeDetails, storeExtras };
}
