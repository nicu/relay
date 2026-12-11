// The one door between a plugin and the app (docs/plugins.md › The API). Each
// `relay` call a plugin makes is checked here against what the user granted
// it and against the capability table (`shared/access.ts`), then run
// through the same query and mutation registries and command bus the
// windows and MCP use. Electron-free: what reaches the system is handed in.

import { pluginToast } from '../../shared/plugins/api';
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
import { COMMANDS, isCommandId, type CommandId } from '../../shared/commands';
import { type AccessLevel, type Effect } from '../../shared/access';
import {
  COMMAND_EFFECTS,
  mayMutate,
  mayQuery,
  mayRunCommand,
  mutationEffect,
} from '../../shared/reach';
import { renamedId } from '../../shared/renamed';
import type {
  PluginAsked,
  PluginFile,
  PluginFileOutcome,
} from '../../shared/plugins/api';
import type { PluginManifest } from '../../shared/plugins/manifest';
import type { PluginSettingValues } from '../../shared/plugins/settings';
import type { McpWriteCall } from '../db/mcp-requests';
import { isParams } from '../core/ipc-params';
import { shouldAsk } from '../../shared/asking';
import type { PluginMethod } from './protocol';

export interface PluginBridgeDeps {
  manifest: PluginManifest;
  /** What the user granted it now (Settings › Access). */
  access(): AccessLevel;
  query<Q extends QueryName>(name: Q, params: QueryParams<Q>): Promise<unknown>;
  /** A write by a plugin: never recorded for undo, as MCP's aren't. */
  mutate<M extends MutationName>(name: M, params: MutationParams<M>): void;
  /** A main-host command by id (`relay.run`), as automation runs it. */
  run(id: CommandId, params: unknown): Promise<unknown>;
  /** "Allow Jira searches" (Settings › Access), read live. */
  allowJiraSearch(): boolean;
  /** "Ask before changes" (Settings › Access), read live. */
  askBeforeChanges(): boolean;
  /**
   * Puts a write in Relay's review instead of running it, as an MCP
   * client's (`askInReview`); the request's id.
   */
  ask(call: McpWriteCall, summary: string): string;
  /**
   * A run a window started: the review opened on the request now, and the
   * decision once made (an approved command's answer, or its error).
   * Otherwise null: the request waits in the review.
   */
  decided?(requestId: string): Promise<PluginDecision> | null;
  /**
   * The run a window started, going now: what the user started ("move to
   * Construction (PAY-1)"), which its first ask names, and whether they
   * approved it already, so its later writes ask no more. Otherwise null.
   */
  windowRun?(): { what: string; approved: boolean } | null;
  toast(message: string, sticky?: boolean): void;
  /** Writes it beside the app's data and opens it; '' when it opened, else why not. */
  openFile(file: PluginFile): Promise<string>;
  /** Asks where to save it; the path, or null when cancelled. */
  saveFile(file: PluginFile): Promise<string | null>;
  /** Its settings as `relay.settings()` answers them: a `file`'s as its text. */
  settings(): Promise<PluginSettingValues>;
  /** What it keeps of its own, by key (`relay.data`). */
  data: {
    get(key: string): unknown;
    /** Throws when it's past `PLUGIN_DATA_LIMIT` in all. */
    set(key: string, value: unknown): void;
  };
}

/** How the user decided a plugin's asked write. */
export type PluginDecision =
  | { approved: true; result?: unknown; error?: string }
  | { approved: false };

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

/**
 * Kinds the system's app only shows: nothing in them runs, or only in the
 * browser's sandbox (an HTML invoice, to check a template).
 */
const INERT_EXTENSIONS = new Set([
  'html',
  'htm',
  'pdf',
  'csv',
  'tsv',
  'txt',
  'md',
  'json',
  'png',
  'jpg',
  'jpeg',
]);

/** Whether a plugin's file may open in the system's app; any other is shown in its folder. */
export function opensInItsApp(name: string): boolean {
  const ext = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase();
  return ext !== undefined && INERT_EXTENSIONS.has(ext);
}

function fileOf(raw: unknown): PluginFile {
  if (!isParams(raw)) throw new Error('A file is { name, contents }.');
  const { name, contents, as } = raw as {
    name?: unknown;
    contents?: unknown;
    as?: unknown;
  };
  if (typeof contents !== 'string')
    throw new Error('A file’s contents must be text.');
  if (as === undefined) return { name: cleanFileName(name), contents };
  if (as !== 'pdf') throw new Error('A file’s `as` is `pdf` or none.');
  const cleaned = cleanFileName(name).replace(/\.[^.]*$/, '');
  return { name: `${cleaned || 'export'}.pdf`, contents, as };
}

