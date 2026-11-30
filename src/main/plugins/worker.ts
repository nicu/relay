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
import { parentPort, processEnd } from '../core/channel';
import { PLUGIN_CHANNEL } from './protocol';
import { createPluginSandbox, type PluginSandbox } from './sandbox';
import { errorMessage } from '../../shared/errors';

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

let sandbox: PluginSandbox | null = null;
let failedLoad: string | null = null;

const channel = processEnd(
  PLUGIN_CHANNEL,
  parentPort(process.parentPort),
  {
    run: async ({ command, input }) => {
      if (!sandbox) throw new Error(failedLoad ?? 'The plugin isn’t loaded.');
      return (await sandbox.run(command, input)) ?? null;
    },
  },
  {
    load: ({ plugin, code }) => {
      try {
        sandbox = createPluginSandbox(plugin, code, {
          call(method, args, done) {
            channel
              .request('call', {
                method,
                args: JSON.parse(args) as unknown[],
              })
              .then(
                (value) => done(true, JSON.stringify(value ?? null)),
                (error: unknown) => done(false, errorMessage(error)),
              );
          },
          log: (level, text) => console[level](`[${plugin}] ${text}`),
        });
      } catch (error) {
        failedLoad = errorMessage(error);
      }
    },
  },
);
