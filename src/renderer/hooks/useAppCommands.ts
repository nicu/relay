import { useEffect, useRef } from 'react';
import type { AppCommand } from '../../shared/window-frame';

type Handlers = Partial<Record<AppCommand, () => void>>;

/** Runs handlers for commands forwarded from the application menu. */
export function useAppCommands(handlers: Handlers) {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(
    () =>
      window.jiraAssistant.onCommand((command) => latest.current[command]?.()),
    [],
  );
}
