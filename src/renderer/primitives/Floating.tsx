import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from 'react';
import { keptSpot } from './floatingPlace';
import { leaveCopy } from './presence';
import { testAttrs, type TestId } from './testId';
import styles from './Floating.module.css';

/** Where a floating panel goes. */
export type FloatingAnchor =
  /**
   * Under an element (a menu button, a chip), measured live; over it when
   * there's no room below. `side`: beside it instead, to its right (left
   * when there's no room), top-aligned (a submenu by its row). `up`: over
   * it first, under it only when there's no room above (the sidebar's
   * footer).
   */
  | { element: Element; align?: 'start' | 'end'; side?: boolean; up?: boolean }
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

/**
 * Sent on the window when a sheet (a palette) opens: it takes over, so the
 * floats and popups already open close, as a press outside them would.
 */
export const SHEET_OPENS = 'relay:sheet-opens';

/** How many floats are open (`data-floating` on the root while any is). */
let floating = 0;

/** Space between the panel and its anchor, and kept from the window's edges. */
const GAP = 4;
const EDGE = 8;
/** A submenu stands just clear of its parent menu's edge: borders never cross. */
const SIDE_GAP = 4;
/** And lifts by the menu's inset, so its first row lines up with its parent row. */
const SIDE_LIFT = 5;

/**
 * A panel in the window's top layer (an HTML popover): above everything,
 * whatever the stacking or `overflow` around where it was opened, and kept
 * inside the window: it opens under its anchor, or over it when there's no
 * room below, slides in from the edges, and scrolls when it's taller than
 * the room it has. Once placed it stays where it is, growing from there and
 * moving only to stay inside the window; one that `follow`s its anchor
 * places itself again whenever the anchor moves or the panel or window
 * change size. A press outside it, or the window losing focus,
 * dismisses it; the keyboard is its content's (Esc included). It fades in
 * rising a little, and fades out faster once its caller removes it; a
 * submenu does neither.
 */
