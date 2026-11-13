import type { AppContext } from '../core/context';

/**
 * The open account (docs/plans/multi-account.md): the app's context with
 * this account's database, settings and error log, and where its folder is.
 */
export interface AccountContext extends AppContext {
  dbFile: string;
  dataDir: string;
  /** Stops everything it started, then closes its database. */
  close(): void;
}
