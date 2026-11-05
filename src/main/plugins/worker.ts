// A plugin's utility process (forked by features/plugins.ts, built to
// .vite/build/plugin-host.cjs), one per plugin. The plugin's code runs in a
// fresh `vm` context holding only `relay`'s messages, `console` and timers:
// no `require`, `process`, file system or network. Every `relay` call goes
// to main, which checks it against the plugin's grants (bridge.ts).
//
// A `vm` context isn't a security boundary on its own; the process is the
// boundary a crash or a hang stays inside, and main's checks are what keep a
// plugin to its grants. Plugins are built in or picked by the user.

import vm from 'node:vm';
import type {
  PluginCommandInput,
  PluginModule,
  RelayApi,
} from '../../shared/plugins/api';
import type {
  FromPluginWorker,
  PluginMethod,
  ToPluginWorker,
} from './protocol';

const port = process.parentPort;
const send = (message: FromPluginWorker) => port.postMessage(message);

let next = 0;
const calls = new Map<
  number,
  { resolve: (value: unknown) => void; reject: (error: Error) => void }
>();

const call = (method: PluginMethod, ...args: unknown[]) =>
  new Promise<unknown>((resolve, reject) => {
    const id = ++next;
    calls.set(id, { resolve, reject });
    send({ type: 'call', id, method, args });
  });

const relay: RelayApi = {
  query: (name, params) => call('query', name, params) as never,
  mutate: (name, params) => call('mutate', name, params) as never,
  toast: (message) => call('toast', message) as never,
  files: {
    open: (file) => call('files.open', file) as never,
    save: (file) => call('files.save', file) as never,
  },
};
Object.freeze(relay.files);
Object.freeze(relay);

let loaded: PluginModule | null = null;

function load(plugin: string, code: string): PluginModule {
  const module = { exports: {} as Record<string, unknown> };
  const sandbox = vm.createContext(
    {
      module,
      exports: module.exports,
      console,
      setTimeout,
      clearTimeout,
      URL,
      TextEncoder,
      TextDecoder,
    },
    { name: plugin, codeGeneration: { strings: false, wasm: false } },
  );
  vm.runInContext(code, sandbox, { filename: `${plugin}/index.js` });
  const exported = (module.exports.default ?? module.exports) as PluginModule;
  if (typeof exported?.commands !== 'object' || exported.commands === null)
    throw new Error(`${plugin} exports no commands.`);
  return exported;
}

async function run(command: string, input: PluginCommandInput) {
  if (!loaded) throw new Error('The plugin isn’t loaded.');
  const handler = loaded.commands[command];
  if (typeof handler !== 'function')
    throw new Error(`The plugin has no command ${command}.`);
  return handler(input, relay);
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

let failedLoad: string | null = null;

port.on('message', ({ data }: { data: ToPluginWorker }) => {
  switch (data.type) {
    case 'load':
      try {
        loaded = load(data.plugin, data.code);
      } catch (error) {
        failedLoad = messageOf(error);
      }
      return;
    case 'run':
      void (
        failedLoad
          ? Promise.reject(new Error(failedLoad))
          : run(data.command, data.input)
      ).then(
        // Only plain data goes back: what structured clone can't take fails here.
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
    case 'answer': {
      const waiting = calls.get(data.id);
      if (!waiting) return;
      calls.delete(data.id);
      if (data.ok) waiting.resolve(data.value);
      else waiting.reject(new Error(data.error));
      return;
    }
  }
});
