// Plugins (docs/plugins.md): the built-in ones' manifests and those copied
// into the plugins folder (plugins/install.ts, read again on Refresh), what each may do
// (preference `pluginAccess`, store `plugins.list`), and running their
// commands, each plugin in its own utility process (plugins/host.ts) behind
// the bridge that checks its every call (plugins/bridge.ts).

import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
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
import {
  cleanPluginSettings,
  missingSettings,
  PLUGIN_DATA_LIMIT,
  pluginSettings,
  settingName,
  type PluginSettingValues,
} from '../../shared/plugins/settings';
import { isEqual } from '../../shared/equal';
import statusWalk from '../../../examples/status-walk/plugin.json';
import invoice from '../../../examples/invoice/plugin.json';
import type { AppContext } from '../core/context';
import { errorRefs } from '../errors/log';
import type { Write } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import {
  createPluginBridge,
  opensInItsApp,
  type PluginDecision,
} from '../plugins/bridge';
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
  MAX_PICTURED_PAGES,
  pagePicture,
  pagePictures,
  pdfPageCount,
  printPdf,
} from '../windows/print-pdf';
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

/** The biggest file a `file` setting hands a plugin. */
const MAX_SETTING_FILE = 1024 * 1024;

/** The plugins that ship with Relay, each built to .vite/build/plugins/<id>.cjs. */
const BUILT_IN: unknown[] = [statusWalk, invoice];

