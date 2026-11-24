import type { IssueLinkType } from '../../shared/data/models';
import { isLocalIssueKey } from '../../shared/new-issue';
import type { RichTextField } from '../../shared/rich-fields';
import { TOAST_MS } from '../../shared/undo';
import type { Database } from '../db/database';
import {
  createIssueDetailsRepository,
  type IssueDetailsRepository,
} from '../db/issue-details';
import {
  createIssueLinkRepository,
  type IssueLinkRepository,
} from '../db/issue-links';
import { createIssueRepository, type IssueRepository } from '../db/issues';
import { createPeopleRepository, type PersonRow } from '../db/people';
import {
  createMentionRepository,
  type MentionRepository,
} from '../db/mentions';
import { createSearchRepository, type SearchRepository } from '../db/search';
import type { Settings } from '../db/settings';
import {
  createSyncStateRepository,
  type SyncStateRepository,
} from '../db/sync-state';
import {
  createWorklogRepository,
  type WorklogRepository,
} from '../db/worklogs';
import { isOfflineError, type SiteField } from '../jira';
import type { PriorityRef, VersionRef } from '../jira/issue-edits';
import type { SprintRef } from '../jira/sprints';
import type { Topic } from '../../shared/data/topics';
import type { ErrorRecorder } from '../errors/log';
import type { ClientSource, Stores, TopicDeps } from '../sync/deps';
import { SyncEngine, type SyncHost } from '../sync/engine';
import { createReadCache, type ReadCache } from '../sync/read-cache';
import { relateTopics } from '../sync/relations';
import { createSiteData, type SiteData } from '../sync/site-data';
import { registerEpicTopics } from '../sync/topics/epics';
import { registerStatusHistoryTopics } from '../sync/topics/status-history';
import {
  createStatusHistoryRepository,
  type StatusHistoryRepository,
} from '../db/status-history';
import { registerProjectTopics } from '../sync/topics/project-lists';
import { registerReleaseListTopics } from '../sync/topics/release-lists';
import { PROJECT_PAGE } from '../../shared/pages';
import { registerIssueTopics } from '../sync/topics/issue-details';
import { registerListTopics } from '../sync/topics/lists';
import { registerReleaseTopic, registerSiteTopic } from '../sync/topics/site';
import { registerWorklogTopics } from '../sync/topics/worklogs';
import { createIssueReads, type IssueReads } from './issue-reads';
import type { IssueRow } from '../db/issues';

/** The local data and its sync, for features built on top (the inbox). */
export interface IssueData {
  issues: IssueRepository;
  /** Full-text search over stored issues (the `searchIssues` query). */
  search: SearchRepository;
  /** Backlinks: the stored places naming each issue's key (`issueMentions`). */
  mentions: MentionRepository;
  /**
   * Descriptions, comment threads, remote links and development, per issue
   * (topic `issue:KEY`).
   */
  issueDetails: IssueDetailsRepository;
  /** Links the user added to issues in the app (local only). */
  issueLinks: IssueLinkRepository;
  worklogs: WorklogRepository;
  /** Issues' status changes from Jira's changelogs (the burn-up's status line). */
  statusHistory: StatusHistoryRepository;
  syncState: SyncStateRepository;
  sync: SyncEngine;
  /** What's asked of Jira beside the topics, by the same cache rule. */
  cache: ReadCache;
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
  /** Everyone the app has seen, the most often seen first. */
  people(): PersonRow[];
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
    onFailed?: (key: string, error: Error) => void,
  ): Promise<number>;
  /**
   * Stores an issue's remote links and development, unless read lately, and
   * tells `announce` (by default `sync.changed`) of its topic.
   */
  storeExtras(
    key: string,
    options?: { force?: boolean; announce?: (topic: Topic) => void },
  ): Promise<void>;
  /**
   * Keeps the issue lists of these epics only (open and recent tabs, the
   * page shown, the sidebar's); the others go, with the issues no other
   * list holds.
   */
  keepEpicLists(keys: readonly string[]): void;
  /**
   * Keeps the issue lists of these releases only (by `releaseKey`: the
   * open and recent tabs', the projects' upcoming versions); the others go,
   * with the issues no other list holds.
   */
  keepReleaseLists(keys: readonly string[]): void;
}

export interface IssueDataDeps {
  db: Database;
  settings: Settings;
  stores: Stores;
  client: ClientSource;
  /** Whether Jira may be reachable, and how clients hear of changes. */
  host: SyncHost;
  /** Where what fails beside a topic's own sync is recorded. */
  errors: ErrorRecorder;
  /**
   * Stands in for Jira's text search (`search.jira`): the offline demo's
   * issues stored nowhere yet (demo/remote.ts).
   */
  jiraText?: (text: string, limit: number) => IssueRow[];
}

/** The data, and what the commands on it call. */
export interface ComposedIssueData {
  data: IssueData;
  reads: IssueReads;
  site: SiteData;
}

