import { useEffect, useRef } from 'react';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { usePlatform } from './usePlatform';

/** Zoomed in at most this far: a week this many pixels wide. */
const MAX_WEEK_PX = 480;
/** Today's view (`timeline.today`) from a fitted Timeline: a week this wide. */
const WEEKS_PX = 96;
/** One ⌥⌘= / ⌥⌘− step. */
const STEP = 1.5;
/** How fast a pinch or ⌘-scroll zooms, per pixel of wheel. */
const WHEEL_ZOOM = 0.01;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * The Gantt's zoom and sideways scroll, for every row at once: it sets
 * `--timeline-lane-w` (how wide the weeks are) and `--timeline-shift` (how
 * far they're scrolled) on `element` (the Gantt, once mounted), which every `TimelineTrack` under it
 * follows. Fitted by default; a pinch or ⌘-scroll zooms around the pointer,
 * a sideways swipe (or ⇧-scroll) scrolls, and `timeline.zoomIn`,
 * `timeline.zoomOut`, `timeline.zoomFit` step it; `timeline.today` scrolls
 * to today. Never re-renders: the
 * values go straight to the element, so the rows stay as they are.
 */
export function useTimelineViewport(
  element: HTMLElement | null,
  weeks: number,
  /** Today along the weeks (0–1), for `timeline.today`. */
  today?: number,
) {
  const enabled = element !== null;
  /** Pixels per week; null while it fits the width. */
  const zoom = useRef<number | null>(null);
  const shift = useRef(0);

  const track = () =>
    element?.querySelector<HTMLElement>('[data-timeline-track]') ?? null;
  const viewport = () => track()?.clientWidth ?? 0;
  const laneWidth = (view: number) =>
    zoom.current === null ? view : Math.max(view, zoom.current * weeks);

  const apply = () => {
    const view = viewport();
    if (!element || view === 0) return;
    if (zoom.current === null) {
      // Fitted: every track's own width, nothing to scroll.
      shift.current = 0;
      element.style.removeProperty('--timeline-lane-w');
      element.style.removeProperty('--timeline-shift');
      return;
    }
    const lane = laneWidth(view);
    shift.current = clamp(shift.current, 0, lane - view);
    element.style.setProperty('--timeline-lane-w', `${lane}px`);
    element.style.setProperty('--timeline-shift', `${-shift.current}px`);
  };

  /** Zooms by `factor`, keeping the date at `x` (from the track's left) still. */
  const zoomBy = (factor: number, x?: number) => {
    const view = viewport();
    if (view === 0 || weeks === 0) return;
    const fit = view / weeks;
    const lane = laneWidth(view);
    const at = x ?? view / 2;
    const date = (shift.current + at) / lane;
    const next = clamp((zoom.current ?? fit) * factor, fit, MAX_WEEK_PX);
    zoom.current = next <= fit * 1.001 ? null : next;
    shift.current = date * laneWidth(view) - at;
    apply();
  };

  useEffect(() => {
    if (!element) return;
    zoom.current = null;
    shift.current = 0;
    apply();
    const onWheel = (event: WheelEvent) => {
      // A pinch arrives as a wheel with Ctrl; ⌘-scroll zooms too.
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const left = track()?.getBoundingClientRect().left ?? 0;
        zoomBy(Math.exp(-event.deltaY * WHEEL_ZOOM), event.clientX - left);
        return;
      }
      const dx = event.deltaX || (event.shiftKey ? event.deltaY : 0);
      if (dx === 0 || zoom.current === null) return;
      event.preventDefault();
      shift.current += dx;
      apply();
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    const observer = new ResizeObserver(() => apply());
    observer.observe(element);
    return () => {
      element.removeEventListener('wheel', onWheel);
      observer.disconnect();
      element.style.removeProperty('--timeline-lane-w');
      element.style.removeProperty('--timeline-shift');
    };
    // `apply` and `zoomBy` read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [element, weeks]);

  useCommandHandler('timeline.zoomIn', () => zoomBy(STEP), enabled);
  useCommandHandler('timeline.zoomOut', () => zoomBy(1 / STEP), enabled);
  // Today in the middle, zoomed to weeks first when it fits the width.
  useCommandHandler(
    'timeline.today',
    () => {
      const view = viewport();
      if (view === 0 || weeks === 0 || today === undefined) return;
      if (zoom.current === null)
        zoom.current = Math.max(WEEKS_PX, (view / weeks) * STEP);
      shift.current = today * laneWidth(view) - view / 2;
      apply();
    },
    enabled && today !== undefined,
  );
  useCommandHandler(
    'timeline.zoomFit',
    () => {
      zoom.current = null;
      shift.current = 0;
      apply();
    },
    enabled,
  );
}

/**
 * The Timeline's Zoom button, while it shows: its menu zooms in or out,
 * fits the width or scrolls to today (`timeline.*`, each with its keys).
 */
export function useTimelineZoomControls() {
  const { acceleratorFor } = usePlatform();
  const menu = useMenuButton();
  const row = (
    label: string,
    id:
      | 'timeline.zoomIn'
      | 'timeline.zoomOut'
      | 'timeline.zoomFit'
      | 'timeline.today',
  ) => ({
    label,
    accelerator: acceleratorFor(id),
    run: () => void runCommand(id, undefined),
  });
  return {
    open: menu.open,
    buttonRef: menu.buttonRef,
    onToggle: () =>
      void menu.show([
        row('Zoom In', 'timeline.zoomIn'),
        row('Zoom Out', 'timeline.zoomOut'),
        row('Fit to Width', 'timeline.zoomFit'),
        { separator: true },
        row('Today', 'timeline.today'),
      ]),
  };
}
