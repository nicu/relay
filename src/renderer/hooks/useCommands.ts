import { useEffect, useRef } from 'react';
import { assistantSetUp } from '../../shared/assistant';
import {
  COMMANDS,
  needsAssistant,
  needsDevelop,
  type CommandId,
  type CommandParams,
  type CommandResult,
} from '../../shared/commands';
import { closeMenu } from './menuHost';
import { readStore } from './useStore';

type Handler = (params: unknown) => unknown;

// Window-hosted command handlers registered in this window, each with when
// it was mounted (the page shown mounts its own last). A window-wide
// fallback ranks 0, so any page's own handler of a shared key beats it.
const handlers = new Map<CommandId, Set<Handler>>();
const ranks = new WeakMap<Handler, number>();
let registrations = 0;

/** The newest mounted handler of the command, 0 for only fallbacks, -1 for none. */
const rankOf = (id: CommandId) =>
  Math.max(-1, ...[...(handlers.get(id) ?? [])].map((h) => ranks.get(h) ?? 0));

function dispatchLocal(id: CommandId, params: unknown) {
  for (const handler of handlers.get(id) ?? []) handler(params);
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
  if (!offered(id)) return Promise.resolve(undefined);
  if (COMMANDS[id].host === 'window') {
    dispatchLocal(id, params);
    return Promise.resolve(undefined);
  }
  return window.relay.commands.run(id, params);
}

/** A model is set up (Settings › Model): the Assistant and recipes show. */
export function assistantReady() {
  return assistantSetUp(readStore('app.preferences').assistant);
}

/**
 * The Assistant's commands only once a model is set up (`needsAssistant`);
 * the Logs page's only in development builds (`needsDevelop`).
 */
function offered(id: CommandId) {
  if (needsDevelop(id) && !readStore('dev.logs').enabled) return false;
  return !needsAssistant(id) || assistantReady();
}

/**
 * Whether running the command would do anything here: main-hosted commands
 * always can; window-hosted ones only while some view handles them. Neither
 * while it needs the Assistant and no model is set up.
 */
export function canRunCommand(id: CommandId) {
  if (!offered(id)) return false;
  return COMMANDS[id].host === 'main' || (handlers.get(id)?.size ?? 0) > 0;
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
    return () => {
      set.delete(run);
    };
  }, [id, enabled, fallback]);
}
