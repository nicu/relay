// Plugins (docs/plugins.md): the built-in ones' manifests, what each may do
// (preference `pluginAccess`, store `plugins.list`), and running their
// commands, each plugin in its own utility process (plugins/host.ts) behind
// the bridge that checks its every call (plugins/bridge.ts).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, utilityProcess } from 'electron';
import {
  grantedAccess,
  parseManifest,
  pluginCommandId,
  splitPluginCommandId,
  type PluginInfo,
  type PluginManifest,
} from '../../shared/plugins/manifest';
import type { PluginFile, PluginToast } from '../../shared/plugins/api';
import { pluginAsksOf, type PluginAnswers } from '../../shared/plugins/forms';
import {
  pluginViewKeys,
  pluginViewOf,
  type PluginViewData,
} from '../../shared/plugins/views';
import type { Issue } from '../../shared/data/models';
import {
  checkPluginSetting,
  pluginSettingValues,
  slotResultOf,
} from '../../shared/plugins/slots';
import type { MutationName } from '../../shared/data/mutations';
import { isEqual } from '../../shared/equal';
import worklogsCsv from '../../plugins/worklogs-csv/plugin.json';
import issueTools from '../../plugins/issue-tools/plugin.json';
import type { AppContext } from '../core/context';
import type { Write } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import { createPluginBridge } from '../plugins/bridge';
import {
  createPluginHost,
  type PluginHost,
  type PluginProcess,
} from '../plugins/host';

/** The plugins that ship with Relay, each built to .vite/build/plugins/<id>.cjs. */
const BUILT_IN: unknown[] = [worklogsCsv, issueTools];

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Answers from outside typed code: text or true/false, by key. */
function answersOf(raw: unknown): PluginAnswers | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return undefined;
  const answers: PluginAnswers = {};
  for (const [key, value] of Object.entries(raw).slice(0, 50)) {
    if (typeof value === 'boolean') answers[key] = value;
    else if (typeof value === 'string') answers[key] = value.slice(0, 10_000);
  }
  return answers;
}

/** What a write a plugin asks to make says in Ask before writing's dialog. */
function writeSummary(name: MutationName, params: unknown) {
  const given = (params ?? {}) as { key?: unknown; keys?: unknown };
  // `issueSetField` → "issue set field".
  const words = name
    .replace(/([A-Z])/g, ' $1')
    .toLowerCase()
    .trim();
  if (typeof given.key === 'string') return `${words} on ${given.key}`;
  if (!Array.isArray(given.keys)) return words;
  const more = given.keys.length > 5 ? '…' : '';
  return `${words} on ${given.keys.slice(0, 5).join(', ')}${more}`;
}

