import { draftKey, draftNumber, isLocalIssueKey } from '../../shared/new-issue';
import { app, net, powerMonitor } from 'electron';
import { isApiError } from 'jira.js';
import type { Issue } from '../../shared/data/models';
import { epicList } from '../../shared/data/queries';
import { inKnownProject, isIssueKey } from '../../shared/issue-key';
import { issueUrl } from '../../shared/jira-connection';
import { keepWindow } from '../../shared/settings';
import { TOAST_MS } from '../../shared/undo';
import { topics, type Topic } from '../../shared/data/topics';
import {
  BUILT_IN_DISPLAY,
  displayFor,
  normalizeDisplay,
  type IssueDisplayState,
} from '../../shared/issue-display';
import type { AppContext } from '../core/context';
import { transaction } from '../db/database';
import {
  createIssueDetailsRepository,
  type IssueDetailsRepository,
  type IssueExtras,
} from '../db/issue-details';
import {
  createIssueLinkRepository,
  type IssueLinkRepository,
} from '../db/issue-links';
import { createIssueRepository, type IssueRepository } from '../db/issues';
import { createPeopleRepository, type PersonRow } from '../db/people';
import { createSearchRepository, type SearchRepository } from '../db/search';
import {
  createSyncStateRepository,
  type SyncStateRepository,
} from '../db/sync-state';
import {
  createWorklogRepository,
  type WorklogRepository,
} from '../db/worklogs';
import type { IssueDetailsRow } from '../db/issue-details';
import {
  BULK_FETCH_SIZE,
  chunk,
  fetchAssignedIssues,
  fetchCustomFields,
  fetchEpicChildren,
  fetchTriage,
  fetchProjectEpics,
  fetchIssueDetailsBatch,
  fetchIssueDevelopment,
  fetchRemoteLinks,
  fetchWeekWorklogs,
  findSprintField,
  findStartDateField,
  findStoryPointsFields,
  findTestStepsField,
  isOfflineError,
  jqlSyntaxError,
  lookupIssueKey,
  searchJiraText,
  searchJql,
  type JiraClient,
  type SiteField,
} from '../jira';
import { countRequests } from '../jira/requests';
import { fetchEditScreenRichFields, findRichTextFields } from '../jira/fields';
import type { RichTextField } from '../../shared/rich-fields';
import { fetchTransitions } from '../jira/transitions';
import { fetchPriorities, type PriorityRef } from '../jira/issue-edits';
import { fetchLinkTypes } from '../jira/issue-links';
import type { IssueLinkType } from '../../shared/data/models';
import { fetchProjects } from '../jira/projects';
import { fetchIssueTypes } from '../jira/issue-create';
import { fetchOpenSprints, openSprints, type SprintRef } from '../jira/sprints';
import { fetchOpenVersions, type VersionRef } from '../jira/issue-edits';
import { FRESH_FOR, SyncEngine } from '../sync/engine';
import type { JiraService } from './jira-connection';

/** Looked-up issues: keeps at most this many issues (each for the keep window after it was last opened). */
const SEARCHED_CAP = 200;
/** The lists and views that show an issue's own fields. */
const ISSUE_ROW_TOPICS: Topic[] = [
  topics.list('assigned'),
  topics.list('involved'),
  topics.list('mentioned'),
  topics.list('jql'),
  topics.list('searched'),
  topics.list('drafts'),
  topics.list('triage'),
  topics.list('epics'),
  topics.inbox(),
];

/** After a wake, give the network a moment before syncing. */
const WAKE_DELAY = 5_000;
/** How long the project list is used before it's read again. */
const PROJECTS_FRESH_FOR = 7 * 24 * 60 * 60_000;
/** `issues.jqlSearch`: results per search by default, and at most. */
const JQL_LIMIT = 50;
const JQL_MAX = 200;
/** The `jql` list keeps this many results across searches, newest first. */
const JQL_KEEP = 500;
const JQL_OFFLINE = 'Jira is offline; use search_issues for the local cache.';
/** `issues.textSearch`: results per search by default, and at most. */
const TEXT_LIMIT = 8;
const TEXT_MAX = 50;
const TEXT_OFFLINE = 'Jira is offline; only stored issues can be searched.';
/** Issue topics due within this long of each other share one bulk fetch. */
const DETAILS_BATCH_DELAY = 30;

