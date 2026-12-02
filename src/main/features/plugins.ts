// Plugins (docs/plugins.md): the built-in ones' manifests and those copied
// into the plugins folder (plugins/install.ts, read again on Refresh), what each may do
// (preference `pluginAccess`, store `plugins.list`), and running their
// commands, each plugin in its own utility process (plugins/host.ts) behind
// the bridge that checks its every call (plugins/bridge.ts).

import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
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
import type { PluginFile, PluginMoveAsks } from '../../shared/plugins/api';
import { isEqual } from '../../shared/equal';
import worklogsCsv from '../../../examples/worklogs-csv/plugin.json';
import statusWalk from '../../../examples/status-walk/plugin.json';
import type { AppContext } from '../core/context';
import { errorRefs } from '../errors/log';
import type { Write } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import { createPluginBridge, type PluginDecision } from '../plugins/bridge';
import { onWritten } from '../db/tables';
import { askInReview } from '../data/mcp-mutations';
import type { McpRequestRepository } from '../db/mcp-requests';
import {
  createPluginHost,
  type PluginHost,
  type PluginProcess,
} from '../plugins/host';
import { errorMessage } from '../../shared/errors';
import { builtPluginCode } from '../plugins/built';
import {
  installedCode,
  installedPlugins,
  type InstalledPlugin,
} from '../plugins/install';

/** The issue a plugin's run is about: its slot context's `key`, else its params'. */
const keyOf = (...from: unknown[]): string | null => {
  for (const one of from) {
    const key = (one as { key?: unknown } | null | undefined)?.key;
    if (typeof key === 'string') return key.toUpperCase();
  }
  return null;
};

/** A command's answer that a move it made asks for more (`PluginMoveAsks`). */
const moveAsksOf = (result: unknown) => {
  const asks = (result as Partial<PluginMoveAsks> | null | undefined)?.moveAsks;
  return asks &&
    typeof asks.key === 'string' &&
    typeof asks.statusId === 'string'
    ? asks
    : null;
};

/** The plugins that ship with Relay, each built to .vite/build/plugins/<id>.cjs. */
const BUILT_IN: unknown[] = [worklogsCsv, statusWalk];