export function registerPlugins(
  { commands, stores, outbound, secrets }: AppContext,
  deps: { queries: Queries; write: Write },
) {
  const manifests: PluginManifest[] = [];
  for (const raw of BUILT_IN) {
    try {
      manifests.push(parseManifest(raw));
    } catch (error) {
      console.warn(
        `A built-in plugin's manifest is wrong: ${messageOf(error)}`,
      );
    }
  }
  const errors = new Map<string, string>();
  /** Plugins whose process crashed or hung, and why, until restarted. */
  const stopped = new Map<string, string>();
  const prefs = () => stores.get('app.preferences');
  const accessOf = (manifest: PluginManifest) =>
    grantedAccess(manifest, prefs().pluginAccess[manifest.id]);
  const secretName = (plugin: string, key: string) =>
    `plugin.${plugin}.${key}` as const;
  const readSecret = (plugin: string, key: string) => {
    try {
      return secrets.get(secretName(plugin, key));
    } catch {
      // The keychain refused (locked, or the user said no): none to read.
      return null;
    }
  };
  /** Which secrets are stored, read once each and kept: never their values. */
  const storedSecrets = new Map<string, boolean>();
  const secretStored = (plugin: string, key: string) => {
    const name = secretName(plugin, key);
    if (!storedSecrets.has(name))
      storedSecrets.set(name, readSecret(plugin, key) !== null);
    return storedSecrets.get(name)!;
  };
  const list = (): PluginInfo[] =>
    manifests.map((manifest) => ({
      manifest,
      access: accessOf(manifest),
      error: errors.get(manifest.id) ?? null,
      stopped: stopped.get(manifest.id) ?? null,
      settings: pluginSettingValues(
        manifest.settings,
        prefs().pluginSettings[manifest.id],
      ),
      secrets: manifest.settings
        .filter(
          (field) =>
            field.type === 'secret' && secretStored(manifest.id, field.key),
        )
        .map((field) => field.key),
      writesAllowed: prefs().pluginWritesAllowed.includes(manifest.id),
    }));
  stores.define('plugins.list', list());
  const publish = () => stores.set('plugins.list', list());

  const exportsDir = (plugin: string) =>
    path.join(app.getPath('userData'), 'exports', plugin);
  const saveFile = async (file: PluginFile) => {
    const window = BrowserWindow.getFocusedWindow();
    const options = { defaultPath: file.name };
    const { canceled, filePath } = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return null;
    writeFileSync(filePath, file.contents, 'utf8');
    return filePath;
  };

  /**
   * Ask before writing (on unless the user said "Don't ask again" for this
   * plugin): one question per command run, so a command changing several
   * issues asks once. `running` counts each plugin's runs; an answer holds
   * until they've all finished.
   */
  const running = new Map<string, number>();
  const allowedRun = new Set<string>();
  const asking = new Map<string, Promise<boolean>>();
  const allowWrite = async (
    manifest: PluginManifest,
    name: MutationName,
    params: unknown,
  ) => {
    if (prefs().pluginWritesAllowed.includes(manifest.id)) return true;
    if (allowedRun.has(manifest.id)) return true;
    const pending = asking.get(manifest.id);
    if (pending) return pending;
    const question = (async () => {
      const window = BrowserWindow.getFocusedWindow();
      const options = {
        type: 'question' as const,
        buttons: ['Allow', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
        message: `Let ${manifest.name} change your Jira data?`,
        detail: `It wants to ${writeSummary(name, params)}. The change goes to Jira.`,
        checkboxLabel: `Don’t ask again for ${manifest.name}`,
      };
      const { response, checkboxChecked } = window
        ? await dialog.showMessageBox(window, options)
        : await dialog.showMessageBox(options);
      const allowed = response === 0;
      if (allowed && (running.get(manifest.id) ?? 0) > 0)
        allowedRun.add(manifest.id);
      if (allowed && checkboxChecked)
        await commands.run('plugins.setAskBeforeWrite', {
          plugin: manifest.id,
          ask: false,
        });
      return allowed;
    })();
    asking.set(manifest.id, question);
    try {
      return await question;
    } finally {
      asking.delete(manifest.id);
    }
  };

  /** A plugin's toast: an action runs one of its own commands. */
  const showToast = (manifest: PluginManifest, toast: PluginToast) =>
    commands.run('app.toast', {
      message: toast.message,
      ...(toast.action
        ? {
            action: {
              label: toast.action.title,
              command: 'plugins.run' as const,
              params: {
                command: pluginCommandId(manifest.id, toast.action.command),
                ...(toast.action.params ? { params: toast.action.params } : {}),
              },
            },
          }
        : {}),
    });
  /** The progress toast each plugin shows, by its id, until its runs end. */
  const progressShown = new Map<string, number>();
  const endProgress = (plugin: string) => {
    const id = progressShown.get(plugin);
    progressShown.delete(plugin);
    // Only its own: a toast shown since (the command's result) stays.
    if (id !== undefined && stores.get('app.toast')?.id === id)
      void commands.run('app.dismissToast', undefined);
  };

  const hosts = new Map<string, PluginHost>();
  const hostOf = (manifest: PluginManifest) => {
    const known = hosts.get(manifest.id);
    if (known) return known;
    const bridge = createPluginBridge({
      manifest,
      access: () => accessOf(manifest),
      // The rows alone: a query answers a snapshot (`{ data, syncedAt }`),
      // product knowledge's as a promise.
      query: async (name, params) =>
        (await runQuery(deps.queries, name, params)).data,
      // Never an undo step: the user didn't make it, as with MCP.
      mutate: (name, params) => deps.write(name, params, { record: false }),
      toast: (toast) => void showToast(manifest, toast),
      progress: (progress) =>
        void (async () => {
          await commands.run('app.toast', {
            message: progress.message,
            sticky: true,
            progress: { done: progress.done, total: progress.total },
          });
          const shown = stores.get('app.toast');
          if (shown) progressShown.set(manifest.id, shown.id);
        })(),
      openFile: async (file) => {
        const dir = exportsDir(manifest.id);
        mkdirSync(dir, { recursive: true });
        const target = path.join(dir, file.name);
        writeFileSync(target, file.contents, 'utf8');
        return outbound.openPath(target);
      },
      saveFile,
      allowWrite: (name, params) => allowWrite(manifest, name, params),
      setting: (key) => {
        const field = manifest.settings.find((f) => f.key === key);
        if (!field) return null;
        if (field.type === 'secret') return readSecret(manifest.id, key);
        return (
          pluginSettingValues([field], prefs().pluginSettings[manifest.id])[
            key
          ] ?? null
        );
      },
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
        stopped.set(manifest.id, reason);
        publish();
      },
    });
    hosts.set(manifest.id, host);
    return host;
  };

  const manifestOf = (plugin: string) => {
    const manifest = manifests.find((m) => m.id === plugin);
    if (!manifest) throw new Error(`No plugin ${plugin}.`);
    return manifest;
  };
  const fieldOf = (manifest: PluginManifest, key: string) => {
    const field = manifest.settings.find((f) => f.key === key);
    if (!field) throw new Error(`${manifest.name} has no setting ${key}.`);
    return field;
  };

  /** A plugin's command, by its app-wide id; throws when there's none. */
  const commandOf = (command: string) => {
    const named = splitPluginCommandId(command);
    const manifest = manifests.find((m) => m.id === named?.plugin);
    if (!named || !manifest?.commands.some((c) => c.name === named.name))
      throw new Error(`No plugin command ${command}.`);
    return { manifest, name: named.name };
  };

  /** Runs it, counting the plugin's runs (Ask before writing's, progress's). */
  const counted = async <T>(
    manifest: PluginManifest,
    run: () => Promise<T>,
  ) => {
    running.set(manifest.id, (running.get(manifest.id) ?? 0) + 1);
    try {
      return await run();
    } finally {
      const left = (running.get(manifest.id) ?? 1) - 1;
      running.set(manifest.id, left);
      if (left === 0) {
        allowedRun.delete(manifest.id);
        endProgress(manifest.id);
      }
    }
  };

  commands.handle(
    'plugins.run',
    async ({ command, params, context, answers }, from) => {
      const { manifest, name } = commandOf(command);
      const given = answersOf(answers);
      const result = await counted(manifest, () =>
        runPlugin(manifest, name, { params, context, answers: given }, from),
      );
      // A form (`{ asks }`): a window shows it, anyone else answers it.
      const asks = pluginAsksOf(result);
      if (!asks) return result;
      if (from.window)
        void commands.run('plugins.ask', {
          command,
          ...(params === undefined ? {} : { params }),
          ...(context === undefined ? {} : { context }),
          asks,
          ...(given ? { answers: given } : {}),
        });
      return { asks };
    },
  );

  commands.handle('plugins.view', async ({ view, filter }, from) => {
    const named = splitPluginCommandId(view);
    const manifest = manifests.find((m) => m.id === named?.plugin);
    const spec = manifest?.views.find((v) => v.name === named?.name);
    if (!manifest || !spec) throw new Error(`No plugin view ${view}.`);
    const raw = await counted(manifest, () =>
      runPlugin(
        manifest,
        spec.command,
        { context: filter === undefined ? {} : { filter } },
        from,
      ),
    );
    const shaped = pluginViewOf(raw, filter);
    // Its issues as the app holds them, so they draw as My work's rows.
    const issues: Record<string, Issue> = {};
    for (const key of pluginViewKeys(shaped)) {
      const fields = (await runQuery(deps.queries, 'issueFields', { key }))
        .data;
      if (fields) issues[key] = fields.issue;
    }
    return { ...shaped, issues } satisfies PluginViewData;
  });

  const runPlugin = async (
    manifest: PluginManifest,
    name: string,
    {
      params,
      context,
      answers,
    }: { params?: unknown; context?: unknown; answers?: PluginAnswers },
    from: { window: unknown },
  ) => {
    if (accessOf(manifest) === 'off')
      throw new Error(
        `${manifest.name} is off: turn it on in Settings › Plugins.`,
      );
    if (stopped.has(manifest.id))
      throw new Error(
        `${manifest.name} stopped: restart it in Settings › Plugins.`,
      );
    try {
      const result = await hostOf(manifest).run(name, {
        params: params ?? null,
        ...(context === undefined ? {} : { context: context as never }),
        ...(answers ? { answers } : {}),
        origin: from.window ? 'window' : 'automation',
      });
      if (errors.delete(manifest.id)) publish();
      return result;
    } catch (error) {
      errors.set(manifest.id, messageOf(error));
      publish();
      void commands.run('app.toast', {
        message: `${manifest.name}: ${messageOf(error)}`,
      });
      throw error;
    }
  };

  commands.handle('plugins.setAccess', async ({ plugin, access }) => {
    const manifest = manifests.find((m) => m.id === plugin);
    if (!manifest) throw new Error(`No plugin ${plugin}.`);
    const granted = grantedAccess(manifest, access);
    const current = stores.get('app.preferences').pluginAccess;
    if (granted === 'off') {
      hosts.get(plugin)?.stop();
      // Turned off and on again is a fresh start.
      if (stopped.delete(plugin)) publish();
    }
    await commands.run('settings.set', {
      key: 'pluginAccess',
      value: { ...current, [plugin]: granted },
    });
  });

  commands.handle('plugins.setSetting', async ({ plugin, key, value }) => {
    const manifest = manifestOf(plugin);
    const checked = checkPluginSetting(fieldOf(manifest, key), value);
    const all = prefs().pluginSettings;
    await commands.run('settings.set', {
      key: 'pluginSettings',
      value: { ...all, [plugin]: { ...all[plugin], [key]: checked } },
    });
  });

  commands.handle('plugins.setSecret', ({ plugin, key, value }) => {
    const manifest = manifestOf(plugin);
    if (fieldOf(manifest, key).type !== 'secret')
      throw new Error(`${key} isn’t one of ${manifest.name}’s secrets.`);
    const name = secretName(plugin, key);
    const text = typeof value === 'string' ? value.trim() : '';
    if (text) secrets.set(name, text);
    else secrets.delete(name);
    storedSecrets.set(name, !!text);
    publish();
  });

  commands.handle('plugins.setAskBeforeWrite', async ({ plugin, ask }) => {
    manifestOf(plugin);
    const allowed = prefs().pluginWritesAllowed.filter((id) => id !== plugin);
    await commands.run('settings.set', {
      key: 'pluginWritesAllowed',
      value: ask ? allowed : [...allowed, plugin],
    });
  });

  commands.handle('plugins.copyAs', async ({ command, keys }) => {
    const named = splitPluginCommandId(command);
    const manifest = manifests.find((m) => m.id === named?.plugin);
    if (
      !manifest?.contributions.some(
        (c) => c.slot === 'copy.transform' && c.command === named?.name,
      )
    )
      throw new Error(`${command} is no format to copy issues in.`);
    const text = slotResultOf(
      'copy.transform',
      await commands.run('plugins.run', { command, context: { keys } }),
    );
    if (text) await commands.run('app.copyText', { text });
    return text;
  });

  commands.handle('plugins.restart', ({ plugin }) => {
    if (!manifests.some((m) => m.id === plugin))
      throw new Error(`No plugin ${plugin}.`);
    // Its process is already gone; the next command starts a new one.
    hosts.get(plugin)?.stop();
    if (stopped.delete(plugin)) publish();
    if (errors.delete(plugin)) publish();
  });

  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = list();
    if (!isEqual(next, stores.get('plugins.list')))
      stores.set('plugins.list', next);
  });

  return {
    stop: () => {
      for (const host of hosts.values()) host.stop();
    },
  };
}
