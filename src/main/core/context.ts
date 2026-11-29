import type { Accounts } from '../accounts';
import type { CaptureHub } from '../browser/capture-hub';
import type { McpHost } from '../mcp/types';
import type { Scope } from '../account/scope';
import type { Database } from '../db/database';
import type { ErrorLog } from '../errors/log';
import type { Outbound } from '../outbound/outbound';
import type { Settings } from '../db/settings';
import type { Secrets } from '../secrets';
import type { WindowManager } from '../windows/manager';
import type { CommandBus } from './commands';
import type { StoreHub } from './stores';

/** What every feature module receives at startup. */
export interface AppContext {
  commands: CommandBus;
  /**
   * What this context started (listeners, timers, IPC and protocol
   * handlers, processes): an account's stops when it closes, the app's
   * never does (docs/plans/multi-account.md › Switching in place).
   */
  scope: Scope;
  stores: StoreHub;
  windows: WindowManager;
  /** The one SQLite connection; only repositories write SQL against it. */
  db: Database;
  /** The open account's own settings, in its database. */
  settings: Settings;
  /**
   * The app's settings, in userData/app.db: the same whichever account is
   * shown (the theme, app-wide preferences; docs/plans/multi-account.md).
   */
  appSettings: Settings;
  /** app.db itself, whose writes windows hear by table as the account's. */
  appDb: Database;
  secrets: Secrets;
  /** Per-account storage: the open account's folder, switching accounts. */
  accounts: Accounts;
  /**
   * Everything handed to the system or another app (links, files, login
   * item, shortcuts, notifications); recorded instead in demo mode.
   */
  outbound: Outbound;
  /**
   * The error log (docs/data-layer.md › Error log): every source records
   * what failed here, redacted, for the Errors page and `get_errors`.
   */
  errors: ErrorLog;
  /**
   * The app's MCP server: the open account attaches its tools to it
   * (features/mcp.ts, docs/plans/multi-account.md › MCP).
   */
  mcp: McpHost;
  /**
   * The browser bridge's captures (screenshots, recordings, videos): the
   * app's folder, the same whichever account shows.
   */
  captures: CaptureHub;
  /** How an MCP client runs the stdio bridge: the app binary and its args. */
  mcpBridge(): {
    command: string;
    args: string[];
    env?: Record<string, string>;
  };
}
