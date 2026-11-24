import type { StoreHub } from '../core/stores';
import type { Database } from '../db/database';
import type { ErrorRecorder } from '../errors/log';
import type { IssueRepository } from '../db/issues';
import type { Settings } from '../db/settings';
import type { SyncStateRepository } from '../db/sync-state';
import type { JiraClient } from '../jira';
import type { SyncEngine } from './engine';
import type { ReadCache } from './read-cache';
import type { SiteData } from './site-data';

/** What loaders use of the stores: any hub, the app's or a test's. */
export type Stores = Pick<StoreHub, 'get' | 'set' | 'define' | 'subscribe'>;

/** The live Jira client while connected, otherwise null. */
export type ClientSource = () => JiraClient | null;

/** What a topic loader takes; each picks what it uses. */
export interface TopicDeps {
  client: ClientSource;
  /** The one SQLite connection, for writes that span repositories. */
  db: Database;
  issues: IssueRepository;
  syncState: SyncStateRepository;
  settings: Settings;
  stores: Stores;
  sync: SyncEngine;
  site: SiteData;
  cache: ReadCache;
  /** Where what fails beside a topic's own sync is recorded. */
  errors: ErrorRecorder;
}
