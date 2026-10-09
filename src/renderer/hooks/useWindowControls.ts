import { useEffect, useState } from 'react';
import type { WindowState } from '../../shared/window-frame';

const INITIAL: WindowState = {
  maximized: false,
  fullscreen: false,
  focused: true,
};

export function useWindowControls() {
  const [state, setState] = useState<WindowState>(INITIAL);
  const api = window.jiraAssistant.window;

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
    close: api.close,
    showMenu: (anchor: { x: number; y: number }) =>
      api.showMenu(anchor.x, anchor.y),
  };
}
