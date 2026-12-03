import { useLayoutEffect } from 'react';

/**
 * Where macOS's traffic lights end, as the window reports it (Window
 * Controls Overlay's title bar area), on the root as `--traffic-end` for the
 * space the title row keeps for them (`TrafficLightsPresenter`). Their size
 * and gaps change between macOS releases (larger since 26), so a fixed
 * width let the sidebar toggle touch them. Kept once read: Electron
 * recomputes the area while the window resizes and reports 0 for a frame
 * or two, which a live value would follow (the row's buttons jumped).
 */
export function useTrafficLightsEnd(active: boolean) {
  useLayoutEffect(() => {
    const overlay = (
      navigator as Navigator & {
        windowControlsOverlay?: EventTarget & {
          getTitlebarAreaRect(): DOMRect;
        };
      }
    ).windowControlsOverlay;
    if (!active || !overlay) return;
    const root = document.documentElement;
    const read = () => {
      const end = overlay.getTitlebarAreaRect().x;
      if (end <= 0) return false;
      root.style.setProperty('--traffic-end', `${end}px`);
      return true;
    };
    if (read()) return;
    const onChange = () => {
      if (read()) overlay.removeEventListener('geometrychange', onChange);
    };
    overlay.addEventListener('geometrychange', onChange);
    return () => overlay.removeEventListener('geometrychange', onChange);
  }, [active]);
}
