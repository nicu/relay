import type { Database } from '../db/database';
import type { Settings } from '../db/settings';
import type { Secrets } from '../secrets';
import type { WindowManager } from '../windows/manager';
import type { CommandBus } from './commands';
import type { StoreHub } from './stores';

/** What every feature module receives at startup. */
export interface AppContext {
  commands: CommandBus;
  stores: StoreHub;
  windows: WindowManager;
  /** The one SQLite connection; only repositories write SQL against it. */
  db: Database;
  settings: Settings;
  secrets: Secrets;
}