/** A key of what a plugin keeps: text, up to 200 characters. */
function dataKey(key: unknown): string {
  if (typeof key !== 'string' || !key.trim() || key.length > 200)
    throw new Error('A key of relay.data is text, up to 200 characters.');
  return key;
}

/** An asked write as its review names it: "move issue now (PAY-1)". */
function describe(name: string, params: unknown, title?: string) {
  const { key, keys } = (params ?? {}) as { key?: unknown; keys?: unknown };
  const named = Array.isArray(keys)
    ? keys.filter((one) => typeof one === 'string').join(', ')
    : typeof key === 'string'
      ? key
      : '';
  const what = title ? title.charAt(0).toLowerCase() + title.slice(1) : name;
  return named ? `${what} (${named})` : what;
}

/** How many things a call's params name at once (`keys`, `ids`). */
function targetsOf(params: unknown) {
  const { keys, ids } = (params ?? {}) as { keys?: unknown; ids?: unknown };
  const many = Array.isArray(keys) ? keys : Array.isArray(ids) ? ids : null;
  return many ? many.length : 1;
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

  /** A write that asks (`shouldAsk`) waits in the review. */
  const asks = (effect: Effect | undefined, params: unknown) =>
    effect !== undefined &&
    shouldAsk({ effect, targets: targetsOf(params) }, deps.askBeforeChanges());
  // The review reads "<plugin> wants to <what>": a run a window started
  // asks once, as what the user started; approved, the rest of it runs.
  const ask = async (call: McpWriteCall, write: string) => {
    const run = deps.windowRun?.() ?? null;
    if (run?.approved) return perform(call);
    const what = run?.what ?? write;
    const requestId = deps.ask(call, what);
    const decided = deps.decided?.(requestId);
    if (!decided)
      return {
        status: 'pending',
        requestId,
        message: `Nothing changed yet: ${manifest.name}’s ${what} waits for the user’s OK in Relay’s review.`,
      } satisfies PluginAsked;
    const decision = await decided;
    if (!decision.approved)
      return {
        status: 'denied',
        requestId,
        message: `Turned down: ${what}.`,
      } satisfies PluginAsked;
    if (run) run.approved = true;
    if (decision.error) throw new Error(decision.error);
    return decision.result;
  };
  /** An asked write the user already approved: run as if it never asked. */
  const perform = async (call: McpWriteCall) => {
    if ('mutation' in call) {
      deps.mutate(call.mutation, call.params as never);
      return undefined;
    }
    return deps.run(call.command, call.params);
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
        if (!mayQuery(deps.access(), name)) refuse(`read ${name}`);
        if (!isParams(params))
          throw new Error(`${name}: params must be an object.`);
        return deps.query(name, paramsOfQuery(name, params));
      }
      case 'mutate': {
        needs('read-write', 'write');
        const [name, params = {}] = args;
        if (!isMutationName(name))
          throw new Error(`Unknown mutation: ${String(name)}`);
        if (!mayMutate(deps.access(), name)) refuse(`run ${name}`);
        if (!isParams(params))
          throw new Error(`${name}: params must be an object.`);
        const checked = paramsOfMutation(name, params);
        if (asks(mutationEffect(name), checked))
          return ask(
            { mutation: name, params: checked },
            describe(name, checked),
          );
        deps.mutate(name, checked);
        return undefined;
      }
      case 'run': {
        needs('read', 'run commands');
        const [named, params] = args;
        // A plugin written before a command was renamed still reaches it.
        const id =
          typeof named === 'string' ? renamedId('command', named) : named;
        if (!isCommandId(id)) throw new Error(`Unknown command: ${String(id)}`);
        if (!mayRunCommand(deps.access(), id, deps.allowJiraSearch()))
          refuse(
            deps.access() === 'read-write'
              ? `run ${id}`
              : `run ${id}: it may only read`,
          );
        if (!isParams(params))
          throw new Error(`${id}: params must be an object.`);
        if (asks(COMMAND_EFFECTS[id], params))
          return ask(
            { command: id, params },
            describe(id, params, COMMANDS[id].title),
          );
        return deps.run(id, params);
      }
      case 'toast': {
        needs('read', 'show a toast');
        const { message, sticky } = pluginToast(args[0]);
        deps.toast(message, sticky);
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
      case 'settings': {
        needs('read', 'read its settings');
        return deps.settings();
      }
      case 'data.get': {
        needs('read', 'read what it keeps');
        return deps.data.get(dataKey(args[0])) ?? null;
      }
      case 'data.set': {
        needs('read', 'keep anything');
        const [key, value = null] = args;
        deps.data.set(dataKey(key), value);
        return undefined;
      }
      default:
        throw new Error(`Unknown call: ${String(method)}`);
    }
  };
}