/** The local data and its sync, for features built on top (the inbox). */
export interface IssueData {
  issues: IssueRepository;
  /** Full-text search over stored issues (the `searchIssues` query). */
  search: SearchRepository;
  /**
   * Descriptions, comment threads, remote links and development, per issue
   * (topic `issue:KEY`).
   */
  issueDetails: IssueDetailsRepository;
  /** Links the user added to issues in the app (local only). */
  issueLinks: IssueLinkRepository;
  worklogs: WorklogRepository;
  syncState: SyncStateRepository;
  sync: SyncEngine;
  /**
   * The testing instructions field: the one chosen in Settings, else the
   * site's "Test steps" custom field once looked up.
   */
  testStepsField(): string | null;
  /** The site's sprint custom field, once looked up. */
  sprintField(): string | null;
  /** The site's story points custom fields, once looked up. */
  storyPointFields(): string[];
  /** The site's "Start date" custom field, once looked up. */
  startDateField(): string | null;
  /** The Jira site's address (`https://…atlassian.net`), when connected. */
  siteUrl(): string | null;
  /**
   * Custom fields issue searches request so they land in `raw` (test steps,
   * sprint), once the site's fields are looked up.
   */
  extraIssueFields(): string[];
  /** Looks up the site's custom fields, once per connection. */
  loadFields(): Promise<void>;
  /** The signed-in user's account id. */
  me(): string | null;
  /** The site's custom fields, once looked up (empty until then). */
  customFields(): SiteField[];
  /**
   * The site's rich-text (Paragraph) custom fields, once looked up: read
   * with each issue's details, shown as tabs next to its description.
   */
  richTextFields(): RichTextField[];
  /** Someone the app has seen, by account id: their name and avatar. */
  person(id: string): PersonRow | null;
  /** The site's priorities, as last looked up (kept for offline). */
  priorities(): PriorityRef[];
  /** The site's issue link types, as last looked up (kept for offline). */
  linkTypes(): IssueLinkType[];
  /** A project's open sprints, as last looked up and on stored issues. */
  sprints(projectKey: string): SprintRef[];
  /** A project's unreleased versions as last looked up, and those on stored issues. */
  versions(projectKey: string): VersionRef[];
  /** What a custom field is called in the list of changes ("Points"). */
  fieldName(id: string): string | null;
  /**
   * The story points field an issue uses: one its payload has, else the
   * site's first; null until the site's fields are looked up.
   */
  pointsField(key: string): string | null;
  /**
   * Stores these issues' details (bulk fetch, 100 a call), reporting how many
   * were done after each call, until `stop`; returns how many were stored.
   */
  storeDetails(
    keys: string[],
    onProgress: (done: number) => void,
    stop: () => boolean,
  ): Promise<number>;
  /** Stores an issue's remote links and development, unless read lately. */
  storeExtras(key: string, options?: { force?: boolean }): Promise<void>;
  /**
   * Keeps the issue lists of these epics only (open and recent tabs, the
   * page shown, the sidebar's); the others go, with the issues no other
   * list holds.
   */
  keepEpicLists(keys: readonly string[]): void;
}

/**
 * Issues and worklogs: the local tables, their sync with Jira, and the
 * `issue.*` / `issues.*` commands. main.ts routes the data IPC to them.
 */
