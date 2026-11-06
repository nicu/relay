// The one door between a plugin and the app (docs/plugins.md › The API). Each
// `relay` call a plugin makes is checked here against what the user granted
// it, then run through the same query and mutation registries the windows
// and MCP use. Electron-free: what reaches the system is handed in.

import {
  isMutationName,
  paramsOfMutation,
  type MutationName,
  type MutationParams,
} from '../../shared/data/mutations';
import {
  isQueryName,
  paramsOfQuery,
  type QueryName,
  type QueryParams,
} from '../../shared/data/queries';
import type {
  PluginFile,
  PluginFileOutcome,
  PluginProgress,
  PluginToast,
} from '../../shared/plugins/api';
import type { PluginSettingValue } from '../../shared/plugins/slots';
import type {
  PluginAccess,
  PluginManifest,
} from '../../shared/plugins/manifest';
import { isParams } from '../core/ipc-params';
import type { PluginMethod } from './protocol';

export interface PluginBridgeDeps {
  manifest: PluginManifest;
  /** What the user granted it now (Settings › Plugins). */
  access(): PluginAccess;
  query<Q extends QueryName>(name: Q, params: QueryParams<Q>): Promise<unknown>;
  /** A write by a plugin: never recorded for undo, as MCP's aren't. */
  mutate<M extends MutationName>(name: M, params: MutationParams<M>): void;
  /**
   * Whether this write may go ahead: Ask before writing asks the user
   * (remembering "Don't ask again" per plugin); true when it doesn't ask.
   */
  allowWrite(name: MutationName, params: unknown): Promise<boolean>;
  /** Its setting by key: stored or default, a secret from the keychain; null when none. */
  setting(key: string): PluginSettingValue | null;
  /** Its toast; an action names one of its own commands (checked here). */
  toast(toast: PluginToast): void;
  /** Its progress toast, until the command running ends. */
  progress(progress: PluginProgress): void;
  /** Writes it beside the app's data and opens it; '' when it opened, else why not. */
  openFile(file: PluginFile): Promise<string>;
  /** Asks where to save it; the path, or null when cancelled. */
  saveFile(file: PluginFile): Promise<string | null>;
}

export type PluginBridge = (
  method: PluginMethod,
  args: unknown[],
) => Promise<unknown>;

/** A file's name with no folder in it, nor anything a file system minds. */
export function cleanFileName(name: unknown): string {
  const base = String(name ?? '')
    .split(/[/\\]/)
    .pop()!
    .replace(/[^\p{L}\p{N} ._()-]+/gu, '-')
    .replace(/^[.\s]+/, '')
    .trim()
    .slice(0, 120);
  return base || 'export.txt';
}

function fileOf(raw: unknown): PluginFile {
  if (!isParams(raw)) throw new Error('A file is { name, contents }.');
  const { name, contents } = raw as { name?: unknown; contents?: unknown };
  if (typeof contents !== 'string')
    throw new Error('A file’s contents must be text.');
  return { name: cleanFileName(name), contents };
}

const text = (value: unknown, max: number) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** A toast as a plugin gave it (text, or `{ message, action }`), checked. */
export function pluginToastOf(
  manifest: Pick<PluginManifest, 'name' | 'commands'>,
  raw: unknown,
): PluginToast {
  if (!isParams(raw)) return { message: text(raw, 200) };
  const { message, action } = raw as { message?: unknown; action?: unknown };
  const toast: PluginToast = { message: text(message, 200) };
  if (action === undefined) return toast;
  if (!isParams(action))
    throw new Error('A toast’s action is { title, command }.');
  const given = action as {
    title?: unknown;
    command?: unknown;
    params?: unknown;
  };
  const command = typeof given.command === 'string' ? given.command : '';
  if (!manifest.commands.some((spec) => spec.name === command))
    throw new Error(`${manifest.name} has no command ${command || '(none)'}.`);
  if (given.params !== undefined && !isParams(given.params))
    throw new Error(`${command}: params must be an object.`);
  return {
    ...toast,
    action: {
      title: text(given.title, 40) || 'Open',
      command,
      ...(given.params === undefined
        ? {}
        : {
            params: JSON.parse(JSON.stringify(given.params)) as Record<
              string,
              unknown
            >,
          }),
    },
  };
}

