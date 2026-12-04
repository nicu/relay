// What a plugin's code can call (docs/plugins.md › The API): `relay`, handed
// to each command. Every call crosses to main, which checks it against what
// the user granted before it runs; a refused call rejects saying why.

import type { CommandId, CommandParams, CommandResult } from '../commands';
import type { MutationName, MutationParams } from '../data/mutations';
import type { QueryName, QueryParams, QueryResult } from '../data/queries';
import type { PluginSettingValues } from './settings';
import type { PluginSlotContexts, PluginSlotId } from './slots';

/** A file the plugin made, to hand the system. Never a path: the app picks one. */
export interface PluginFile {
  /** The file's name (`worklogs-2026-11.csv`); cleaned of anything but a name. */
  name: string;
  contents: string;
  /**
   * `pdf`: `contents` is an HTML page, and the file is the PDF it prints to
   * (A4 unless its CSS `@page` says otherwise), named `.pdf`. Drawn with no
   * script and no network: everything it shows is in the page.
   */
  as?: 'pdf';
}

/** A toast with a title, its detail and how it reads. */
export interface PluginToast {
  title: string;
  detail?: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
}

/**
 * A toast as the app shows it: `Title · detail`, at most 200 characters; a
 * warning or an error stays (sticky).
 */
export function pluginToast(value: unknown): {
  message: string;
  sticky: boolean;
} {
  if (typeof value === 'string')
    return { message: value.slice(0, 200), sticky: false };
  const toast = (value ?? {}) as Partial<PluginToast>;
  const title = typeof toast.title === 'string' ? toast.title : '';
  const detail = typeof toast.detail === 'string' ? toast.detail : '';
  return {
    message: (detail ? `${title} · ${detail}` : title).slice(0, 200),
    sticky: toast.tone === 'warning' || toast.tone === 'error',
  };
}

/** How handing a file over went. */
export type PluginFileOutcome =
  | { opened: true }
  | { saved: string }
  | { cancelled: true };

/**
 * A write that asked for the user's OK in Relay's review ("Ask before
 * changes" on, and a change to Jira or the user's setup). A run a window
 * started (a click, ⌘K) asks there and then, and answers once decided: the
 * write's own answer when approved, else `denied`. Any other run's write
 * waits in the review (`pending`).
 */
export interface PluginAsked {
  status: 'pending' | 'denied';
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
   * that asks first and isn't approved answers `PluginAsked`.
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
   * One that asks first and isn't approved answers `PluginAsked`.
   */
  run<K extends CommandId>(
    id: K,
    params: CommandParams<K>,
  ): Promise<CommandResult<K> | PluginAsked>;
  /**
   * The app's toast, at the foot of the window: plain text, or a title with
   * its detail; a `warning` or an `error` stays until it's closed.
   */
  toast(message: string | PluginToast): Promise<void>;
  /**
   * Its settings as the user kept them in its settings dialog (Settings ›
   * Plugins), every field of its manifest's `settings` (a default where
   * unset); a `file`'s is the picked file's text, '' when none is picked.
   */
  settings(): Promise<PluginSettingValues>;
  /**
   * What it keeps of its own, by key, over restarts (a counter, the last
   * run): JSON values, up to 64 KB in all, kept where its settings are
   * (`settingsScope`). Not the user's data: never shown, gone when the
   * app's data is.
   */
  data: {
    get(key: string): Promise<unknown>;
    /** `null` deletes it. */
    set(key: string, value: unknown): Promise<void>;
  };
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

/**
 * Where a command was run from: a slot's button (`window`), ⌘K
 * (`palette`), its key (`shortcut`), an MCP client or the Assistant
 * (`tool`), or the app on its own (`automation`).
 */
export type PluginOrigin =
  | 'window'
  | 'palette'
  | 'shortcut'
  | 'tool'
  | 'automation';

/** What a command's handler gets. */
export interface PluginCommandInput<S extends PluginSlotId = PluginSlotId> {
  params: unknown;
  /** The slot's context, when a contribution in one ran it. */
  context?: PluginSlotContexts[S];
  origin: PluginOrigin;
}

/**
 * What a command may answer when a move it made asks for more (a worklog, a
 * field): run from a window, Relay opens its Move dialog for that move, and
 * once it's made runs the command again with the same input
 * (docs/plans/status-walk-plugin.md).
 */
export interface PluginMoveAsks {
  moveAsks: { key: string; statusId: string };
}

export type PluginCommandHandler = (
  input: PluginCommandInput,
  relay: RelayApi,
) => Promise<unknown> | unknown;

/**
 * A `choice` setting's pages to show in its Preview, by choice: an HTML page
 * each, drawn with sample data (never the user's). Relay renders them as
 * pictures with no script and no network, and keeps them until a page
 * changes. Choices without one aren't shown.
 */
export type PluginPreviews = () =>
  | Record<string, string>
  | Promise<Record<string, string>>;

/** What a plugin's code exports: a handler per command its manifest names. */
export interface PluginModule {
  commands: Record<string, PluginCommandHandler>;
  /** By the key of a `choice` setting with `preview` (docs/plugins.md › Settings). */
  previews?: Record<string, PluginPreviews>;
}

/** A plugin's module, typed: `export default definePlugin({ commands: … })`. */
export const definePlugin = (module: PluginModule) => module;
