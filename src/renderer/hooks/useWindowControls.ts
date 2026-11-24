import { useEffect, useState } from 'react';
import type { WindowState } from '../../shared/window-frame';
import { runCommand } from './useCommands';

const INITIAL: WindowState = {
  maximized: false,
  fullscreen: false,
  focused: true,
};

export function useWindowControls() {
  const [state, setState] = useState<WindowState>(INITIAL);
  const api = window.relay.window;

  useEffect(() => {
    let active = true;
    api.getState().then((current) => {
      if (active && current) setState(current);
    });
    const unsubscribe = api.onState(setState);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [api]);

  return {
    ...state,
    minimize: api.minimize,
    toggleMaximize: api.toggleMaximize,
    // The title bar's ×: the same command as ⇧⌘W and File › Close Window.
    close: () => void runCommand('window.close', undefined),
    showMenu: (anchor: { x: number; y: number }) =>
      api.showMenu(anchor.x, anchor.y),
  };
}
