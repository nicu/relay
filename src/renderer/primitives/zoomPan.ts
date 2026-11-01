// The viewer's zoom and pan: an image fits the stage (never past its own
// size), and zooms from there up to MAX_SCALE, around the pointer.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';

/** What the viewer's caller drives with its keys (+, −, 0, 1) and menu. */
export interface ViewerZoom {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  /** 100%: one image pixel per CSS pixel, around the centre. */
  actualSize: () => void;
  /** Fitted to the window (what `fit` leaves). */
  fitted: boolean;
  /** At 100% (what `actualSize` leaves). */
  actual: boolean;
}

type Size = { w: number; h: number };
/** Zoomed: the scale (1 is the image's own size) and the image centre's offset. */
type View = { scale: number; x: number; y: number };
type Point = { clientX: number; clientY: number };

const MAX_SCALE = 8;
/** One step of the buttons and keys. */
const STEP = 1.5;
/** How far a wheel's line counts, in pixels (a mouse that scrolls by lines). */
const LINE = 16;

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/**
 * Zoom and pan for the image at `src`, starting fitted again whenever it
 * changes. ⌘ or Ctrl with the wheel (and a trackpad's pinch) zooms around
 * the pointer; the wheel and a drag pan an image bigger than the stage; a
 * double-click toggles between fitting and its own size (twice that for an
 * image smaller than the stage).
 */
export function useZoomPan(src: string) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Size | null>(null);
  // Kept with the image it's for: another image starts fitted.
  const [state, setState] = useState<{
    src: string;
    natural: Size | null;
    view: View | null;
  }>({ src, natural: null, view: null });
  const { natural, view } =
    state.src === src ? state : { natural: null, view: null };
  const [drag, setDrag] = useState<{
    pointer: number;
    from: Point;
    at: View;
  } | null>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () =>
      setBox({ w: frame.clientWidth, h: frame.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const fitScale =
    natural && box && natural.w > 0 && natural.h > 0
      ? Math.min(1, box.w / natural.w, box.h / natural.h)
      : 1;

  /** The view held inside the stage: no empty band beside a big image. */
  const contain = (next: View): View => {
    if (!natural || !box) return next;
    const roomX = Math.max(0, (natural.w * next.scale - box.w) / 2);
    const roomY = Math.max(0, (natural.h * next.scale - box.h) / 2);
    return {
      scale: next.scale,
      x: clamp(next.x, -roomX, roomX),
      y: clamp(next.y, -roomY, roomY),
    };
  };

  const shown = view ? contain(view) : { scale: fitScale, x: 0, y: 0 };
  const pannable =
    !!natural &&
    !!box &&
    (natural.w * shown.scale > box.w + 0.5 ||
      natural.h * shown.scale > box.h + 0.5);

  const setView = (next: View | null) => setState({ src, natural, view: next });

  /** Zooms to `scale`, keeping the image point under `at` (else the centre) still. */
  const zoomTo = (scale: number, at?: Point) => {
    if (!natural) return;
    const target = clamp(scale, fitScale, Math.max(MAX_SCALE, fitScale));
    if (target <= fitScale + 1e-3) {
      setView(null);
      return;
    }
    const rect = frameRef.current?.getBoundingClientRect();
    const px = at && rect ? at.clientX - (rect.left + rect.width / 2) : 0;
    const py = at && rect ? at.clientY - (rect.top + rect.height / 2) : 0;
    const ratio = target / shown.scale;
    setView(
      contain({
        scale: target,
        x: px - (px - shown.x) * ratio,
        y: py - (py - shown.y) * ratio,
      }),
    );
  };

  const panBy = (dx: number, dy: number) =>
    setView(contain({ ...shown, x: shown.x + dx, y: shown.y + dy }));

  // The wheel needs a listener that may cancel it (React's is passive); it
  // reads what's current through this ref.
  const latest = useRef({ zoomTo, panBy, shown, pannable });
  latest.current = { zoomTo, panBy, shown, pannable };
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onWheel = (event: WheelEvent) => {
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      const { zoomTo, panBy, shown, pannable } = latest.current;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        zoomTo(shown.scale * Math.exp(-clamp(dy, -50, 50) / 100), event);
      } else if (pannable) {
        event.preventDefault();
        panBy(-dx, -dy);
      }
    };
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => frame.removeEventListener('wheel', onWheel);
  }, []);

  const zoom: ViewerZoom = {
    zoomIn: () => zoomTo(shown.scale * STEP),
    zoomOut: () => zoomTo(shown.scale / STEP),
    fit: () => setView(null),
    actualSize: () => zoomTo(1),
    fitted: !view,
    actual: Math.abs(shown.scale - 1) < 1e-3,
  };

  const imageProps = {
    style: {
      transform: `translate(-50%, -50%) translate(${shown.x}px, ${shown.y}px) scale(${shown.scale})`,
    } satisfies CSSProperties,
    onLoad: (event: { currentTarget: HTMLImageElement }) => {
      const image = event.currentTarget;
      setState({
        src,
        natural: { w: image.naturalWidth, h: image.naturalHeight },
        view: null,
      });
    },
    onDoubleClick: (event: ReactMouseEvent) => {
      if (view) setView(null);
      else zoomTo(fitScale < 1 ? 1 : 2, event);
    },
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !pannable) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({
        pointer: event.pointerId,
        from: { clientX: event.clientX, clientY: event.clientY },
        at: shown,
      });
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      if (!drag || drag.pointer !== event.pointerId) return;
      setView(
        contain({
          ...drag.at,
          x: drag.at.x + event.clientX - drag.from.clientX,
          y: drag.at.y + event.clientY - drag.from.clientY,
        }),
      );
    },
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
      if (drag?.pointer === event.pointerId) setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
  };

  // What a press on it does: drag it, or zoom in or out.
  let cursor: 'grabbing' | 'grab' | 'zoom-out' | 'zoom-in';
  if (drag) cursor = 'grabbing';
  else if (pannable) cursor = 'grab';
  else if (view) cursor = 'zoom-out';
  else cursor = 'zoom-in';

  return {
    frameRef,
    imageProps,
    zoom,
    /** Known once the image has loaded. */
    loaded: !!natural,
    /** Its scale as a percentage of its own size. */
    percent: Math.round(shown.scale * 100),
    zoomed: !!view,
    cursor,
    canZoomIn: !!natural && shown.scale < Math.max(MAX_SCALE, fitScale),
    canZoomOut: !!view,
  };
}
