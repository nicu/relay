import { useEffect, useRef, type RefObject } from 'react';
import { floatingLayerOf, type ViewerZoom } from '../primitives';

/**
 * The viewer's keys (`Viewer`), while it's open: ← and → step, + and − zoom
 * an image, 0 fits it again and 1 shows it at 100%, Esc closes; Space,
 * ⌘C and ⌘S only when given (a video plays, an image copies, a PDF saves). No other key reaches
 * the page, so list shortcuts don't act on what's underneath; other ⌘ / Ctrl
 * shortcuts (quit, close window) still work.
 */
export function useViewerKeys(handlers: {
  step: (by: number) => void;
  onClose: () => void;
  zoom: RefObject<ViewerZoom | null>;
  togglePlay?: () => void;
  copy?: () => void;
  save?: () => void;
}) {
  const keys = useRef(handlers);
  keys.current = handlers;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A menu or popover over it has the keys.
      if (floatingLayerOf(event.target)) return;
      const { key } = event;
      const { step, onClose, zoom, togglePlay, copy, save } = keys.current;
      if (event.metaKey || event.ctrlKey) {
        if (event.shiftKey || event.altKey) return;
        const letter = key.toLowerCase();
        const run = letter === 'c' ? copy : letter === 's' ? save : undefined;
        if (!run) return;
        event.preventDefault();
        event.stopPropagation();
        run();
        return;
      }
      if (key === 'Tab' || key === 'Enter') return;
      // Space presses a focused button; anywhere else it plays and pauses.
      if (key === ' ' && event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      event.stopPropagation();
      if (key === 'Escape') onClose();
      else if (key === 'ArrowLeft') step(-1);
      else if (key === 'ArrowRight') step(1);
      else if (key === ' ') togglePlay?.();
      else if (key === '+' || key === '=') zoom.current?.zoomIn();
      else if (key === '-') zoom.current?.zoomOut();
      else if (key === '0') zoom.current?.fit();
      else if (key === '1') zoom.current?.actualSize();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
