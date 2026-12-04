// Main and a plugin's utility process (worker.ts), on the one channel every
// utility process uses (core/channel.ts). Main tells it the plugin's code
// once, then asks it to `run` commands; each `relay` call a command makes
// comes back as a `call`, which main answers once the bridge has checked
// and run it.

import type { PluginCommandInput } from '../../shared/plugins/api';
import { defineChannel } from '../core/channel';

export type PluginMethod =
  | 'query'
  | 'mutate'
  | 'run'
  | 'toast'
  | 'files.open'
  | 'files.save'
  | 'settings'
  | 'data.get'
  | 'data.set';

export const PLUGIN_METHODS: readonly PluginMethod[] = [
  'query',
  'mutate',
  'run',
  'toast',
  'files.open',
  'files.save',
  'settings',
  'data.get',
  'data.set',
];

export const PLUGIN_CHANNEL = defineChannel<
  {
    requests: {
      /** A `relay` call the command made: `query`, `mutate`, `run`, `toast`, `files.open`, `files.save`, `settings`, `data.get`, `data.set`. */
      call(input: { method: PluginMethod; args: unknown[] }): unknown;
    };
    events: {
      /** The plugin's built code, and its id for messages: told first, once. */
      load: { plugin: string; code: string };
    };
  },
  {
    requests: {
      /** Runs one of its commands: what it returned (none is null). */
      run(input: { command: string; input: PluginCommandInput }): unknown;
    };
    events: Record<never, never>;
  }
>('plugin');
