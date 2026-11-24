// Runs one plugin's commands in its own utility process (worker.ts). The
// process starts on the first command, loads the plugin's code, and goes
// once it has been idle a while; one that throws, hangs or exits fails only
// its own command. Electron-free: `fork` and the plugin's code are handed in
// (features/plugins.ts), so tests can fake them.

import type { PluginCommandInput } from '../../shared/plugins/api';
import type { PluginBridge } from './bridge';
import {
  PLUGIN_METHODS,
  type FromPluginWorker,
  type ToPluginWorker,
} from './protocol';
import { errorMessage } from '../../shared/errors';

/** What the host needs of a utility process. */
export interface PluginProcess {
  postMessage(message: ToPluginWorker): void;
  on(event: 'message', listener: (message: FromPluginWorker) => void): void;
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
  let child: PluginProcess | null = null;
  let next = 0;
  let idle: ReturnType<typeof setTimeout> | null = null;
  const waiting = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();

  const failAll = (message: string) => {
    for (const { reject } of waiting.values()) reject(new Error(message));
    waiting.clear();
  };

  const stop = () => {
    if (idle) clearTimeout(idle);
    idle = null;
    const current = child;
    child = null;
    current?.kill();
    failAll(`${plugin} stopped`);
  };

  const answer = (
    process: PluginProcess,
    id: number,
    run: () => Promise<unknown>,
  ) =>
    run().then(
      (value) => process.postMessage({ type: 'answer', id, ok: true, value }),
      (error: unknown) =>
        process.postMessage({
          type: 'answer',
          id,
          ok: false,
          error: errorMessage(error),
        }),
    );

  const started = () => {
    if (child) return child;
    const forked = fork();
    forked.on('message', (message) => {
      if (message.type === 'call') {
        void answer(forked, message.id, () =>
          PLUGIN_METHODS.includes(message.method)
            ? bridge(
                message.method,
                Array.isArray(message.args) ? message.args : [],
              )
            : Promise.reject(
                new Error(`Unknown call: ${String(message.method)}`),
              ),
        );
        return;
      }
      const entry = waiting.get(message.id);
      if (!entry) return;
      waiting.delete(message.id);
      if (message.ok) entry.resolve(message.value);
      else entry.reject(new Error(message.error));
      if (waiting.size === 0) idle = setTimeout(stop, idleMs);
    });
    forked.on('exit', (code) => {
      if (child !== forked) return;
      child = null;
      const reason = `${plugin} stopped unexpectedly (exit ${code})`;
      failAll(reason);
      options.onStopped?.(reason);
    });
    forked.postMessage({ type: 'load', plugin, code: code() });
    child = forked;
    return forked;
  };

  return {
    run(command, input) {
      if (idle) clearTimeout(idle);
      idle = null;
      return new Promise((resolve, reject) => {
        const id = ++next;
        // A command that never answers is cut off, and the process with it.
        const late = setTimeout(() => {
          if (!waiting.has(id)) return;
          stop();
          options.onStopped?.(
            `${plugin} took longer than ${Math.round(commandMs / 1000)}s`,
          );
        }, commandMs);
        waiting.set(id, {
          resolve: (value) => {
            clearTimeout(late);
            resolve(value);
          },
          reject: (error) => {
            clearTimeout(late);
            reject(error);
          },
        });
        try {
          started().postMessage({ type: 'run', id, command, input });
        } catch (error) {
          waiting.delete(id);
          clearTimeout(late);
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
    },
    stop,
  };
}
