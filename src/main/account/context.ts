import type { AppContext } from '../core/context';

/**
 * The open account (docs/plans/multi-account.md): the app's context with
 * this account's database, settings and error log, and where its folder is.
 */
export interface AccountContext extends AppContext {
  dbFile: string;
  dataDir: string;
  /**
   * Lets the change being sent to Jira finish (at most `SETTLE_MS`), so its
   * answer is stored before `close`; nothing more is sent after it.
   */
  settle(): Promise<void>;
  /** Stops everything it started, then closes its database. */
  close(): void;
}
