// Messages between main and a plugin's utility process (worker.ts). The
// plugin's commands run there; each `relay` call it makes comes back here
// as a `call`, and main answers once the bridge has checked and run it.

import type { PluginCommandInput } from '../../shared/plugins/api';

export type ToPluginWorker =
  /** The plugin's built code, and its id for messages: sent first, once. */
  | { type: 'load'; plugin: string; code: string }
  /** Runs one of its commands. */
  | { type: 'run'; id: number; command: string; input: PluginCommandInput }
  /** The answer to one of its `call`s. */
  | { type: 'answer'; id: number; ok: true; value: unknown }
  | { type: 'answer'; id: number; ok: false; error: string };

export type FromPluginWorker =
  /** How a `run` went. */
  | { type: 'done'; id: number; ok: true; value: unknown }
  | { type: 'done'; id: number; ok: false; error: string }
  /** A `relay` call the command made: `query`, `mutate`, `toast`, `progress`, `files.open`, `files.save`, `settings.get`. */
  | { type: 'call'; id: number; method: PluginMethod; args: unknown[] };

export type PluginMethod =
  | 'query'
  | 'mutate'
  | 'toast'
  | 'progress'
  | 'files.open'
  | 'files.save'
  | 'settings.get';

export const PLUGIN_METHODS: readonly PluginMethod[] = [
  'query',
  'mutate',
  'toast',
  'progress',
  'files.open',
  'files.save',
  'settings.get',
];
