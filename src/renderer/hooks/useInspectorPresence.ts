import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { usePresence, type Presence } from '../primitives/presence';

/** The window's right panel as drawn: whether it's there, its motion, what it shows. */
export interface InspectorPresence {
  mounted: boolean;
  state: Presence;
  ref: RefObject<HTMLElement | null>;
  /** What it shows: while leaving, what it last showed. */
  content: ReactNode;
}

/**
 * The window's right panel slides in and, closing, back out the way it came,
 * still showing what it last showed (the page no longer gives it anything).
 * Only a toggle on the same page slides it: going to another page or tab
 * (`place`) shows or hides it at once, as does what the new place restores
 * in the frames after (a tab's peek, from its snapshot).
 */
export function useInspectorPresence(
  open: boolean,
  place: string | undefined,
  inspector: ReactNode,
): InspectorPresence {
  const [lastPlace, setLastPlace] = useState(place);
  const [settling, setSettling] = useState(false);
  const moved = place !== lastPlace;
  if (moved) {
    setLastPlace(place);
    setSettling(true);
  }
  useEffect(() => {
    if (!settling) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setSettling(false));
    });
    return () => cancelAnimationFrame(frame);
  }, [settling, place]);
  const panel = usePresence<HTMLElement>(open, moved || settling);
  // What it showed while open: a new element each render, so kept in a ref
  // (state would render again for every one).
  const lastInspector = useRef(inspector);
  useEffect(() => {
    if (open) lastInspector.current = inspector;
  });
  return {
    mounted: panel.mounted,
    state: panel.state,
    ref: panel.ref,
    content: panel.state === 'leaving' ? lastInspector.current : inspector,
  };
}
