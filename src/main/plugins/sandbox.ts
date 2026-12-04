// Where a plugin's code runs inside its process (worker.ts): a `vm` context
// that holds nothing from outside it. Electron-free, so tests run it as is.
//
// A function made outside a context leads back out: `console.log.constructor`
// is the process's own `Function`, which compiles `return process` with code
// generation allowed. So nothing made outside is handed in. A bootstrap run
// inside the context builds `relay`, `console`, the timers and `module` as the
// context's own functions, closing over a `host` the plugin can't reach, and
// everything crossing over is a string (JSON both ways) or a number, parsed by
// the context's own `JSON`. Code generation from strings is off inside, so the
// context's own `Function` compiles nothing either.
//
// `vm` is no hard boundary (an engine bug can still cross it): the worker
// also takes the network away from its process (worker.ts), and main checks
// every call against the plugin's grants (bridge.ts).

import vm from 'node:vm';
import { PLUGIN_METHODS, type PluginMethod } from './protocol';

/** What the context may ask of the process: strings and numbers only. */
export interface SandboxHost {
  /** A `relay` call; `done(ok, text)` gets its value as JSON, or why it failed. */
  call(
    method: PluginMethod,
    args: string,
    done: (ok: boolean, text: string) => void,
  ): void;
  log(level: 'log' | 'info' | 'warn' | 'error', text: string): void;
}

export interface PluginSandbox {
  /** Runs a command with its input (JSON); its result as plain data. */
  run(command: string, input: unknown): Promise<unknown>;
}

/** What the bootstrap hands back out: the context's own functions. */
interface Inside {
  run(
    command: string,
    input: string,
    done: (ok: boolean, text: string) => void,
  ): void;
  fire(id: number): void;
}

// Runs inside the context. It keeps `host`, `JSON` and the rest it uses in its
// closure, taken before the plugin's code runs, so a plugin that replaces a
// global changes only what it sees.
const BOOTSTRAP = `(function (host) {
  'use strict';
  const parse = JSON.parse;
  const stringify = JSON.stringify;
  const freeze = Object.freeze;
  const messageOf = (error) => String(error && error.message ? error.message : error);

  const call = (method, args) =>
    new Promise((resolve, reject) => {
      host.call(method, stringify(args), (ok, text) => {
        if (ok) resolve(parse(text));
        else reject(new Error(text));
      });
    });
  const relay = freeze({
    query: (name, params) => call('query', [name, params]),
    mutate: (name, params) => call('mutate', [name, params]),
    run: (id, params) => call('run', [id, params]),
    toast: (message) => call('toast', [message]),
    settings: () => call('settings', []),
    data: freeze({
      get: (key) => call('data.get', [key]),
      set: (key, value) => call('data.set', [key, value]),
    }),
    files: freeze({
      open: (file) => call('files.open', [file]),
      save: (file) => call('files.save', [file]),
    }),
  });

  const timers = new Map();
  let nextTimer = 0;
  const setTimeout = (callback, ms) => {
    const id = ++nextTimer;
    timers.set(id, callback);
    host.timer(id, Number(ms) || 0);
    return id;
  };
  const clearTimeout = (id) => {
    timers.delete(id);
    host.clearTimer(Number(id) || 0);
  };
  const fire = (id) => {
    const callback = timers.get(id);
    timers.delete(id);
    if (typeof callback === 'function') callback();
  };

  const say = (level) => (...parts) => host.log(level, parts.map(String).join(' '));
  const module = { exports: {} };
  Object.assign(globalThis, {
    module,
    exports: module.exports,
    console: freeze({ log: say('log'), info: say('info'), warn: say('warn'), error: say('error') }),
    setTimeout,
    clearTimeout,
  });

  return freeze({
    fire,
    run(command, input, done) {
      Promise.resolve()
        .then(() => {
          const exported = module.exports.default || module.exports;
          // \`preview:<key>\`: a choice setting's pages (no command's name has a colon).
          if (command.startsWith('preview:')) {
            const key = command.slice('preview:'.length);
            const draw = exported && exported.previews && exported.previews[key];
            if (typeof draw !== 'function') throw new Error('The plugin has no previews for ' + key + '.');
            return draw();
          }
          const handler = exported && exported.commands && exported.commands[command];
          if (typeof handler !== 'function') throw new Error('The plugin has no command ' + command + '.');
          return handler(parse(input), relay);
        })
        // Only plain data goes back: what JSON can't take fails here.
        .then((value) => stringify(value === undefined ? null : value))
        .then(
          (text) => done(true, text),
          (error) => done(false, messageOf(error)),
        );
    },
  });
})`;

/**
 * A plugin's code in a context of its own; throws if it doesn't load or
 * exports no commands.
 */
export function createPluginSandbox(
  plugin: string,
  code: string,
  host: SandboxHost,
): PluginSandbox {
  // An ordinary global made in the context (not one of ours wrapped), so even
  // `globalThis.constructor` is the context's own.
  const context = vm.createContext(vm.constants.DONT_CONTEXTIFY, {
    name: plugin,
    codeGeneration: { strings: false, wasm: false },
  });
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  // Outside functions the bootstrap calls: never throw (an error made out
  // here is one more way out), and hand back nothing.
  const safe =
    <A extends unknown[]>(work: (...args: A) => void) =>
    (...args: A) => {
      try {
        work(...args);
      } catch {
        // Swallowed: the context gets nothing of ours.
      }
    };
  let inside: Inside | null = null;
  const outside = {
    call: safe((method: unknown, args: unknown, done: unknown) => {
      const answer = done as (ok: boolean, text: string) => void;
      if (
        !PLUGIN_METHODS.includes(method as PluginMethod) ||
        typeof args !== 'string'
      ) {
        answer(false, `Unknown call: ${String(method)}`);
        return;
      }
      host.call(method as PluginMethod, args, (ok, text) =>
        safe(answer)(ok, String(text)),
      );
    }),
    log: safe((level: unknown, text: unknown) =>
      host.log(
        level === 'info' || level === 'warn' || level === 'error'
          ? level
          : 'log',
        String(text),
      ),
    ),
    timer: safe((id: unknown, ms: unknown) => {
      const key = Number(id);
      clearTimeout(timers.get(key));
      timers.set(
        key,
        setTimeout(
          safe(() => {
            timers.delete(key);
            inside?.fire(key);
          }),
          Math.max(0, Number(ms) || 0),
        ),
      );
    }),
    clearTimer: safe((id: unknown) => {
      clearTimeout(timers.get(Number(id)));
      timers.delete(Number(id));
    }),
  };
  const bootstrap = vm.runInContext(BOOTSTRAP, context, {
    filename: `${plugin}/bootstrap.js`,
  }) as (host: typeof outside) => Inside;
  const ready = bootstrap(outside);
  inside = ready;

  vm.runInContext(code, context, { filename: `${plugin}/index.js` });
  const commands = vm.runInContext(
    `(() => { const m = module.exports.default || module.exports; return !!m && typeof m.commands === 'object' && m.commands !== null; })()`,
    context,
  ) as boolean;
  if (!commands) throw new Error(`${plugin} exports no commands.`);

  return {
    run: (command, input) =>
      new Promise((resolve, reject) => {
        ready.run(command, JSON.stringify(input ?? null), (ok, text) => {
          if (ok) resolve(JSON.parse(String(text)));
          else reject(new Error(String(text)));
        });
      }),
  };
}
