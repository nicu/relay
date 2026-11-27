// Plugins (docs/plugins.md): the built-in ones' manifests, what each may do
// (preference `pluginAccess`, store `plugins.list`), and running their
// commands, each plugin in its own utility process (plugins/host.ts) behind
// the bridge that checks its every call (plugins/bridge.ts).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, utilityProcess } from 'electron';
import { pickToSave } from '../outbound/dialogs';
import {
  grantedAccess,
  parseManifest,
  splitPluginCommandId,
  type PluginInfo,
  type PluginManifest,
} from '../../shared/plugins/manifest';
import type { PluginFile } from '../../shared/plugins/api';
import { isEqual } from '../../shared/equal';
import worklogsCsv from '../../plugins/worklogs-csv/plugin.json';
import type { AppContext } from '../core/context';
import { errorRefs } from '../errors/log';
import type { Write } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import { createPluginBridge } from '../plugins/bridge';
import { askInReview } from '../data/mcp-mutations';
import type { McpRequestRepository } from '../db/mcp-requests';
import type { Topic } from '../../shared/data/topics';
import {
  createPluginHost,
  type PluginHost,
  type PluginProcess,
} from '../plugins/host';
import { errorMessage } from '../../shared/errors';

/** The plugins that ship with Relay, each built to .vite/build/plugins/<id>.cjs. */
const BUILT_IN: unknown[] = [worklogsCsv];

