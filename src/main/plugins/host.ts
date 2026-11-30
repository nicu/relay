// Runs one plugin's commands in its own utility process (worker.ts). The
// process starts on the first command, loads the plugin's code, and goes
// once it has been idle a while; one that throws, hangs or exits fails only
// its own command. Electron-free: `fork` and the plugin's code are handed in
// (features/plugins.ts), so tests can fake them.

import type { PluginCommandInput } from '../../shared/plugins/api';
import {
  ChannelError,
  mainEnd,
  processPort,
  type MainChannel,
} from '../core/channel';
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
/** Longest a command may take, its `relay` calls included. */
const COMMAND_MS = 60_000;

type PluginChannel = MainChannel<typeof PLUGIN_CHANNEL>;

export function createPluginHost(options: {
  plugin: string;
  fork: () => PluginProcess;
  /** The plugin's built code, read when its process starts. */
  code: () => string;
  bridge: PluginBridge;
  idleMs?: number;
  commandMs?: number;
  /** Its process crashed, or a command hung and was cut off with it. */
  onStopped?: (reason: string) => void;
}): PluginHost {
  const { plugin, fork, code, bridge } = options;
  const idleMs = options.idleMs ?? IDLE_MS;
  const commandMs = options.commandMs ?? COMMAND_MS;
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
    if (child && child.channel.waiting() === 0) idle = setTimeout(stop, idleMs);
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
        const value = await channel.request(
          'run',
          { command, input },
          { timeoutMs: commandMs },
        );
        settled();
        return value;
      } catch (error) {
        // A command that never answers is cut off, and the process with it.
        if (error instanceof ChannelError && error.timedOut) {
          stop();
          options.onStopped?.(
            `${plugin} took longer than ${Math.round(commandMs / 1000)}s`,
          );
          throw new Error(`${plugin} stopped`, { cause: error });
        }
        settled();
        throw error;
      }
    },
    stop,
  };
}
