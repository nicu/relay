import { useRef } from 'react';
import { useResizableSize } from './useResizableSize';
import { useTokenPx } from './useTokenPx';

/**
 * The docked chat's room (reference/assistant-sticky §1): it shares the
 * side panel with the details above it, split by an edge dragged up or
 * down (its height kept; double-click shares it evenly again).
 */
export function useDockHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const min = useTokenPx('--chat-dock-min-h');
  const resizable = useResizableSize({
    key: 'relay.assistant.dockHeight',
    fallback: null,
    measure: () => ref.current?.offsetHeight ?? min,
    min,
    // The panel's own height bounds it: the details keep their least.
    max: Math.max(min, window.innerHeight),
    edge: 'top',
  });
  return { ref, ...resizable };
}