export function registerPlugins(
  { commands, stores, outbound, errors: errorLog, scope }: AppContext,
  deps: {
    queries: Queries;
    write: Write;
    /** Approval requests: a plugin's asked write waits there. */
    requests: McpRequestRepository;
    changed: (topics: Topic[]) => void;
  },
) {
  const manifests: PluginManifest[] = [];
  for (const raw of BUILT_IN) {
    try {
      manifests.push(parseManifest(raw));
    } catch (error) {
      console.warn(
        `A built-in plugin’s manifest is wrong: ${errorMessage(error)}`,
      );
    }
  }
  const errors = new Map<string, string>();
  /** Plugins whose process crashed or hung, and why, until restarted. */
  const stopped = new Map<string, string>();
  // Every plugin today ships with Relay: on, with what its manifest asks.
  const builtIn = (_manifest: PluginManifest) => true;
  const accessOf = (manifest: PluginManifest) =>
    grantedAccess(
      manifest,
      stores.get('app.preferences').pluginAccess[manifest.id],
      builtIn(manifest),
    );
  const list = (): PluginInfo[] =>
    manifests.map((manifest) => ({
      manifest,
      access: accessOf(manifest),
      builtIn: builtIn(manifest),
      error: errors.get(manifest.id) ?? null,
      stopped: stopped.get(manifest.id) ?? null,
    }));
  stores.define('plugins.list', list());
  const publish = () => stores.set('plugins.list', list());

  const exportsDir = (plugin: string) =>
    path.join(app.getPath('userData'), 'exports', plugin);
  // A plugin has no window: the dialog is the focused one's sheet. The
  // file goes through outbound, so demo mode records it instead.
  const saveFile = async (file: PluginFile) => {
    const filePath = await pickToSave(
      { defaultPath: file.name },
      BrowserWindow.getFocusedWindow(),
    );
    if (!filePath) return null;
    await outbound.writeFiles([
      { path: filePath, content: file.contents, mode: 0o644 },
    ]);
    return filePath;
  };

  const hosts = new Map<string, PluginHost>();
  // A plugin's runs a window started (a click, ⌘K), going now: its writes
  // meanwhile are the user's, an undo step each.
  const windowRuns = new Map<string, number>();
  const fromWindow = (id: string) => (windowRuns.get(id) ?? 0) > 0;
  const hostOf = (manifest: PluginManifest) => {
    const known = hosts.get(manifest.id);
    if (known) return known;
    const bridge = createPluginBridge({
      manifest,
      access: () => accessOf(manifest),
      // The rows alone: a query answers a snapshot (`{ data, syncedAt }`),
      // Triage's suggestions and the handover as a promise.
      query: async (name, params) =>
        (await runQuery(deps.queries, name, params)).data,
      // An undo step while a window's run goes (the user made it); from
      // a tool or automation, never, as with MCP.
      mutate: (name, params) =>
        deps.write(name, params, { record: fromWindow(manifest.id) }),
      // As automation runs it: no window, never an undo step of the user's.
      run: async (id, params) =>
        (await commands.run(id, params as never, null)) ?? null,
      allowJiraSearch: () => stores.get('app.preferences').allowJiraSearch,
      askBeforeChanges: () => stores.get('app.preferences').askBeforeChanges,
      ask: (call, summary) =>
        askInReview(
          { requests: deps.requests, changed: deps.changed },
          {
            asker: { id: `plugin:${manifest.id}`, label: manifest.name },
            tool: 'mutation' in call ? call.mutation : call.command,
            args: call.params,
            call,
            summary,
          },
        ).id,
      toast: (message, sticky) =>
        void commands.run(
          'app.toast',
          { message, ...(sticky ? { sticky } : {}) },
          null,
        ),
      openFile: async (file) => {
        const target = path.join(exportsDir(manifest.id), file.name);
        await outbound.writeFiles([
          { path: target, content: file.contents, mode: 0o644 },
        ]);
        return outbound.openPath(target);
      },
      saveFile,
    });
    const host = createPluginHost({
      plugin: manifest.id,
      fork: () =>
        utilityProcess.fork(path.join(__dirname, 'plugin-host.cjs'), [], {
          serviceName: `Relay Plugin: ${manifest.name}`,
        }) as unknown as PluginProcess,
      code: () =>
        readFileSync(
          path.join(__dirname, 'plugins', `${manifest.id}.cjs`),
          'utf8',
        ),
      bridge,
      onStopped: (reason) => {
        errorLog.record({
          source: 'plugin',
          command: manifest.name,
          message: reason,
          ref: errorRefs.plugin(manifest.id),
          details: { plugin: manifest.id, crashed: true },
        });
        stopped.set(manifest.id, reason);
        publish();
      },
    });
    hosts.set(manifest.id, host);
    return host;
  };

  commands.handle(
    'plugins.run',
    async ({ command, params, context, origin }, from) => {
      const named = splitPluginCommandId(command);
      const manifest = manifests.find((m) => m.id === named?.plugin);
      if (!named || !manifest?.commands.some((c) => c.name === named.name))
        throw new Error(`No plugin command ${command}.`);
      if (accessOf(manifest) === 'off')
        throw new Error(
          `${manifest.name} is off: turn it on in Settings › Access.`,
        );
      if (stopped.has(manifest.id))
        throw new Error(
          `${manifest.name} stopped: restart it in Settings › Access.`,
        );
      const byWindow = !!from.window && origin !== 'tool';
      if (byWindow)
        windowRuns.set(manifest.id, (windowRuns.get(manifest.id) ?? 0) + 1);
      try {
        const result = await hostOf(manifest).run(named.name, {
          params: params ?? null,
          ...(context === undefined ? {} : { context: context as never }),
          origin: origin ?? (from.window ? 'window' : 'automation'),
        });
        if (errors.delete(manifest.id)) publish();
        return result;
      } catch (error) {
        errorLog.record({
          source: 'plugin',
          command,
          message: errorMessage(error),
          ref: errorRefs.plugin(manifest.id),
          details: { plugin: manifest.id },
        });
        errors.set(manifest.id, errorMessage(error));
        publish();
        void commands.run(
          'app.toast',
          {
            message: `${manifest.name}: ${errorMessage(error)}`,
          },
          from.window,
        );
        throw error;
      } finally {
        if (byWindow)
          windowRuns.set(manifest.id, (windowRuns.get(manifest.id) ?? 1) - 1);
      }
    },
  );

  commands.handle('plugins.setAccess', async ({ plugin, access }, origin) => {
    const manifest = manifests.find((m) => m.id === plugin);
    if (!manifest) throw new Error(`No plugin ${plugin}.`);
    const granted = grantedAccess(manifest, access);
    const current = stores.get('app.preferences').pluginAccess;
    if (granted === 'off') {
      hosts.get(plugin)?.stop();
      // Turned off and on again is a fresh start.
      if (stopped.delete(plugin)) publish();
    }
    await commands.run(
      'settings.set',
      {
        key: 'pluginAccess',
        value: { ...current, [plugin]: granted },
      },
      origin.window,
    );
  });

  commands.handle('plugins.restart', ({ plugin }) => {
    if (!manifests.some((m) => m.id === plugin))
      throw new Error(`No plugin ${plugin}.`);
    // Its process is already gone; the next command starts a new one.
    hosts.get(plugin)?.stop();
    errorLog.resolve(errorRefs.plugin(plugin), 'restarted');
    if (stopped.delete(plugin)) publish();
    if (errors.delete(plugin)) publish();
  });

  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = list();
    if (!isEqual(next, stores.get('plugins.list')))
      stores.set('plugins.list', next);
  });

  const stop = () => {
    for (const host of hosts.values()) host.stop();
  };
  // A plugin's calls reach the account that started it.
  scope.add(stop);
  return { stop };
}
