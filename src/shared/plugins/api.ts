// What a plugin's code can call (docs/plugins.md › The API): `relay`, handed
// to each command. Every call crosses to main, which checks it against what
// the user granted before it runs; a refused call rejects saying why.

import type { CommandId, CommandParams, CommandResult } from '../commands';
import type { MutationName, MutationParams } from '../data/mutations';
import type { QueryName, QueryParams, QueryResult } from '../data/queries';
import type { PluginSlotContexts, PluginSlotId } from './slots';

/** A file the plugin made, to hand the system. Never a path: the app picks one. */
export interface PluginFile {
  /** The file's name (`worklogs-2026-11.csv`); cleaned of anything but a name. */
  name: string;
  contents: string;
}

/** How handing a file over went. */
export type PluginFileOutcome =
  | { opened: true }
  | { saved: string }
  | { cancelled: true };

/**
 * A write that waits for the user's OK in Relay's review instead of running
 * ("Ask before changes" on, and a change to Jira or the user's setup).
 */
export interface PluginAsked {
  status: 'pending';
  requestId: string;
  message: string;
}

export interface RelayApi {
  /** A named read of local data, as the app's own views read it. Needs `read`. */
  query<Q extends QueryName>(
    name: Q,
    params: QueryParams<Q>,
  ): Promise<QueryResult<Q>>;
  /**
   * A named write: local first, then the outbox. Needs `read-write`. One
   * that asks first answers `PluginAsked` and changes nothing yet.
   */
  mutate<M extends MutationName>(
    name: M,
    params: MutationParams<M>,
  ): Promise<void | PluginAsked>;
  /**
   * Runs one of the app's main commands by id (`issues.move`, `timers.start`,
   * `people.search`, ...), as a shortcut or MCP does, and answers its
   * result. Only those its level allows (`COMMAND_EFFECTS` in
   * shared/access.ts); never a window's, a setting's or another plugin's.
   * One that asks first answers `PluginAsked` and runs nothing yet.
   */
  run<K extends CommandId>(
    id: K,
    params: CommandParams<K>,
  ): Promise<CommandResult<K> | PluginAsked>;
  /** The app's toast, at the foot of the window. */
  toast(message: string): Promise<void>;
  files: {
    /**
     * Writes it to the app's exports folder and opens it in the system's
     * default app; with no app for it, offers to save it instead. Needs
     * the `open` grant.
     */
    open(file: PluginFile): Promise<PluginFileOutcome>;
    /** Asks where to save it. Needs the `save` grant. */
    save(file: PluginFile): Promise<PluginFileOutcome>;
  };
}

/** Where a command was run from. */
export type PluginOrigin = 'window' | 'automation';

/** What a command's handler gets. */
export interface PluginCommandInput<S extends PluginSlotId = PluginSlotId> {
  params: unknown;
  /** The slot's context, when a contribution in one ran it. */
  context?: PluginSlotContexts[S];
  origin: PluginOrigin;
}

export type PluginCommandHandler = (
  input: PluginCommandInput,
  relay: RelayApi,
) => Promise<unknown> | unknown;

/** What a plugin's code exports: a handler per command its manifest names. */
export interface PluginModule {
  commands: Record<string, PluginCommandHandler>;
}

/** A plugin's module, typed: `export default definePlugin({ commands: … })`. */
export const definePlugin = (module: PluginModule) => module;
