// What a plugin's code can call (docs/plugins.md › The API): `relay`, handed
// to each command. Every call crosses to main, which checks it against what
// the user granted before it runs; a refused call rejects saying why.

import type { MutationName, MutationParams } from '../data/mutations';
import type { QueryName, QueryParams, QueryResult } from '../data/queries';
import type { PluginAnswers } from './forms';
import type {
  PluginSettingValue,
  PluginSlotContexts,
  PluginSlotId,
} from './slots';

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
 * A toast with something to do about it: the action runs one of the
 * plugin's own commands, with these params, when clicked.
 */
export interface PluginToast {
  message: string;
  action?: {
    title: string;
    /** A command of the same plugin, by `name`. */
    command: string;
    params?: Record<string, unknown>;
  };
}

/** How far a long command has got: `done` of `total`, or just that it's going. */
export interface PluginProgress {
  message: string;
  done?: number;
  total?: number;
}

export interface RelayApi {
  /** A named read of local data, as the app's own views read it. Needs `read`. */
  query<Q extends QueryName>(
    name: Q,
    params: QueryParams<Q>,
  ): Promise<QueryResult<Q>>;
  /**
   * A named write: local first, then the outbox. Needs `read-write`; with
   * Ask before writing on (the default), the user confirms it first, and a
   * refusal rejects.
   */
  mutate<M extends MutationName>(
    name: M,
    params: MutationParams<M>,
  ): Promise<void>;
  /** The app's toast, at the foot of the window; with an action, a button on it. */
  toast(message: string | PluginToast): Promise<void>;
  /**
   * A toast that stays while the command runs, saying how far it's got
   * (a bar when `total` is known); it goes when the command ends.
   */
  progress(progress: PluginProgress): Promise<void>;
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
  /**
   * Its own settings (`settings` in its manifest, Settings › Plugins), by
   * key: the stored value or the field's default; a secret's from the
   * keychain, or null when none is stored. Needs `read`.
   */
  settings: {
    get(key: string): Promise<PluginSettingValue | null>;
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
  /**
   * The answers to the form it asked for (`{ asks }`), by field key: it ran
   * again from Relay's dialog, or a caller answered it.
   */
  answers?: PluginAnswers;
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
