import { useEffect, useRef } from 'react';
import {
  COMMANDS,
  type CommandId,
  type CommandParams,
  type CommandResult,
} from '../../shared/commands';

type Handler = (params: unknown) => unknown;

// Window-hosted command handlers registered in this window.
const handlers = new Map<CommandId, Set<Handler>>();

function dispatchLocal(id: CommandId, params: unknown) {
  for (const handler of handlers.get(id) ?? []) handler(params);
}

// Main sends window-hosted commands here when they come from a menu item.
window.jiraAssistant.commands.onDispatch(dispatchLocal);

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
  return window.jiraAssistant.commands.run(id, params);
}

/**
 * Whether running the command would do anything here: main-hosted commands
 * always can; window-hosted ones only while some view handles them.
 */
export function canRunCommand(id: CommandId) {
  return COMMANDS[id].host === 'main' || (handlers.get(id)?.size ?? 0) > 0;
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
    return () => {
      set.delete(run);
    };
  }, [id, enabled]);
}