export function Floating({
  testId,
  anchor,
  label,
  className,
  panelRef,
  follow = false,
  onDismiss,
  children,
}: {
  testId?: TestId;
  anchor: FloatingAnchor;
  label: string;
  /** The panel's look (the composing primitive draws it). */
  className?: string;
  panelRef?: Ref<HTMLDivElement>;
  /**
   * Keeps under (or beside) its anchor wherever it goes while open, as it
   * moves too (a button sliding over as a pill comes in). Without it, it
   * stays where it opened: what's under the pointer stays put.
   */
  follow?: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const sheet = anchor === 'sheet';
  // A submenu (beside its row) comes and goes at once, as a native one:
  // sweeping across rows never waits for one to fade.
  const submenu = !sheet && 'element' in anchor && !!anchor.side;
  const instant = useRef(submenu);
  instant.current = submenu;
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;

  // Into the top layer while mounted. Meanwhile the window's drag regions
  // (the title bar) take clicks like the rest of the page, so a press there
  // dismisses it instead of moving the window, as with a native menu.
  useLayoutEffect(() => {
    const element = layer.current;
    if (!element) return;
    const leaves = !instant.current;
    floating += 1;
    document.documentElement.dataset.floating = '';
    element.showPopover();
    // Read as it mounts: the layer is shown once, whatever its anchor becomes.
    if (anchorRef.current === 'sheet')
      window.dispatchEvent(new Event(SHEET_OPENS));
    // Its content mounted while it was hidden, so a field that asked for
    // focus didn't get it: it gets it now.
    element
      .querySelector<HTMLElement>('[data-autofocus]')
      ?.focus({ preventScroll: true });
    return () => {
      // It fades out as a copy: the real one goes now. A submenu just goes.
      if (leaves) leaveCopy([element], styles.leaving, { topLayer: true });
      if (element.matches(':popover-open')) element.hidePopover();
      floating -= 1;
      if (floating === 0) delete document.documentElement.dataset.floating;
    };
  }, []);

  // Placed under (or over) its anchor, inside the window.
  useLayoutEffect(() => {
    if (sheet) return;
    const element = panel.current;
    if (!element) return;
    // Where it was first placed, for one that stays put (placed again from
    // its anchor when the anchor itself changes: this effect runs again).
    let kept: { left: number; top: number; bottom?: number } | null = null;
    // A submenu is part of its menu: it always keeps beside its row, which
    // moves when the menu changes size (a row's summary growing) or scrolls
    // (watched below, not every frame).
    const first = anchorRef.current;
    const side = first !== 'sheet' && 'element' in first && !!first.side;
    const following = follow || side;
    const place = () => {
      const at = anchorRef.current;
      if (at === 'sheet') return;
      element.style.maxHeight = '';
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      const room = { w: window.innerWidth, h: window.innerHeight };
      if ('element' in at && !at.element.isConnected) {
        // Its anchor left the page (the dialog it was in closed): so does it.
        dismiss.current();
        return;
      }
      if (kept && !following) {
        const spot = keptSpot(kept, { width, height }, room, EDGE);
        element.style.left = `${spot.left}px`;
        element.style.top = `${spot.top}px`;
        if (spot.maxHeight !== undefined)
          element.style.maxHeight = `${spot.maxHeight}px`;
        return;
      }
      // `upward`: opened over its anchor, so it keeps its bottom there.
      const keep = (upward = false) => {
        const top = parseFloat(element.style.top);
        kept = {
          left: parseFloat(element.style.left),
          top,
          ...(upward ? { bottom: top + element.offsetHeight } : {}),
        };
      };
      let left: number;
      let below: number;
      let above: number;
      if ('element' in at) {
        const rect = at.element.getBoundingClientRect();
        if (at.side) {
          // Beside the row, its first row level with it, clear of the menu
          // the row is in (not of the row, inset in it); flipped left, then
          // slid up, when the window ends.
          const menu =
            at.element.closest('[data-float-panel]')?.getBoundingClientRect() ??
            rect;
          const right = menu.right + SIDE_GAP;
          left =
            right + width <= room.w - EDGE
              ? right
              : menu.left - SIDE_GAP - width;
          const top = Math.min(rect.top - SIDE_LIFT, room.h - EDGE - height);
          element.style.left = `${Math.max(EDGE, Math.min(left, room.w - EDGE - width))}px`;
          element.style.top = `${Math.max(EDGE, top)}px`;
          if (height > room.h - 2 * EDGE)
            element.style.maxHeight = `${room.h - 2 * EDGE}px`;
          keep();
          return;
        }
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
      let upward = true;
      if ('element' in at && at.up && height <= roomAbove) top = above - height;
      else if (height <= roomBelow) {
        top = below;
        upward = false;
      } else if (height <= roomAbove) top = above - height;
      else if (roomBelow >= roomAbove) {
        top = below;
        upward = false;
        element.style.maxHeight = `${Math.max(0, roomBelow)}px`;
      } else {
        top = EDGE;
        element.style.maxHeight = `${Math.max(0, roomAbove)}px`;
      }
      element.style.left = `${Math.max(EDGE, Math.min(left, room.w - EDGE - width))}px`;
      element.style.top = `${Math.max(EDGE, top)}px`;
      keep(upward);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    const at = anchorRef.current;
    // A submenu: its menu changing size moves its row, and its menu's rows
    // scrolling take it along with its row, until the row is even partly
    // out of view: then it closes. Only while it's open, only on a scroll.
    let menu: Element | null = null;
    const onMenuScroll = (event: Event) => {
      if (at === 'sheet' || !('element' in at)) return;
      const view = (event.target as Element).getBoundingClientRect();
      const row = at.element.getBoundingClientRect();
      if (row.top < view.top || row.bottom > view.bottom) dismiss.current();
      else place();
    };
    if (at !== 'sheet' && 'element' in at) {
      observer.observe(at.element);
      menu = side ? at.element.closest('[data-float-panel]') : null;
      if (menu) {
        observer.observe(menu);
        // Capturing: a scroll doesn't bubble up from the menu's rows.
        menu.addEventListener('scroll', onMenuScroll, {
          capture: true,
          passive: true,
        });
      }
    }
    window.addEventListener('resize', place);
    // Following its anchor wherever it goes (`follow`): where it is, each
    // frame, placed again when it moved.
    let frame = 0;
    if (follow && at !== 'sheet' && 'element' in at) {
      let last = '';
      const watch = () => {
        const rect = at.element.getBoundingClientRect();
        const now = `${rect.left},${rect.top},${rect.right},${rect.bottom}`;
        if (last && now !== last) place();
        last = now;
        frame = requestAnimationFrame(watch);
      };
      frame = requestAnimationFrame(watch);
    }
    return () => {
      observer.disconnect();
      menu?.removeEventListener('scroll', onMenuScroll, { capture: true });
      window.removeEventListener('resize', place);
      cancelAnimationFrame(frame);
    };
  }, [sheet, anchor, follow]);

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
    // A palette opening (⌘K, ⌘P) closes the menus under it.
    const onSheet = () => {
      if (anchorRef.current !== 'sheet') dismiss.current();
    };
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
    window.addEventListener(SHEET_OPENS, onSheet);
    window.addEventListener('wheel', onScrollGesture, blocking);
    window.addEventListener('touchmove', onScrollGesture, blocking);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener(SHEET_OPENS, onSheet);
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
        {...testAttrs(testId)}
        ref={setPanel}
        data-float-panel
        role="dialog"
        aria-label={label}
        className={[
          styles.panel,
          sheet && styles.sheet,
          submenu && styles.instant,
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {children}
      </div>
    </div>
  );
}
