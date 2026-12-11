import { useEffect, useRef } from 'react';
import { assistantOn } from '../../shared/assistant';
import { commandOn } from '../../shared/modules';
import {
  COMMANDS,
  needsAssistant,
  type CommandId,
  type CommandParams,
  type CommandResult,
} from '../../shared/commands';
import { closeMenu } from './menuHost';
import { readStore, useStore } from './useStore';

type Handler = (params: unknown) => unknown;

// Window-hosted command handlers registered in this window, each with when
// it was mounted (the page shown mounts its own last). A window-wide
// fallback ranks 0, so any page's own handler of a shared key beats it.
const handlers = new Map<CommandId, Set<Handler>>();
const ranks = new WeakMap<Handler, number>();
/**
 * A handler's variant: the `kind` it acts for (`automation.new` is the
 * Rules view's for `rule`). A call naming another kind passes it by.
 */
const variants = new WeakMap<Handler, string>();

/** Whether a handler takes a call with these params: its kind, or any. */
const takes = (handler: Handler, params: unknown) => {
  const variant = variants.get(handler);
  const kind = (params as { kind?: unknown } | undefined)?.kind;
  return variant === undefined || kind === undefined || kind === variant;
};
let registrations = 0;

/** The newest mounted handler of the command, 0 for only fallbacks, -1 for none. */
const rankOf = (id: CommandId) =>
  Math.max(-1, ...[...(handlers.get(id) ?? [])].map((h) => ranks.get(h) ?? 0));

function dispatchLocal(id: CommandId, params: unknown) {
  for (const handler of handlers.get(id) ?? [])
    if (takes(handler, params)) handler(params);
}

// Main sends window-hosted commands here when they come from a menu item
// (the app's menu bar); an open menu in the window closes first.
window.relay.commands.onDispatch((id, params) => {
  closeMenu();
  dispatchLocal(id, params);
});

/**
 * Runs any command by id, wherever its handler lives: window-hosted commands
 * run in this window, main-hosted ones go to the main process.
 */
export function runCommand<K extends CommandId>(
  id: K,
  params: CommandParams<K>,
): Promise<CommandResult<K> | undefined> {
  if (!offered(id, params)) return Promise.resolve(undefined);
  if (COMMANDS[id].host === 'window') {
    dispatchLocal(id, params);
    return Promise.resolve(undefined);
  }
  return window.relay.commands.run(id, params);
}

/** A model is set up (Settings › Model), its module on: the Assistant and skills show. */
export function assistantReady() {
  return assistantOn(readStore('app.preferences'));
}

/**
 * Only commands of the modules that are on (Settings › Features,
 * docs/modules.md), and the Assistant's only once a model is set up
 * (`needsAssistant`).
 */
function offered(id: CommandId, params?: unknown) {
  const prefs = readStore('app.preferences');
  return (
    commandOn(prefs.modules, id, params) &&
    (!needsAssistant(id) || assistantOn(prefs))
  );
}

/**
 * Whether a button or link for the command shows: its module is on and,
 * for the Assistant's, a model is set up. Follows Settings › Features.
 */
export function useCommandOffered(id: CommandId, params?: unknown) {
  useStore('app.preferences');
  return offered(id, params);
}

/**
 * Whether running the command would do anything here: main-hosted commands
 * always can; window-hosted ones only while some view handles them. Neither
 * while its module is off, or it needs the Assistant and no model is set up.
 */
export function canRunCommand(id: CommandId, params?: unknown) {
  if (!offered(id, params)) return false;
  return (
    COMMANDS[id].host === 'main' ||
    [...(handlers.get(id) ?? [])].some((handler) => takes(handler, params))
  );
}

/**
 * Of commands sharing a key (⌘N: New issue, New rule), the one to run: the
 * window-hosted one handled here that was mounted last (the page's own),
 * else a main-hosted one.
 */
export function pickRunnable(ids: readonly CommandId[]) {
  const local = ids
    .filter((id) => COMMANDS[id].host === 'window' && canRunCommand(id))
    .sort((a, b) => rankOf(b) - rankOf(a));
  return (
    local[0] ??
    ids.find((id) => COMMANDS[id].host === 'main' && canRunCommand(id))
  );
}

/**
 * Handles a window-hosted command in this window while mounted and
 * `enabled` (a command that would do nothing stays out of ⌘K). A
 * `fallback` handler (window-wide, for ⌘K and buttons) never takes a
 * shared key from another command's handler.
 */
export function useCommandHandler<K extends CommandId>(
  id: K,
  handler: (params: CommandParams<K>) => void,
  enabled = true,
  fallback = false,
  /** The `kind` it acts for; a call naming another passes it by. */
  variant?: string,
) {
  const latest = useRef(handler);
  latest.current = handler;

  useEffect(() => {
    if (!enabled) return undefined;
    const run: Handler = (params) => latest.current(params as CommandParams<K>);
    let set = handlers.get(id);
    if (!set) handlers.set(id, (set = new Set()));
    set.add(run);
    ranks.set(run, fallback ? 0 : ++registrations);
    if (variant !== undefined) variants.set(run, variant);
    return () => {
      set.delete(run);
    };
  }, [id, enabled, fallback, variant]);
}