export function registerIssues(
  context: AppContext,
  jira: JiraService,
): IssueData {
  const { commands, stores, settings, db } = context;
  const issues = createIssueRepository(db);
  const issueDetails = createIssueDetailsRepository(db);
  const issueLinks = createIssueLinkRepository(db);
  const search = createSearchRepository(db, {
    me: () => settings.get('jira.account') ?? null,
    richTextFields: () => richTextFields(),
    now: () => Date.now(),
  });
  const worklogs = createWorklogRepository(db);
  const syncState = createSyncStateRepository(db);
  const sync = new SyncEngine(syncState, isOfflineError);
  // Issue search reads every stored issue, description and comment: the
  // lists bring issues in, opening one its details, Inbox new comments.
  sync.relate((topic) =>
    topic.startsWith('list:') ||
    topic.startsWith('issue:') ||
    topic === topics.inbox()
      ? [topics.search()]
      : [],
  );
  // Opening an issue refreshes its own row, which lists and Inbox show.
  sync.relate((topic) => (topic.startsWith('issue:') ? ISSUE_ROW_TOPICS : []));

  // Looked-up issues: the keep window after each issue was last opened, at most 200.
  const keptSince = (now: number) =>
    now - keepWindow(stores.get('app.preferences'));
  issues.expire('searched', keptSince(Date.now()), SEARCHED_CAP);

  const toast = (message: string) => {
    // Its own id space, far from the undo feature's counter.
    const id = Date.now();
    stores.set('app.toast', { id, message });
    setTimeout(() => {
      if (stores.get('app.toast')?.id === id) stores.set('app.toast', null);
    }, TOAST_MS);
  };

  // The site's custom fields: kept (`jira.fields`) so points, sprint and
  // start date work offline from the start, and read again once per run.
  // Settings shows their names (the testing instructions picker), so
  // it hears when they arrive, whichever sync looked them up.
  let siteFields: SiteField[] | undefined = settings.get('jira.fields');
  let fieldsRead = false;
  let loadingFields: Promise<void> | undefined;
  // The project keys are checked against: read at sign-in, then when a
  // week old or on Refresh Everything; a failure keeps the stored ones.
  stores.define('jira.projects', settings.get('jira.projects')?.keys ?? []);
  stores.define(
    'jira.projectList',
    settings.get('jira.projects')?.projects ?? null,
  );
  let loadingProjects: Promise<void> | undefined;
  const loadProjects = (client: JiraClient, { force = false } = {}) => {
    const kept = settings.get('jira.projects');
    if (
      !force &&
      kept?.projects &&
      Date.now() - kept.readAt < PROJECTS_FRESH_FOR
    )
      return Promise.resolve();
    loadingProjects ??= fetchProjects(client)
      .then((projects) => {
        const keys = projects.map((project) => project.key);
        settings.set('jira.projects', { keys, readAt: Date.now(), projects });
        stores.set('jira.projects', keys);
        stores.set('jira.projectList', projects);
      })
      .catch((error: unknown) => {
        if (!isOfflineError(error))
          console.warn('[jira] projects not read', error);
      })
      .finally(() => {
        loadingProjects = undefined;
      });
    return loadingProjects;
  };
  // Disconnecting forgets the site's setup; the next connection reads it again.
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    if ((value as { status: string }).status !== 'start') return;
    siteFields = undefined;
    fieldsRead = false;
    stores.set('jira.projects', []);
    stores.set('jira.projectList', null);
    stores.set('jira.siteFields', siteFieldsShown());
  });
  const loadFields = (client: JiraClient) => {
    if (fieldsRead) return Promise.resolve();
    loadingFields ??= Promise.all([
      fetchCustomFields(client),
      // The priority menu's choices, kept for offline; a failure keeps the
      // stored ones.
      fetchPriorities(client)
        .then((list) => settings.set('jira.priorities', list))
        .catch((error: unknown) => {
          if (!isOfflineError(error))
            console.warn('[jira] priorities not read', error);
        }),
      // The link menu's choices, likewise.
      fetchLinkTypes(client)
        .then((list) => settings.set('jira.linkTypes', list))
        .catch((error: unknown) => {
          if (!isOfflineError(error))
            console.warn('[jira] link types not read', error);
        }),
      loadProjects(client),
    ])
      .then(([fields]) => {
        siteFields = fields;
        fieldsRead = true;
        settings.set('jira.fields', fields);
        stores.set('jira.siteFields', siteFieldsShown());
        sync.changed([topics.settings()]);
      })
      .catch(() => undefined)
      .finally(() => {
        loadingFields = undefined;
      });
    return loadingFields;
  };
  // A key-shaped word (`UVX-0750749` in a member's id) is asked of Jira only
  // when its project exists, or the issue is stored; with no project list
  // yet, the pattern alone decides.
  const knownKey = (key: string) =>
    issues.byKeys([key]).has(key) ||
    inKnownProject(key, stores.get('jira.projects'));
  const testStepsField = () =>
    stores.get('app.preferences').testField ??
    (siteFields ? findTestStepsField(siteFields) : null);
  const sprintField = () => (siteFields ? findSprintField(siteFields) : null);
  const storyPointFields = () =>
    siteFields ? findStoryPointsFields(siteFields) : [];
  const startDateField = () =>
    siteFields ? findStartDateField(siteFields) : null;
  const richTextFields = () =>
    siteFields ? findRichTextFields(siteFields) : [];
  // What the menus offer: the fields the site has, whenever they're read.
  const siteFieldsShown = () => ({
    points: storyPointFields().length > 0,
    startDate: startDateField() !== null,
  });
  stores.define('jira.siteFields', siteFieldsShown());
  const richFieldIds = () => richTextFields().map((field) => field.id);
  const extraIssueFields = () => [
    ...[testStepsField(), sprintField(), startDateField()].filter(
      (field): field is string => field !== null,
    ),
    ...storyPointFields(),
  ];

  const assigned = topics.list('assigned');
  sync.register(assigned, async (stale) => {
    const client = jira.client();
    if (!client) return;
    await loadFields(client);
    const rows = await fetchAssignedIssues(
      client,
      stores.get('app.preferences').keepDays,
      extraIssueFields(),
    );
    if (stale()) return;
    // My work is part of the involved set, whichever list syncs first.
    transaction(db, () => {
      issues.replaceList('assigned', rows);
      issues.addToList('involved', rows);
    });
    // The engine announces `assigned` itself; the involved list changed too.
    sync.changed([topics.list('involved')]);
  });

  // Triage: open issues in the followed projects, unassigned and in no
  // epic (docs/plans/projects.md), read again when the projects change.
  const triage = topics.list('triage');
  sync.register(triage, async (stale) => {
    const client = jira.client();
    if (!client) return;
    await loadFields(client);
    const rows = await fetchTriage(
      client,
      stores.get('projects.followed'),
      extraIssueFields(),
    );
    if (stale()) return;
    issues.replaceList('triage', rows);
  });
  // The sidebar's epics: every open epic of the followed projects, read
  // again when the projects change, as Triage is.
  const projectEpics = topics.list('epics');
  sync.register(projectEpics, async (stale) => {
    const client = jira.client();
    if (!client) return;
    await loadFields(client);
    const rows = await fetchProjectEpics(
      client,
      stores.get('projects.followed'),
      extraIssueFields(),
    );
    if (stale()) return;
    issues.replaceList('epics', rows);
  });
  // Other lists' syncs refresh rows they show.
  sync.relate((topic) =>
    (topic.startsWith('list:') && topic !== triage && topic !== projectEpics) ||
    topic === topics.inbox()
      ? [triage, projectEpics]
      : [],
  );
  stores.subscribe((id) => {
    if (id !== 'projects.followed') return;
    void sync.refresh(triage, { force: true });
    void sync.refresh(projectEpics, { force: true });
  });

  // The Settings modal's live values; the fields picker needs the site's
  // fields. They live in memory only, so the topic is never fresh at launch,
  // and a lookup that failed leaves it stale for the next read to retry.
  syncState.forget(topics.settings());
  sync.register(topics.settings(), async () => {
    const client = jira.client();
    if (!client) return;
    await loadFields(client);
    if (!siteFields) throw new Error('Couldn’t read the site’s fields.');
  });

  // One topic per week of the user's worklogs, fetched when a window reads it.
  // Its cursor lets the next sync read only what changed (jira/worklogs.ts).
  const WEEK_PREFIX = 'worklogs:';
  sync.registerFamily(WEEK_PREFIX, (topic) => async (stale) => {
    const client = jira.client();
    const account = settings.get('jira.account');
    const week = topic.slice(WEEK_PREFIX.length);
    if (!client || !account || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return;
    const cursor = Number(syncState.cursor(topic));
    const previous =
      syncState.get(topic).lastSyncedAt && cursor > 0
        ? { since: cursor, rows: worklogs.weekRows(week) }
        : undefined;
    const result = await fetchWeekWorklogs(client, account.id, week, previous);
    if (stale()) return;
    worklogs.replaceWeek(week, result.rows);
    syncState.setCursor(topic, String(result.cursor));
  });

  // Issue details (description and whole comment thread) are fetched on
  // demand: when an issue is opened (its `issue:KEY` topic) or for every
  // listed issue by Fetch Everything. Regular list syncs stay light.
  // Topics due together share one `POST /issue/bulkfetch` (100 keys a call).
  type Waiter = {
    resolve: (row: IssueDetailsRow) => void;
    reject: (error: unknown) => void;
  };
  let queued = new Map<string, Waiter[]>();
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const flushDetails = () => {
    flushTimer = undefined;
    const batch = queued;
    queued = new Map();
    const client = jira.client();
    const fail = (error: unknown) => {
      for (const waiters of batch.values())
        for (const waiter of waiters) waiter.reject(error);
    };
    if (!client) return fail(new Error('Not connected to Jira.'));
    countRequests(`issue:* (${batch.size})`, () =>
      fetchIssueDetailsBatch(
        client,
        [...batch.keys()],
        extraIssueFields(),
        richFieldIds(),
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
  const queueDetails = (key: string) =>
    new Promise<IssueDetailsRow>((resolve, reject) => {
      queued.set(key, [...(queued.get(key) ?? []), { resolve, reject }]);
      flushTimer ??= setTimeout(flushDetails, DETAILS_BATCH_DELAY);
    });

  // What an issue page shows besides the details: its remote links and the
  // Development panel (only with the issue's id). Either may fail without
  // failing the refresh: it's logged, and the stored value stays. The
  // Development panel's source (Jira's internal dev-status API) answers only
  // an API token: with the browser sign-in no OAuth scope opens it, so it
  // isn't asked.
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
        richFieldIds().length > 0
          ? fetchEditScreenRichFields(client, key).catch((error: unknown) => {
              console.warn(`[jira] ${key}: edit screen not read`, error);
              return undefined;
            })
          : undefined,
      ]);
    return { remoteLinks, development, transitions, fieldScreen };
  };

  // One topic per issue, fetched when a window or MCP reads it and kept warm
  // in the background sweep after that. Its query also shows the issue's row
  // and stored activity, so it changes with the lists and the inbox too.
  const ISSUE_PREFIX = 'issue:';
  const detailTopics = new Set<Topic>();
  sync.registerFamily(ISSUE_PREFIX, (topic) => {
    detailTopics.add(topic);
    return async (stale) => {
      const client = jira.client();
      const key = topic.slice(ISSUE_PREFIX.length);
      if (!client || !isIssueKey(key)) return;
      // The site's rich-text fields are read with the details.
      await loadFields(client);
      if (!knownKey(key)) return;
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
        // list: the tabs list takes open and recent ones in (features/tabs).
        if (row.issue) issues.upsertRows([row.issue]);
      });
    };
  });
  sync.relate((topic) =>
    topic.startsWith('list:') || topic === topics.inbox()
      ? [...detailTopics]
      : [],
  );

  // One topic per epic (`list:epic:KEY`): all its issues, whoever they're
  // assigned to, fetched when its page reads it and kept warm after that.
  // Its query sums the issues' rows (status, points) and development, so it
  // changes when one of its issues is read, and with list syncs (which
  // refresh rows in bulk). Only epics whose list is stored count.
  const EPIC_PREFIX = `list:${epicList('')}`;
  const epicTopics = new Set<Topic>();
  sync.registerFamily(EPIC_PREFIX, (topic) => {
    epicTopics.add(topic);
    return async (stale) => {
      const client = jira.client();
      const key = topic.slice(EPIC_PREFIX.length);
      if (!client || !isIssueKey(key)) return;
      await loadFields(client);
      if (!knownKey(key)) return;
      const rows = await fetchEpicChildren(client, key, extraIssueFields());
      if (stale()) return;
      issues.replaceList(epicList(key), rows);
    };
  });
  sync.relate((topic) => {
    if (topic.startsWith('issue:')) {
      return issues
        .listsHolding(topic.slice('issue:'.length), epicList(''))
        .map((list) => topics.list(list));
    }
    return (topic.startsWith('list:') && !topic.startsWith(EPIC_PREFIX)) ||
      topic === topics.inbox()
      ? [...epicTopics]
      : [];
  });
  // The children's rows show in My work and Inbox too.
  sync.relate((topic) =>
    topic.startsWith(EPIC_PREFIX) ? ISSUE_ROW_TOPICS : [],
  );

  const keepEpicLists = (keys: readonly string[]) => {
    const kept = new Set(keys.map(epicList));
    const gone = issues
      .listNames(epicList(''))
      .filter((list) => !kept.has(list));
    for (const list of gone) {
      issues.dropList(list);
      // Opened again later, it's fetched anew rather than counted fresh.
      syncState.forget(topics.list(list));
      epicTopics.delete(topics.list(list));
    }
    if (gone.length > 0) sync.changed(gone.map((list) => topics.list(list)));
  };

  // Fetch Everything (features/offline.ts) drives these: every listed
  // issue's details in bulk, then each one's links and development.
  const storeDetails = async (
    keys: string[],
    onProgress: (done: number) => void,
    stop: () => boolean,
  ): Promise<number> => {
    const client = jira.client();
    if (!client) throw new Error('Not connected to Jira.');
    let done = 0;
    let stored = 0;
    await countRequests('issues.fetchEverything', async () => {
      for (const batch of chunk(keys, BULK_FETCH_SIZE)) {
        if (stop()) return;
        const results = await fetchIssueDetailsBatch(
          client,
          batch,
          extraIssueFields(),
          richFieldIds(),
        );
        // Disconnected or switched account meanwhile: write nothing.
        if (jira.client() !== client) return;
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

  const storeExtras = async (key: string, { force = false } = {}) => {
    const client = jira.client();
    if (!client) return;
    const read = issueDetails.developmentSyncedAt(key);
    if (!force && read !== null && Date.now() - read < FRESH_FOR) return;
    const id = issues.byKeys([key]).get(key)?.id;
    const extras = await readExtras(client, key, id);
    if (jira.client() !== client) return;
    issueDetails.replaceExtras(key, extras, Date.now());
    sync.changed([topics.issue(key)]);
  };

  // JQL straight against Jira: online only. The results are stored as the
  // `jql` list (newest searches first, up to JQL_KEEP, so get_issue can still
  // answer for earlier results) and answered from SQLite.
  commands.handle(
    'issues.jqlSearch',
    async ({ jql, limit }): Promise<Issue[]> => {
      const client = jira.client();
      if (!client) throw new Error('Not connected to Jira.');
      if (!net.isOnline()) throw new Error(JQL_OFFLINE);
      const max = Math.min(
        JQL_MAX,
        Math.max(1, Math.floor(limit ?? JQL_LIMIT) || JQL_LIMIT),
      );
      await loadFields(client);
      let rows;
      try {
        rows = await searchJql(client, jql, max, extraIssueFields());
      } catch (error) {
        if (isOfflineError(error)) throw new Error(JQL_OFFLINE);
        const syntax = jqlSyntaxError(error);
        if (syntax) {
          throw new Error(
            `Jira didn't run that JQL: ${syntax} Check the query's syntax and field names.`,
          );
        }
        throw error;
      }
      issues.prependToList('jql', rows, JQL_KEEP);
      sync.changed([topics.list('jql')]);
      const found = issues.byKeys(rows.map((row) => row.key));
      return rows.flatMap((row) => found.get(row.key) ?? []);
    },
  );

  // Free text straight against Jira (⌘P): online only. The results' rows are
  // stored (so opening one shows it at once) but join no list; the next list
  // change prunes those no list has taken in.
  commands.handle(
    'issues.textSearch',
    async ({ text, limit }): Promise<Issue[]> => {
      const client = jira.client();
      if (!client) throw new Error('Not connected to Jira.');
      if (!net.isOnline()) throw new Error(TEXT_OFFLINE);
      const max = Math.min(
        TEXT_MAX,
        Math.max(1, Math.floor(limit ?? TEXT_LIMIT) || TEXT_LIMIT),
      );
      await loadFields(client);
      let rows;
      try {
        rows = await searchJiraText(client, text, max, extraIssueFields());
      } catch (error) {
        if (isOfflineError(error)) throw new Error(TEXT_OFFLINE);
        // Jira refuses some text outright (only reserved words, a lone
        // wildcard): nothing matches.
        if (jqlSyntaxError(error) !== null) return [];
        throw error;
      }
      const keys = rows.map((row) => row.key);
      const known = issues.byKeys(keys).size > 0;
      issues.upsertRows(rows);
      // Rows lists already show were refreshed; new ones are searchable.
      sync.changed(
        known ? [...ISSUE_ROW_TOPICS, topics.search()] : [topics.search()],
      );
      const found = issues.byKeys(keys);
      return keys.flatMap((key) => found.get(key) ?? []);
    },
  );

  // The priority menu's choices: kept, else read now (none were read at
  // connect, or that failed).
  commands.handle('issues.priorities', async () => {
    const kept = settings.get('jira.priorities') ?? [];
    const client = jira.client();
    if (kept.length > 0 || !client || !net.isOnline()) return kept;
    try {
      const list = await fetchPriorities(client);
      settings.set('jira.priorities', list);
      return list;
    } catch (error) {
      if (!isOfflineError(error))
        console.warn('[jira] priorities not read', error);
      return kept;
    }
  });

  // A draft's or new issue's read that failed (asked of Jira before such
  // keys were left alone) can never succeed: forgotten.
  for (const topic of sync.failed()) {
    if (
      topic.startsWith('issue:') &&
      isLocalIssueKey(topic.slice('issue:'.length))
    ) {
      sync.dismiss(topic);
    }
  }

  // Draft keys: D-1, D-2…, each number used once (past the drafts there
  // are, should the setting be lost).
  commands.handle('issues.newDraftKey', () => {
    const highest = Math.max(
      0,
      ...issues.list('drafts').map((issue) => draftNumber(issue.key)),
    );
    const next = Math.max(settings.get('drafts.next') ?? 1, highest + 1);
    settings.set('drafts.next', next + 1);
    return draftKey(next);
  });

  // The New issue form's choices. Issue types come from Jira when it's
  // reachable (kept per project for offline), else the kept ones, else
  // those seen on stored issues.
  commands.handle('issues.createOptions', async (params) => {
    const projects = issues.projectKeys();
    const projectKey = params?.projectKey ?? projects[0] ?? null;
    if (!projectKey) return { projects, projectKey, types: [], epics: [] };
    const kept = settings.get('jira.issueTypes') ?? {};
    let types: { id: string; name: string }[] =
      kept[projectKey]?.filter((type) => !type.subtask) ?? [];
    const client = jira.client();
    if (client && net.isOnline()) {
      try {
        const fetched = await fetchIssueTypes(client, projectKey);
        settings.set('jira.issueTypes', { ...kept, [projectKey]: fetched });
        types = fetched.filter((type) => !type.subtask);
      } catch (error) {
        if (!isOfflineError(error)) console.warn('[jira] issue types', error);
      }
    }
    if (types.length === 0) types = issues.typesOf(projectKey);
    return {
      projects: projects.includes(projectKey)
        ? projects
        : [projectKey, ...projects],
      projectKey,
      types: types.map(({ id, name }) => ({ id, name })),
      epics: issues.epicsOf(projectKey),
    };
  });

  // The sprint menu's choices: a project's open sprints as last looked up
  // (kept for offline), and those its stored issues are in.
  const sprintsOf = (projectKey: string): SprintRef[] => {
    const field = sprintField();
    const kept = settings.get('jira.sprints')?.[projectKey] ?? [];
    return openSprints([
      ...kept.map((sprint) => ({
        id: sprint.sprintId,
        name: sprint.name,
        state: sprint.state,
      })),
      ...(field ? issues.itemsOf(projectKey, field) : []),
    ]);
  };
  const refreshSprints = async (projectKey: string) => {
    const client = jira.client();
    const field = sprintField();
    if (!client || !field || !net.isOnline()) return;
    try {
      const fetched = await fetchOpenSprints(client, projectKey, field);
      settings.set('jira.sprints', {
        ...settings.get('jira.sprints'),
        [projectKey]: fetched,
      });
    } catch (error) {
      if (!isOfflineError(error)) console.warn('[jira] sprints', error);
    }
  };
  // Looked up from Jira when there are none kept yet; else the kept ones
  // answer at once and the lookup refreshes them for next time.
  commands.handle('issues.sprintChoices', async ({ key }) => {
    const issue = issues.byKeys([key]).get(key);
    if (!issue) return { sprints: [] };
    if (settings.get('jira.sprints')?.[issue.projectKey])
      void refreshSprints(issue.projectKey);
    else await refreshSprints(issue.projectKey);
    return {
      sprints: sprintsOf(issue.projectKey).flatMap((sprint) =>
        sprint.sprintId === null
          ? []
          : [
              {
                id: sprint.sprintId,
                name: sprint.name,
                active: sprint.state === 'active',
              },
            ],
      ),
    };
  });

  // The fix versions menu's choices: a project's unreleased versions as
  // last looked up (kept for offline), then any its stored issues have.
  const versionsOf = (projectKey: string): VersionRef[] => {
    const kept = settings.get('jira.versions')?.[projectKey] ?? [];
    const seen = new Set(kept.map((v) => v.versionId));
    const stored = issues.itemsOf(projectKey, 'fixVersions').flatMap((item) => {
      const version = item as { id?: string; name?: string };
      if (!version.id || seen.has(version.id)) return [];
      seen.add(version.id);
      return [{ versionId: version.id, name: version.name ?? version.id }];
    });
    return [...kept, ...stored];
  };
  const refreshVersions = async (projectKey: string) => {
    const client = jira.client();
    if (!client || !net.isOnline()) return;
    try {
      const fetched = await fetchOpenVersions(client, projectKey);
      settings.set('jira.versions', {
        ...settings.get('jira.versions'),
        [projectKey]: fetched,
      });
    } catch (error) {
      if (!isOfflineError(error)) console.warn('[jira] versions', error);
    }
  };
  // Like the sprints: looked up when none are kept, else refreshed behind.
  commands.handle('issues.versionChoices', async ({ key }) => {
    const issue = issues.byKeys([key]).get(key);
    if (!issue) return { versions: [] };
    if (settings.get('jira.versions')?.[issue.projectKey])
      void refreshVersions(issue.projectKey);
    else await refreshVersions(issue.projectKey);
    return {
      versions: versionsOf(issue.projectKey).map((v) => ({
        id: v.versionId,
        name: v.name,
      })),
    };
  });

  // People to `@` mention: those the app holds first (offline too), then
  // Jira's user search; people (not apps), each once.
  const people = createPeopleRepository(db);
  commands.handle('people.search', async ({ query, limit = 8 }) => {
    const found = people.search(query, limit);
    const client = jira.client();
    if (found.length >= limit || !query.trim() || !client || !net.isOnline())
      return found;
    try {
      const users = (await client.userSearch.findUsers({
        query,
        maxResults: limit,
      })) as {
        accountId?: string;
        accountType?: string;
        displayName?: string;
        active?: boolean;
        avatarUrls?: Record<string, string>;
      }[];
      const seen = new Set(found.map((person) => person.id));
      for (const user of users) {
        if (!user.accountId || seen.has(user.accountId)) continue;
        if (user.accountType && user.accountType !== 'atlassian') continue;
        if (user.active === false) continue;
        found.push({
          id: user.accountId,
          name: user.displayName ?? user.accountId,
          avatarUrl: user.avatarUrls?.['48x48'],
        });
        seen.add(user.accountId);
      }
    } catch (error) {
      if (!isOfflineError(error)) console.warn('[jira] user search', error);
    }
    return found.slice(0, limit);
  });

  commands.handle('issues.lookup', async ({ key: typed }) => {
    const client = jira.client();
    if (!client) throw new Error('Not connected to Jira.');
    if (!net.isOnline()) throw new Error('Jira is offline.');
    const key = typed.trim().toUpperCase();
    await loadFields(client);
    let row;
    try {
      row = await lookupIssueKey(client, key, extraIssueFields());
    } catch (error) {
      if (isOfflineError(error)) throw new Error('Jira is offline.');
      throw error;
    }
    if (!row) return { found: false, key };
    const now = Date.now();
    issues.addAt('searched', row, now);
    issues.expire('searched', keptSince(now), SEARCHED_CAP);
    sync.changed([topics.list('searched')]);
    return { found: true, key: row.key };
  });

  commands.handle('issues.refresh', async () => {
    const client = jira.client();
    await Promise.all([
      sync.refreshAll({ force: true }),
      client && loadProjects(client, { force: true }),
    ]);
  });

  // What failed to sync (the title bar's list): again now, or let go.
  commands.handle('sync.retry', ({ topic }) =>
    sync.refresh(topic, { force: true }),
  );
  commands.handle('sync.retryFailed', async () => {
    await Promise.all(
      sync.failed().map((topic) => sync.refresh(topic, { force: true })),
    );
  });
  commands.handle('sync.dismiss', ({ topic }) => sync.dismiss(topic));

  // One issue, now, however fresh its stored copy is.
  commands.handle('issue.refresh', async ({ key }) => {
    // A draft or a new issue isn't Jira's yet: nothing to read.
    if (isLocalIssueKey(key)) return false;
    if (!net.isOnline()) throw new Error('Jira is offline; try again later.');
    const stored = await storeDetails(
      [key],
      () => undefined,
      () => false,
    );
    if (stored === 0) return false;
    await storeExtras(key, { force: true });
    return true;
  });

  // Display options: a default plus per-view overrides, kept in settings.
  const stored = settings.get('issues.display');
  stores.define('issues.display', {
    defaults: normalizeDisplay(stored?.defaults ?? BUILT_IN_DISPLAY),
    views: Object.fromEntries(
      Object.entries(stored?.views ?? {}).map(([view, display]) => [
        view,
        normalizeDisplay(display),
      ]),
    ),
  });
  const saveDisplay = (state: IssueDisplayState) => {
    settings.set('issues.display', state);
    stores.set('issues.display', state);
  };

  commands.handle('issues.setDisplay', ({ view, change, toggleStatus }) => {
    // Merged here, against the current state, so quick successive changes
    // from any window never overwrite each other.
    const state = stores.get('issues.display');
    const current = { ...displayFor(state, view), ...change };
    if (toggleStatus) {
      const name = toggleStatus.trim().toLowerCase();
      current.hiddenStatuses = current.hiddenStatuses.includes(name)
        ? current.hiddenStatuses.filter((hidden) => hidden !== name)
        : [...current.hiddenStatuses, name];
    }
    const display = normalizeDisplay(current);
    saveDisplay({ ...state, views: { ...state.views, [view]: display } });
  });

  commands.handle('issues.resetDisplay', ({ view }) => {
    const state = stores.get('issues.display');
    const { [view]: _removed, ...views } = state.views;
    saveDisplay({ ...state, views });
  });

  commands.handle('issues.setDefaultDisplay', ({ view }) => {
    const state = stores.get('issues.display');
    const { [view]: current, ...views } = state.views;
    saveDisplay({ defaults: current ?? displayFor(state, view), views });
  });

  commands.handle('issue.openInBrowser', async ({ key, commentId }) => {
    const site = settings.get('jira.site');
    if (!site) return;
    await commands.run('app.openExternal', {
      url: issueUrl(site.url, key, commentId),
    });
  });
  commands.handle('issue.copyKey', async ({ key }) => {
    await commands.run('app.copyText', { text: key });
  });
  commands.handle('issue.copyLink', async ({ key, commentId }) => {
    const site = settings.get('jira.site');
    if (!site) return;
    await commands.run('app.copyText', {
      text: issueUrl(site.url, key, commentId),
    });
  });

  // Sync on (re)connect.
  let connected = stores.get('jira.connection').status === 'connected';
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    const now = (value as { status: string }).status === 'connected';
    if (now && !connected) void sync.refreshAll({ force: true });
    connected = now;
  });

  const refreshIfConnected = () => {
    if (connected) void sync.refreshAll();
  };
  app.on('browser-window-focus', refreshIfConnected);
  // Back online: whatever went stale meanwhile (topics read offline are).
  sync.onOnline(refreshIfConnected);
  commands.handle('app.wentOnline', () => sync.wentOnline());

  // Background refresh, every Settings → "Sync every" minutes.
  let every = stores.get('app.preferences').syncEveryMinutes;
  let interval = setInterval(refreshIfConnected, every * 60_000);
  powerMonitor.on('resume', () => {
    if (stores.get('app.preferences').syncOnWake) {
      setTimeout(refreshIfConnected, WAKE_DELAY);
    }
  });
  let chosenField = stores.get('app.preferences').testField;
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const prefs = stores.get('app.preferences');
    if (prefs.syncEveryMinutes !== every) {
      every = prefs.syncEveryMinutes;
      clearInterval(interval);
      interval = setInterval(refreshIfConnected, every * 60_000);
    }
    // Another field: fetch issues again so they carry it.
    if (prefs.testField !== chosenField) {
      chosenField = prefs.testField;
      if (connected) {
        void sync.refresh(assigned, { force: true });
        void sync.refresh(topics.inbox(), { force: true });
      }
    }
  });

  return {
    issues,
    search,
    issueDetails,
    issueLinks,
    worklogs,
    syncState,
    sync,
    testStepsField,
    sprintField,
    storyPointFields,
    startDateField,
    siteUrl: () => settings.get('jira.site')?.url ?? null,
    extraIssueFields,
    loadFields: async () => {
      const client = jira.client();
      if (client) await loadFields(client);
    },
    me: () => settings.get('jira.account')?.id ?? null,
    customFields: () => siteFields ?? [],
    richTextFields,
    person: (id) => people.byId(id),
    priorities: () => settings.get('jira.priorities') ?? [],
    linkTypes: () => settings.get('jira.linkTypes') ?? [],
    sprints: sprintsOf,
    versions: versionsOf,
    fieldName: (id) =>
      id === startDateField()
        ? 'Start date'
        : storyPointFields().includes(id)
          ? 'Points'
          : id === sprintField()
            ? 'Sprint'
            : (siteFields?.find((field) => field.id === id)?.name ?? null),
    pointsField: (key) => {
      const candidates = storyPointFields();
      const raw = issues.withRaw(key)?.raw as
        | { fields?: Record<string, unknown> }
        | undefined;
      return (
        candidates.find((field) => raw?.fields && field in raw.fields) ??
        candidates[0] ??
        null
      );
    },
    storeDetails,
    storeExtras,
    keepEpicLists,
  };
}
