// A plugin's utility process (forked by features/plugins.ts, built to
// .vite/build/plugin-host.cjs), one per plugin. The plugin's code runs in a
// context that holds nothing from outside it (sandbox.ts): no `require`,
// `process`, file system or network. Every `relay` call goes to main, which
// checks it against the plugin's grants (bridge.ts).
//
// Plugins have no network (docs/plugins.md › Access), so the process has
// none either: should code ever get out of the context, it can't connect.
// The process is also what a crash or a hang stays inside.

import dgram from 'node:dgram';
import net from 'node:net';
import type { FromPluginWorker, ToPluginWorker } from './protocol';
import { createPluginSandbox, type PluginSandbox } from './sandbox';

const refused = () =>
  Object.assign(new Error('A plugin has no network.'), {
    code: 'ERR_ACCESS_DENIED',
  });
// Every TCP client (http, https, tls, fetch) connects through net.Socket.
Object.defineProperty(net.Socket.prototype, 'connect', {
  value() {
    throw refused();
  },
});
for (const name of ['bind', 'send', 'connect'] as const)
  Object.defineProperty(dgram.Socket.prototype, name, {
    value() {
      throw refused();
    },
  });
// Node's raw bindings, the way past both.
for (const name of ['binding', '_linkedBinding'])
  Object.defineProperty(process, name, {
    value() {
      throw refused();
    },
  });

const port = process.parentPort;
const send = (message: FromPluginWorker) => port.postMessage(message);

let next = 0;
const calls = new Map<number, (ok: boolean, text: string) => void>();

let sandbox: PluginSandbox | null = null;
let failedLoad: string | null = null;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

function load(plugin: string, code: string) {
  sandbox = createPluginSandbox(plugin, code, {
    call(method, args, done) {
      const id = ++next;
      calls.set(id, done);
      send({ type: 'call', id, method, args: JSON.parse(args) as unknown[] });
    },
    log: (level, text) => console[level](`[${plugin}] ${text}`),
  });
}

port.on('message', ({ data }: { data: ToPluginWorker }) => {
  switch (data.type) {
    case 'load':
      try {
        load(data.plugin, data.code);
      } catch (error) {
        failedLoad = messageOf(error);
      }
      return;
    case 'run': {
      const running = sandbox
        ? sandbox.run(data.command, data.input)
        : Promise.reject(new Error(failedLoad ?? 'The plugin isn’t loaded.'));
      void running.then(
        (value) =>
          send({ type: 'done', id: data.id, ok: true, value: value ?? null }),
        (error: unknown) =>
          send({
            type: 'done',
            id: data.id,
            ok: false,
            error: messageOf(error),
          }),
      );
      return;
    }
    case 'answer': {
      const done = calls.get(data.id);
      if (!done) return;
      calls.delete(data.id);
      if (data.ok) done(true, JSON.stringify(data.value ?? null));
      else done(false, data.error);
      return;
    }
  }
});