/** Progress as a plugin gave it, checked: whole numbers, `done` at most `total`. */
export function pluginProgressOf(raw: unknown): PluginProgress {
  const given = (isParams(raw) ? raw : { message: raw }) as {
    message?: unknown;
    done?: unknown;
    total?: unknown;
  };
  const count = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? Math.floor(value)
      : undefined;
  const total = count(given.total);
  const done = count(given.done);
  return {
    message: text(given.message, 200),
    ...(total !== undefined && total > 0
      ? { total, done: Math.min(done ?? 0, total) }
      : done !== undefined
        ? { done }
        : {}),
  };
}

export function createPluginBridge(deps: PluginBridgeDeps): PluginBridge {
  const { manifest } = deps;
  const refuse = (what: string) => {
    throw new Error(`${manifest.name} may not ${what}.`);
  };
  const needs = (level: 'read' | 'read-write', what: string) => {
    const access = deps.access();
    if (access === 'off') refuse('run: it’s off in Settings › Plugins');
    if (level === 'read-write' && access !== 'read-write')
      refuse(`${what}: it may only read`);
  };
  const needsFile = (grant: 'open' | 'save') => {
    needs('read', `${grant} files`);
    if (!manifest.files.includes(grant))
      refuse(`${grant} files: its manifest doesn’t ask to`);
  };

  const save = async (file: PluginFile): Promise<PluginFileOutcome> => {
    const path = await deps.saveFile(file);
    return path ? { saved: path } : { cancelled: true };
  };

  return async (method, args) => {
    switch (method) {
      case 'query': {
        needs('read', 'read');
        const [name, params = {}] = args;
        if (!isQueryName(name))
          throw new Error(`Unknown query: ${String(name)}`);
        if (!isParams(params))
          throw new Error(`${name}: params must be an object.`);
        return deps.query(name, paramsOfQuery(name, params));
      }
      case 'mutate': {
        needs('read-write', 'write');
        const [name, params = {}] = args;
        if (!isMutationName(name))
          throw new Error(`Unknown mutation: ${String(name)}`);
        if (!isParams(params))
          throw new Error(`${name}: params must be an object.`);
        const checked = paramsOfMutation(name, params);
        if (!(await deps.allowWrite(name, checked)))
          throw new Error(
            `You didn’t allow ${manifest.name} to make this change.`,
          );
        // Turned off while the user was deciding: still refused.
        needs('read-write', 'write');
        deps.mutate(name, checked);
        return undefined;
      }
      case 'toast': {
        needs('read', 'show a toast');
        deps.toast(pluginToastOf(manifest, args[0]));
        return undefined;
      }
      case 'progress': {
        needs('read', 'show its progress');
        deps.progress(pluginProgressOf(args[0]));
        return undefined;
      }
      case 'files.open': {
        needsFile('open');
        const file = fileOf(args[0]);
        const error = await deps.openFile(file);
        if (!error) return { opened: true };
        // Nothing opens it here: offer to save it instead, when allowed.
        if (!manifest.files.includes('save')) throw new Error(error);
        return save(file);
      }
      case 'files.save': {
        needsFile('save');
        return save(fileOf(args[0]));
      }
      case 'settings.get': {
        needs('read', 'read its settings');
        const [key] = args;
        if (
          typeof key !== 'string' ||
          !manifest.settings.some((field) => field.key === key)
        )
          throw new Error(`${manifest.name} has no setting ${String(key)}.`);
        return deps.setting(key);
      }
      default:
        throw new Error(`Unknown call: ${String(method)}`);
    }
  };
}
