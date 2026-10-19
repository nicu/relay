import { useEffect, useRef } from 'react';
import {
  COMMANDS,
  type CommandId,
  type CommandParams,
  type CommandResult,
} from '../../shared/commands';
import { closeMenu } from './menuHost';

type Handler = (params: unknown) => unknown;

// Window-hosted command handlers registered in this window, and when each
// command last gained one (the page shown mounts its own last).
const handlers = new Map<CommandId, Set<Handler>>();
const registered = new Map<CommandId, number>();
let registrations = 0;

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
  if (COMMANDS[id].host === 'window') {
    dispatchLocal(id, params);
    return Promise.resolve(undefined);
  }
  return window.relay.commands.run(id, params);
}

/**
 * Whether running the command would do anything here: main-hosted commands
 * always can; window-hosted ones only while some view handles them.
 */
export function canRunCommand(id: CommandId) {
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
    .sort((a, b) => (registered.get(b) ?? 0) - (registered.get(a) ?? 0));
  return local[0] ?? ids.find((id) => COMMANDS[id].host === 'main');
}

/**
 * Handles a window-hosted command in this window while mounted and
 * `enabled` (a command that would do nothing stays out of ⌘K).
 */
export function useCommandHandler<K extends CommandId>(
  id: K,
  handler: (params: CommandParams<K>) => void,
  enabled = true,
) {
  const latest = useRef(handler);
  latest.current = handler;

  useEffect(() => {
    if (!enabled) return undefined;
    const run: Handler = (params) => latest.current(params as CommandParams<K>);
    let set = handlers.get(id);
    if (!set) handlers.set(id, (set = new Set()));
    set.add(run);
    registered.set(id, ++registrations);
    return () => {
      set.delete(run);
    };
  }, [id, enabled]);
}
