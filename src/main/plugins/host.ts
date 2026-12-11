// Runs one plugin's commands in its own utility process (worker.ts). The
// process starts on the first command, loads the plugin's code, and goes
// once it has been idle a while; one that throws or exits fails only its own
// command. A command runs until it ends, however long (a walk waits on Jira,
// an assistant's on its model): turning the plugin off or Restart stops it. Electron-free: `fork` and the plugin's code are handed in
// (features/plugins.ts), so tests can fake them.

import type { PluginCommandInput } from '../../shared/plugins/api';
import { mainEnd, processPort, type MainChannel } from '../core/channel';
import type { PluginBridge } from './bridge';
import { PLUGIN_CHANNEL, PLUGIN_METHODS } from './protocol';

/** What the host needs of a utility process. */
export interface PluginProcess {
  postMessage(message: unknown): void;
  on(event: 'message', listener: (message: unknown) => void): void;
  on(event: 'exit', listener: (code: number) => void): void;
  kill(): boolean;
}

export interface PluginHost {
  /** Runs one of the plugin's commands; its result, or why it failed. */
  run(command: string, input: PluginCommandInput): Promise<unknown>;
  stop(): void;
}

const IDLE_MS = 60_000;

type PluginChannel = MainChannel<typeof PLUGIN_CHANNEL>;

export function createPluginHost(options: {
  plugin: string;
  fork: () => PluginProcess;
  /** The plugin's built code, read when its process starts. */
  code: () => string;
  bridge: PluginBridge;
  idleMs?: number;
  /** Its process crashed. */
  onStopped?: (reason: string) => void;
}): PluginHost {
  const { plugin, fork, code, bridge } = options;
  const idleMs = options.idleMs ?? IDLE_MS;
  let child: { process: PluginProcess; channel: PluginChannel } | null = null;
  let idle: ReturnType<typeof setTimeout> | null = null;

  const stop = () => {
    if (idle) clearTimeout(idle);
    idle = null;
    const current = child;
    child = null;
    current?.process.kill();
    current?.channel.close(`${plugin} stopped`);
  };

  /** Idle once nothing waits: it goes after a while. */
  const settled = () => {
    if (!child || child.channel.waiting() !== 0) return;
    // Two runs ending together set it once: no timer left to stop it later.
    if (idle) clearTimeout(idle);
    idle = setTimeout(stop, idleMs);
  };

  const started = () => {
    if (child) return child;
    const forked = fork();
    const channel = mainEnd(PLUGIN_CHANNEL, processPort(forked), {
      call: ({ method, args }) =>
        PLUGIN_METHODS.includes(method)
          ? bridge(method, Array.isArray(args) ? args : [])
          : Promise.reject(new Error(`Unknown call: ${String(method)}`)),
    });
    forked.on('exit', (exitCode) => {
      if (child?.process !== forked) return;
      child = null;
      const reason = `${plugin} stopped unexpectedly (exit ${exitCode})`;
      channel.close(reason);
      options.onStopped?.(reason);
    });
    channel.tell('load', { plugin, code: code() });
    child = { process: forked, channel };
    return child;
  };

  return {
    async run(command, input) {
      if (idle) clearTimeout(idle);
      idle = null;
      const { channel } = started();
      try {
        return await channel.request('run', { command, input });
      } finally {
        settled();
      }
    },
    stop,
  };
}
