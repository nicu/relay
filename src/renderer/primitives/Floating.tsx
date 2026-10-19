import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from 'react';
import styles from './Floating.module.css';

/** Where a floating panel goes. */
export type FloatingAnchor =
  /** Under an element (a menu button, a chip), measured live; over it when there's no room below. */
  | { element: Element; align?: 'start' | 'end' }
  /**
   * At a point in window coordinates (a context menu at the pointer);
   * `top`: where it ends above, when it opens upwards (a caret's line).
   */
  | { x: number; y: number; top?: number }
  /** Near the top of the window, centred, over a scrim (the command palette). */
  | 'sheet';

/**
 * The floating layer (a menu, a popover, a palette) an event happened in,
 * if any. Window-wide handlers leave such events to it: Escape in a menu
 * closes the menu, not the dialog under it.
 */
export function floatingLayerOf(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest('[popover]') : null;
}

/** Space between the panel and its anchor, and kept from the window's edges. */
const GAP = 4;
const EDGE = 8;

/**
 * A panel in the window's top layer (an HTML popover): above everything,
 * whatever the stacking or `overflow` around where it was opened, and kept
 * inside the window: it opens under its anchor, or over it when there's no
 * room below, slides in from the edges, and scrolls when it's taller than
 * the room it has. It places itself again when the window, the panel or the
 * anchor changes size. A press outside it, or the window losing focus,
 * dismisses it; the keyboard is its content's (Esc included).
 */
export function Floating({
  anchor,
  label,
  className,
  panelRef,
  onDismiss,
  children,
}: {
  anchor: FloatingAnchor;
  label: string;
  /** The panel's look (the composing primitive draws it). */
  className?: string;
  panelRef?: Ref<HTMLDivElement>;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const sheet = anchor === 'sheet';
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;

  // Into the top layer while mounted.
  useLayoutEffect(() => {
    const element = layer.current;
    if (!element) return;
    element.showPopover();
    // Its content mounted while it was hidden, so a field that asked for
    // focus didn't get it: it gets it now.
    element
      .querySelector<HTMLElement>('[data-autofocus]')
      ?.focus({ preventScroll: true });
    return () => {
      if (element.matches(':popover-open')) element.hidePopover();
    };
  }, []);

  // Placed under (or over) its anchor, inside the window.
  useLayoutEffect(() => {
    if (sheet) return;
    const element = panel.current;
    if (!element) return;
    const place = () => {
      const at = anchorRef.current;
      if (at === 'sheet') return;
      element.style.maxHeight = '';
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      const room = { w: window.innerWidth, h: window.innerHeight };
      let left: number;
      let below: number;
      let above: number;
      if ('element' in at) {
        // Its anchor left the page (the dialog it was in closed): so does it.
        if (!at.element.isConnected) {
          dismiss.current();
          return;
        }
        const rect = at.element.getBoundingClientRect();
        left = at.align === 'end' ? rect.right - width : rect.left;
        below = rect.bottom + GAP;
        above = rect.top - GAP;
      } else {
        left = at.x;
        below = at.y;
        above = at.top ?? at.y;
      }
      const roomBelow = room.h - EDGE - below;
      const roomAbove = above - EDGE;
      let top: number;
      if (height <= roomBelow) top = below;
      else if (height <= roomAbove) top = above - height;
      else if (roomBelow >= roomAbove) {
        top = below;
        element.style.maxHeight = `${Math.max(0, roomBelow)}px`;
      } else {
        top = EDGE;
        element.style.maxHeight = `${Math.max(0, roomAbove)}px`;
      }
      element.style.left = `${Math.max(EDGE, Math.min(left, room.w - EDGE - width))}px`;
      element.style.top = `${Math.max(EDGE, top)}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    const at = anchorRef.current;
    if (at !== 'sheet' && 'element' in at) observer.observe(at.element);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [sheet, anchor]);

  // A press outside, or the window losing focus, dismisses it.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target)) return;
      // In another float over this one (a menu it opened): not outside.
      const other = floatingLayerOf(event.target);
      if (other && other !== layer.current) return;
      // The anchor's own click toggles it; leave that to the anchor.
      const at = anchorRef.current;
      if (at !== 'sheet' && 'element' in at && at.element.contains(target))
        return;
      dismiss.current();
    };
    const onBlur = () => dismiss.current();
    // Nothing under it scrolls while it's open, as with a native menu: it
    // would slide away from what the float belongs to. Its own rows scroll.
    const onScrollGesture = (event: Event) => {
      if (panel.current?.contains(event.target as Node)) return;
      if (floatingLayerOf(event.target)) return;
      event.preventDefault();
    };
    const blocking = { capture: true, passive: false } as const;
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('wheel', onScrollGesture, blocking);
    window.addEventListener('touchmove', onScrollGesture, blocking);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('wheel', onScrollGesture, blocking);
      window.removeEventListener('touchmove', onScrollGesture, blocking);
    };
  }, []);

  const setPanel = (element: HTMLDivElement | null) => {
    panel.current = element;
    if (typeof panelRef === 'function') panelRef(element);
    else if (panelRef) panelRef.current = element;
  };

  return (
    <div
      ref={layer}
      popover="manual"
      className={sheet ? `${styles.layer} ${styles.scrim}` : styles.layer}
    >
      <div
        ref={setPanel}
        role="dialog"
        aria-label={label}
        className={[styles.panel, sheet && styles.sheet, className]
          .filter(Boolean)
          .join(' ')}
      >
        {children}
      </div>
    </div>
  );
}