export function registerPlugins(
  {
    commands,
    stores,
    outbound,
    errors: errorLog,
    scope,
    db,
    settings,
    appSettings,
  }: AppContext,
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
  /**
   * Where a plugin's `file` settings are: an installed one's own folder; a
   * built-in's, its id's folder in the plugins folder.
   */
  const filesOf = (id: string) =>
    builtInIds.has(id) ? path.join(installedDir, id) : folderOf(id);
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

  // Each plugin's settings (its dialog, Settings › Plugins) and what it
  // keeps of its own (`relay.data`), both where its manifest says
  // (`settingsScope`): app.db, or the open account's database (this runs
  // again for each account opened).
  const keptIn = (manifest: PluginManifest) =>
    manifest.settingsScope === 'workspace' ? settings : appSettings;
  const kept = () =>
    Object.fromEntries(
      manifests.flatMap((manifest) => {
        const values = keptIn(manifest).get('plugins.settings')?.[manifest.id];
        return values ? [[manifest.id, values]] : [];
      }),
    );
  stores.define('plugins.settings', kept());
  const storedSettings = (plugin: string) =>
    stores.get('plugins.settings')[plugin];
  /**
   * Its settings as the plugin gets them: a `file`'s as the text of that
   * file in its folder, '' while it isn't there.
   */
  const settingsFor = async (
    manifest: PluginManifest,
  ): Promise<PluginSettingValues> => {
    const values = pluginSettings(manifest, storedSettings(manifest.id));
    for (const field of manifest.settings) {
      if (field.kind !== 'file' || !field.file) continue;
      const file = path.join(filesOf(manifest.id), field.file);
      values[field.key] = '';
      try {
        if ((await stat(file)).size > MAX_SETTING_FILE)
          throw new Error('it’s over 1 MB');
        values[field.key] = await readFile(file, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw new Error(
          `${manifest.name} can’t read ${field.file} in its folder: ${errorMessage(error)}.`,
        );
      }
    }
    return values;
  };
  const dataOf = (manifest: PluginManifest) =>
    keptIn(manifest).get('plugins.data')?.[manifest.id] ?? {};
  const keepData = (manifest: PluginManifest, key: string, value: unknown) => {
    const kept = { ...dataOf(manifest) };
    if (value === null) delete kept[key];
    else kept[key] = value;
    if (JSON.stringify(kept).length > PLUGIN_DATA_LIMIT)
      throw new Error(
        `What a plugin keeps is at most ${PLUGIN_DATA_LIMIT / 1024} KB.`,
      );
    const where = keptIn(manifest);
    where.set('plugins.data', {
      ...where.get('plugins.data'),
      [manifest.id]: kept,
    });
  };
  const manifestOf = (plugin: string) => {
    const manifest = manifests.find((one) => one.id === plugin);
    if (!manifest) throw new Error(`No plugin ${plugin}.`);
    return manifest;
  };

  commands.handle('plugins.saveSettings', ({ plugin, values }) => {
    const manifest = manifestOf(plugin);
    const where = keptIn(manifest);
    where.set('plugins.settings', {
      ...where.get('plugins.settings'),
      [plugin]: cleanPluginSettings(manifest, values),
    });
    stores.set('plugins.settings', kept());
  });
  const exportsDir = (plugin: string) =>
    path.join(app.getPath('userData'), 'exports', plugin);
  // A plugin has no window: the dialog is the focused one's sheet. The
  // file goes through outbound, so demo mode records it instead.
  /** What's written: its text, or the PDF its page prints to. */
  const contentOf = (file: PluginFile) =>
    file.as === 'pdf' ? printPdf(file.contents) : file.contents;
  const saveFile = async (file: PluginFile) => {
    const filePath = await pickToSave(
      { defaultPath: file.name },
      BrowserWindow.getFocusedWindow(),
    );
    if (!filePath) return null;
    await outbound.writeFiles([
      { path: filePath, content: await contentOf(file), mode: 0o644 },
    ]);
    return filePath;
  };

  // What a plugin exported, by name in its exports folder: the viewer's
  // Save as…. A name is never a path.
  const exportedPath = async (plugin: string, name: string) => {
    const manifest = manifestOf(plugin);
    if (path.basename(name) !== name || name.startsWith('.'))
      throw new Error(`${manifest.name} exported no ${name}.`);
    const target = path.join(exportsDir(manifest.id), name);
    const found = await stat(target).catch(() => null);
    if (!found?.isFile()) throw new Error(`${name} is gone: make it again.`);
    return target;
  };
  commands.handle('plugins.saveExport', async ({ plugin, name }) => {
    const source = await exportedPath(plugin, name);
    const filePath = await pickToSave(
      { defaultPath: name },
      BrowserWindow.getFocusedWindow(),
    );
    if (!filePath) return { cancelled: true as const };
    await outbound.writeFiles([
      { path: filePath, content: await readFile(source), mode: 0o644 },
    ]);
    return { saved: filePath };
  });

  const hosts = new Map<string, PluginHost>();
  // A plugin's runs a window started (a click, ⌘K), going now: its writes
  // meanwhile are the user's, an undo step each.
  /**
   * A plugin's runs a window started, going now, latest last: where its
   * asks open, what the user started (its first ask's words), and whether
   * they approved it (its later writes then ask no more). Its calls name no
   * run, so they go to the latest; one ending leaves the others as they are.
   */
  const windowRuns = new Map<
    string,
    { window: BrowserWindow; what: string; approved: boolean }[]
  >();
  const latestRun = (id: string) => windowRuns.get(id)?.at(-1);
  const fromWindow = (id: string) => latestRun(id) !== undefined;
  /**
   * Runs gone to the Move dialog, by the token its re-run brings back
   * (`resume`): their plugin, and whether the user had approved them.
   */
  const resumed = new Map<string, { plugin: string; approved: boolean }>();

  // Decisions still awaited: the account closing turns each down.
  const awaited = new Set<() => void>();
  scope.add(() => {
    for (const end of awaited) end();
  });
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
      const finish = (decided: PluginDecision) => {
        stop();
        awaited.delete(closed);
        resolve(decided);
      };
      const check = () => {
        const decided = settled();
        if (decided) finish(decided);
      };
      const closed = () => finish({ approved: false });
      if (scope.closed) return resolve({ approved: false });
      const stop = onWritten(db, ['mcp_requests'], check);
      awaited.add(closed);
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
        const run = latestRun(manifest.id);
        if (!run || run.window.isDestroyed()) return null;
        void commands.run('changes.review', { id: requestId }, run.window);
        return decision(requestId);
      },
      windowRun: () => latestRun(manifest.id) ?? null,
      toast: (message, sticky) =>
        void commands.run(
          'app.toast',
          { message, ...(sticky ? { sticky } : {}) },
          null,
        ),
      openFile: async (file) => {
        const target = path.join(exportsDir(manifest.id), file.name);
        const content = await contentOf(file);
        await outbound.writeFiles([{ path: target, content, mode: 0o644 }]);
        // A PDF a click made opens in Relay's viewer, in that window; from
        // anywhere else (MCP, automation) in the system's app for it.
        const run = latestRun(manifest.id);
        if (file.as === 'pdf' && run && !run.window.isDestroyed()) {
          const pictures = await pagePictures(
            file.contents,
            Math.min(pdfPageCount(content as Uint8Array), MAX_PICTURED_PAGES),
          );
          void commands.run(
            'plugins.showExport',
            {
              plugin: manifest.id,
              name: file.name,
              title: manifest.name,
              pages: pictures.map(
                (png) =>
                  `data:image/png;base64,${Buffer.from(png).toString('base64')}`,
              ),
            },
            run.window,
          );
          return '';
        }
        // Only a kind that runs nothing opens; any other (a script, a
        // shortcut) is shown in its folder.
        if (!opensInItsApp(file.name)) {
          outbound.showItemInFolder(target);
          return '';
        }
        return outbound.openPath(target);
      },
      saveFile,
      settings: () => settingsFor(manifest),
      data: {
        get: (key) => dataOf(manifest)[key],
        set: (key, value) => keepData(manifest, key, value),
      },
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

  // A choice setting's previews (its dialog's Preview): the plugin draws
  // each choice's page with sample data; each page is drawn as a picture
  // once and kept by what's on it, so a changed template draws again.
  const previewsDir = (plugin: string) =>
    path.join(app.getPath('userData'), 'previews', plugin);
  commands.handle('plugins.previews', async ({ plugin, key }) => {
    const manifest = manifestOf(plugin);
    const field = manifest.settings.find(
      (one) => one.key === key && one.preview,
    );
    if (!field) throw new Error(`${manifest.name} has no previews of ${key}.`);
    if (accessOf(manifest) === 'off')
      throw new Error(
        `${manifest.name} is off: turn it on in Settings › Plugins.`,
      );
    const pages = (await hostOf(manifest).run(`preview:${key}`, {
      params: null,
      origin: 'window',
    })) as Record<string, unknown> | null;
    const previews: { choice: string; image: string }[] = [];
    for (const choice of field.choices ?? []) {
      const html = pages?.[choice];
      if (typeof html !== 'string' || !html.trim()) continue;
      const name = createHash('sha256').update(html).digest('hex').slice(0, 32);
      const file = path.join(previewsDir(manifest.id), `${name}.png`);
      let png: Uint8Array;
      try {
        png = await readFile(file);
      } catch {
        png = await pagePicture(html);
        await outbound.writeFiles([{ path: file, content: png, mode: 0o644 }]);
      }
      previews.push({
        choice,
        image: `data:image/png;base64,${Buffer.from(png).toString('base64')}`,
      });
    }
    return { previews };
  });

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
      // Not set up yet: from a window, its settings dialog, and once saved
      // this same run; from anywhere else, it says so. A command that reads
      // no settings (`"setup": false`) runs anyway.
      const spec = manifest.commands.find((c) => c.name === named.name);
      const missing = spec?.withoutSetup
        ? []
        : missingSettings(manifest, storedSettings(manifest.id));
      if (missing.length) {
        if (!byWindow)
          throw new Error(
            `${manifest.name} isn’t set up yet: open its settings in Relay (Settings › Plugins).`,
          );
        void commands.run(
          'plugins.settings',
          {
            plugin: manifest.id,
            then: {
              call: {
                id: 'plugins.run',
                params: { command, params, context, origin },
              },
            },
          },
          from.window,
        );
        return { needsSetup: missing.map(settingName) };
      }
      let ownRun:
        | { window: BrowserWindow; what: string; approved: boolean }
        | undefined;
      if (byWindow) {
        const title = spec?.title ?? named.name;
        const key = keyOf(context, params);
        const what = `${title.charAt(0).toLowerCase()}${title.slice(1)}`;
        // Back from the Move dialog: approved then, approved still.
        const before = resume ? resumed.get(resume) : undefined;
        if (resume) resumed.delete(resume);
        ownRun = {
          window: from.window!,
          what: key ? `${what} (${key})` : what,
          approved: before?.plugin === manifest.id && before.approved,
        };
        windowRuns.set(manifest.id, [
          ...(windowRuns.get(manifest.id) ?? []),
          ownRun,
        ]);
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
            approved: ownRun?.approved ?? false,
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
        if (ownRun) {
          const left = (windowRuns.get(manifest.id) ?? []).filter(
            (r) => r !== ownRun,
          );
          if (left.length) windowRuns.set(manifest.id, left);
          else windowRuns.delete(manifest.id);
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
  // The plugins folder, or one plugin's there (its `file` settings).
  commands.handle('plugins.openFolder', async (params) => {
    const plugin = params?.plugin;
    const dir = plugin ? filesOf(manifestOf(plugin).id) : installedDir;
    mkdirSync(dir, { recursive: true });
    const failed = await outbound.openPath(dir);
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