export function registerPlugins(
  { commands, stores, outbound, errors: errorLog, scope, db }: AppContext,
  deps: {
    queries: Queries;
    write: Write;
    /** Approval requests: a plugin's asked write waits there. */
    requests: McpRequestRepository;
  },
) {
  const builtIns: PluginManifest[] = [];
  for (const raw of BUILT_IN) {
    try {
      builtIns.push(parseManifest(raw));
    } catch (error) {
      console.warn(
        `A built-in plugin’s manifest is wrong: ${errorMessage(error)}`,
      );
    }
  }
  // Those Relay ships (examples/): off until turned on, as any plugin.
  const builtInIds: ReadonlySet<string> = new Set(builtIns.map((m) => m.id));
  const builtIn = (manifest: PluginManifest) => builtInIds.has(manifest.id);
  // Those the user copied into the plugins folder (Settings › Plugins ›
  // Open folder), each run from its folder there: off until turned on in
  // Access. One that doesn't read as a plugin is left out, on the Errors page.
  const installedDir = path.join(app.getPath('userData'), 'plugins');
  const readInstalled = () => {
    const found = installedPlugins(installedDir, builtInIds);
    for (const problem of found.problems)
      errorLog.record({
        source: 'plugin',
        command: 'plugins.openFolder',
        message: `A plugin in the plugins folder couldn’t load: ${problem}`,
        ref: errorRefs.plugin('installed'),
      });
    return found.plugins;
  };
  let installed: InstalledPlugin[] = readInstalled();
  const manifests: PluginManifest[] = [
    ...builtIns,
    ...installed.map((one) => one.manifest),
  ];
  const folderOf = (id: string) => {
    const dir = installed.find((one) => one.manifest.id === id)?.dir;
    if (!dir) throw new Error(`${id} is no longer in the plugins folder.`);
    return dir;
  };
  /** Commands running now, each with the issue it runs on (the status button's spinner). */
  const running: { plugin: string; command: string; key: string | null }[] = [];
  const errors = new Map<string, string>();
  /** Plugins whose process crashed or hung, and why, until restarted. */
  const stopped = new Map<string, string>();
  const accessOf = (manifest: PluginManifest) =>
    grantedAccess(
      manifest,
      stores.get('app.preferences').pluginAccess[manifest.id],
    );
  const list = (): PluginInfo[] =>
    manifests.map((manifest) => ({
      manifest,
      access: accessOf(manifest),
      builtIn: builtIn(manifest),
      error: errors.get(manifest.id) ?? null,
      stopped: stopped.get(manifest.id) ?? null,
      running: running
        .filter((run) => run.plugin === manifest.id)
        .map(({ command, key }) => ({ command, key })),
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
  /**
   * A plugin's run a window started, going now: where its asks open, what
   * the user started (its first ask's words), and whether they approved it
   * (its later writes then ask no more).
   */
  const windowRun = new Map<
    string,
    { window: BrowserWindow; what: string; approved: boolean }
  >();
  /**
   * Runs gone to the Move dialog, by the token its re-run brings back
   * (`resume`): their plugin, and whether the user had approved them.
   */
  const resumed = new Map<string, { plugin: string; approved: boolean }>();

  /**
   * A request's decision, once made: approved with its call's outcome (a
   * command's lands after the approval), or turned down or expired.
   */
  const decision = (requestId: string): Promise<PluginDecision> =>
    new Promise((resolve) => {
      const settled = (): PluginDecision | null => {
        const request = deps.requests.get(requestId);
        if (!request || request.status === 'pending') return null;
        if (request.status !== 'approved') return { approved: false };
        if (request.error) return { approved: true, error: request.error };
        if (request.result === undefined) return null;
        const done = request.result as { result?: unknown };
        return { approved: true, result: done.result };
      };
      const check = () => {
        const decided = settled();
        if (!decided) return;
        stop();
        resolve(decided);
      };
      const stop = onWritten(db, ['mcp_requests'], check);
      check();
    });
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
          { requests: deps.requests },
          {
            asker: { id: `plugin:${manifest.id}`, label: manifest.name },
            tool: 'mutation' in call ? call.mutation : call.command,
            args: call.params,
            call,
            summary,
          },
        ).id,
      // A click's run asks there and then, and goes on once decided.
      decided: (requestId) => {
        const run = windowRun.get(manifest.id);
        if (!run || run.window.isDestroyed()) return null;
        void commands.run('changes.review', { id: requestId }, run.window);
        return decision(requestId);
      },
      windowRun: () => windowRun.get(manifest.id) ?? null,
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
        builtIn(manifest)
          ? builtPluginCode(manifest.id)
          : installedCode(folderOf(manifest.id)),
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
    async ({ command, params, context, origin, resume }, from) => {
      const named = splitPluginCommandId(command);
      const manifest = manifests.find((m) => m.id === named?.plugin);
      if (!named || !manifest?.commands.some((c) => c.name === named.name))
        throw new Error(`No plugin command ${command}.`);
      if (accessOf(manifest) === 'off')
        throw new Error(
          `${manifest.name} is off: turn it on in Settings › Plugins.`,
        );
      if (stopped.has(manifest.id))
        throw new Error(
          `${manifest.name} stopped: restart it in Settings › Plugins.`,
        );
      const byWindow = !!from.window && origin !== 'tool';
      if (byWindow) {
        windowRuns.set(manifest.id, (windowRuns.get(manifest.id) ?? 0) + 1);
        const title =
          manifest.commands.find((c) => c.name === named.name)?.title ??
          named.name;
        const key = keyOf(context, params);
        const what = `${title.charAt(0).toLowerCase()}${title.slice(1)}`;
        // Back from the Move dialog: approved then, approved still.
        const before = resume ? resumed.get(resume) : undefined;
        if (resume) resumed.delete(resume);
        windowRun.set(manifest.id, {
          window: from.window!,
          what: key ? `${what} (${key})` : what,
          approved: before?.plugin === manifest.id && before.approved,
        });
      }
      // Running, on its issue: the status button's spinner, wherever it shows.
      const run = { plugin: manifest.id, command, key: keyOf(context, params) };
      running.push(run);
      publish();
      try {
        const result = await hostOf(manifest).run(named.name, {
          params: params ?? null,
          ...(context === undefined ? {} : { context: context as never }),
          origin: origin ?? (from.window ? 'window' : 'automation'),
        });
        if (errors.delete(manifest.id)) publish();
        // A move it made asks for more: from a window, Relay's own Move
        // dialog for it, and once it's made the same command again.
        const asks = moveAsksOf(result);
        if (asks && from.window) {
          const token = randomUUID();
          resumed.set(token, {
            plugin: manifest.id,
            approved: windowRun.get(manifest.id)?.approved ?? false,
          });
          void commands.run(
            'issues.moveWithFields',
            {
              key: asks.key,
              statusId: asks.statusId,
              then: {
                call: {
                  id: 'plugins.run',
                  params: { command, params, context, origin, resume: token },
                },
              },
            },
            from.window,
          );
        }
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
        if (byWindow) {
          windowRuns.set(manifest.id, (windowRuns.get(manifest.id) ?? 1) - 1);
          if (!fromWindow(manifest.id)) windowRun.delete(manifest.id);
        }
        running.splice(running.indexOf(run), 1);
        publish();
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

  // Settings › Plugins › Refresh: the plugins folder read again after a
  // change there (a plugin copied in, edited or deleted). Installed
  // plugins' processes stop; the next command starts each with what its
  // folder holds now.
  commands.handle('plugins.refresh', (_params, origin) => {
    for (const one of installed) {
      hosts.get(one.manifest.id)?.stop();
      hosts.delete(one.manifest.id);
      stopped.delete(one.manifest.id);
      errors.delete(one.manifest.id);
    }
    installed = readInstalled();
    manifests.splice(
      builtIns.length,
      Infinity,
      ...installed.map((one) => one.manifest),
    );
    publish();
    const names = installed.map((one) => one.manifest.name);
    void commands.run(
      'app.toast',
      {
        message: names.length
          ? `Plugins in the folder: ${names.join(', ')}.`
          : 'No plugins in the plugins folder.',
      },
      origin.window,
    );
    return { plugins: names };
  });

  // Settings › Plugins › Open folder: where plugins are copied to add them.
  commands.handle('plugins.openFolder', async () => {
    mkdirSync(installedDir, { recursive: true });
    const failed = await outbound.openPath(installedDir);
    if (failed) throw new Error(failed);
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