/**
 * Issues and worklogs: the local tables and their sync with Jira, composed
 * from the database, a Jira client and a host, with no window or Electron.
 */
export function createIssueData({
  db,
  settings,
  stores,
  client,
  host,
  errors,
  jiraText,
}: IssueDataDeps): ComposedIssueData {
  const interval = () =>
    stores.get('app.preferences').syncEveryMinutes * 60_000;
  const issues = createIssueRepository(db, () => Date.now() - interval());
  const issueDetails = createIssueDetailsRepository(db);
  const issueLinks = createIssueLinkRepository(db);
  const people = createPeopleRepository(db);
  const mentions = createMentionRepository(db);
  const search = createSearchRepository(db, {
    me: () => settings.get('jira.account') ?? null,
    richTextFields: () => site.richTextFields(),
    now: () => Date.now(),
  });
  const worklogs = createWorklogRepository(db);
  const statusHistory = createStatusHistoryRepository(db);
  const syncState = createSyncStateRepository(db);
  const cache = createReadCache(db, interval, () => host.online());
  cache.prune();
  const sync = new SyncEngine(
    syncState,
    isOfflineError,
    host,
    () => client()?.pause?.until() ?? null,
    interval,
    {
      ready: () => client() !== null,
      everything: () => cache.clear(),
      signedIn: () => cache.forgetFailures(),
    },
  );
  const site = createSiteData({
    client,
    online: () => host.online(),
    settings,
    stores,
    issues,
    changed: (changed) => sync.changed(changed),
    cache,
    errors,
  });

  const toast = (message: string) => {
    // Its own id space, far from the undo feature's counter.
    const id = Date.now();
    stores.set('app.toast', { id, message });
    setTimeout(() => {
      if (stores.get('app.toast')?.id === id) stores.set('app.toast', null);
    }, TOAST_MS);
  };

  const deps: TopicDeps = {
    client,
    db,
    issues,
    syncState,
    settings,
    stores,
    sync,
    site,
    cache,
    errors,
  };
  registerListTopics(deps);
  registerSiteTopic(deps);
  registerReleaseTopic(deps);
  registerWorklogTopics({ ...deps, worklogs });
  const { detailTopics, storeDetails, storeExtras } = registerIssueTopics({
    ...deps,
    issueDetails,
    toast,
    online: () => host.online(),
  });
  const { epicTopics, keepEpicLists } = registerEpicTopics(deps);
  registerStatusHistoryTopics({ ...deps, statusHistory });
  const { projectTopics, keepProjectLists } = registerProjectTopics(deps);
  const { releaseTopics, keepReleaseLists } = registerReleaseListTopics(deps);
  // A project's list is kept while the sidebar lists the project (every
  // project of the site, and those of My work's issues) or its page is
  // shown; checked when either changes (both stores are defined by then).
  stores.subscribe((id) => {
    if (id !== 'jira.projects' && id !== 'app.page') return;
    // Signed out empties the projects; it says nothing about their lists.
    if (stores.get('jira.connection').status !== 'connected') return;
    const page = stores.get('app.page') ?? '';
    keepProjectLists([
      ...stores.get('jira.projects'),
      ...issues.list('assigned').map((issue) => issue.projectKey),
      ...(page.startsWith(PROJECT_PAGE)
        ? [page.slice(PROJECT_PAGE.length)]
        : []),
    ]);
  });
  relateTopics(sync, {
    issues,
    detailTopics,
    epicTopics,
    projectTopics,
    releaseTopics,
  });

  const reads = createIssueReads({
    client,
    online: () => host.online(),
    issues,
    people,
    settings,
    stores,
    sync,
    site,
    cache,
    storeDetails,
    storeExtras,
    jiraText,
    errors,
  });
  reads.expireSearched(Date.now());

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

  const data: IssueData = {
    issues,
    search,
    mentions,
    issueDetails,
    issueLinks,
    worklogs,
    statusHistory,
    syncState,
    sync,
    cache,
    testStepsField: site.testStepsField,
    sprintField: site.sprintField,
    storyPointFields: site.storyPointFields,
    startDateField: site.startDateField,
    siteUrl: () => settings.get('jira.site')?.url ?? null,
    extraIssueFields: site.extraIssueFields,
    loadFields: site.loadFieldsNow,
    me: () => settings.get('jira.account')?.id ?? null,
    customFields: site.customFields,
    richTextFields: site.richTextFields,
    person: (id) => people.byId(id),
    people: () => people.all(),
    priorities: site.priorities,
    linkTypes: site.linkTypes,
    sprints: site.sprints,
    versions: site.versions,
    fieldName: site.fieldName,
    pointsField: site.pointsField,
    storeDetails,
    storeExtras,
    keepEpicLists,
    keepReleaseLists,
  };
  return { data, reads, site };
}
