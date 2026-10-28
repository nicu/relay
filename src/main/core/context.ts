import type { Accounts } from '../accounts';
import type { Database } from '../db/database';
import type { Settings } from '../db/settings';
import type { Secrets } from '../secrets';
import type { WindowManager } from '../windows/manager';
import type { CommandBus } from './commands';
import type { DevLog } from './dev-log';
import type { StoreHub } from './stores';

/** What every feature module receives at startup. */
export interface AppContext {
  commands: CommandBus;
  stores: StoreHub;
  /** Debug entries for the Logs page; does nothing in packaged builds. */
  log: DevLog;
  windows: WindowManager;
  /** The one SQLite connection; only repositories write SQL against it. */
  db: Database;
  settings: Settings;
  secrets: Secrets;
  /** Per-account storage: the open account's folder, switching accounts. */
  accounts: Accounts;
  /** How an MCP client runs the stdio bridge: the app binary and its args. */
  mcpBridge(): {
    command: string;
    args: string[];
    env?: Record<string, string>;
  };
}
