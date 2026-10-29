import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type MouseEvent,
  type Ref,
} from 'react';
import { holdFocus } from './focusReturn';
import { Icon, type IconName } from './Icon';
import styles from './Viewer.module.css';
import { useZoomPan, type ViewerZoom } from './zoomPan';

export type { ViewerZoom };

interface ViewerProps {
  /** The image or video shown. */
  src: string;
  /** A video plays with the native controls. */
  kind: 'image' | 'video';
  /** The `<video>`, for the caller's keys (Space plays and pauses). */
  videoRef?: Ref<HTMLVideoElement>;
  /** An image's zoom, for the caller's keys (+, −, 0). */
  zoomRef?: Ref<ViewerZoom>;
  /** An image's menu, at the pointer (right-click). */
  onMenu?: () => void;
  name: string;
  /** "1.2 MB · Ana Pop · 2d". */
  meta: string;
  /** "2 of 5"; absent for a single item. */
  position?: string;
  /** Absent: no previous (or next) item. */
  onPrevious?: () => void;
  onNext?: () => void;
  onOpenInJira: () => void;
  onClose: () => void;
}

function ViewerButton({
  icon,
  label,
  onClick,
  wide,
  disabled,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  wide?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={wide ? `${styles.button} ${styles.nav}` : styles.button}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={wide ? 'lg' : 'md'} />
    </button>
  );
}

/**
 * One image or video over the whole window, on a dark backdrop in both
 * themes: name and position on top, previous and next at the sides. A click
 * on the backdrop closes it. An image fits the window and zooms past its own
 * size (`useZoomPan`): the bar's − and +, ⌘-scroll or a pinch, a
 * double-click; once bigger than the window it's dragged or scrolled
 * around. Keys are the caller's (Esc, ←, →, Space, +, −, 0). A
 * video that can't play here (an error, or no picture: a codec Chromium
 * lacks) shows a message with Open in Jira instead.
 */
export function Viewer({
  src,
  kind,
  videoRef,
  zoomRef,
  onMenu,
  name,
  meta,
  position,
  onPrevious,
  onNext,
  onOpenInJira,
  onClose,
}: ViewerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // The video whose picture is known, shown once it is.
  const [loaded, setLoaded] = useState<string | null>(null);
  const zoom = useZoomPan(src);
  useImperativeHandle(zoomRef, () => zoom.zoom);
  const zoomable = kind === 'image' && failed !== src && zoom.loaded;
  const closeOnBackdrop = (event: MouseEvent) => {
    if (event.target === event.currentTarget) onClose();
  };

  // Focus moves in, and back to what had it when the viewer closes.
  useEffect(() => {
    const back = holdFocus();
    ref.current?.focus();
    return back;
  }, []);

  return (
    <div
      ref={ref}
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={name}
      tabIndex={-1}
      onMouseDown={closeOnBackdrop}
    >
      <div className={styles.bar}>
        <span className={styles.title}>
          <span className={styles.name}>{name}</span>
          <span className={styles.meta}>
            {position ? `${position} · ${meta}` : meta}
          </span>
        </span>
        {zoomable && (
          <span className={styles.zoom}>
            <ViewerButton
              icon="minus"
              label="Zoom Out"
              onClick={zoom.zoom.zoomOut}
              disabled={!zoom.canZoomOut}
            />
            {/* Zoomed: fits it again; fitted: shows it at 100%. */}
            <button
              type="button"
              className={styles.level}
              title={zoom.zoomed ? 'Fit to Window' : 'Actual Size'}
              aria-label={`${zoom.percent}%, ${zoom.zoomed ? 'fit to window' : 'actual size'}`}
              disabled={!zoom.zoomed && zoom.zoom.actual}
              onClick={zoom.zoomed ? zoom.zoom.fit : zoom.zoom.actualSize}
            >
              {zoom.percent}%
            </button>
            <ViewerButton
              icon="plus"
              label="Zoom In"
              onClick={zoom.zoom.zoomIn}
              disabled={!zoom.canZoomIn}
            />
          </span>
        )}
        <ViewerButton
          icon="external"
          label="Open in Jira"
          onClick={onOpenInJira}
        />
        <ViewerButton icon="close" label="Close" onClick={onClose} />
      </div>
      <div className={styles.stage} onMouseDown={closeOnBackdrop}>
        {/* What's shown is laid out in here; a zoomed image is cropped to it. */}
        <div
          ref={zoom.frameRef}
          className={styles.frame}
          onMouseDown={closeOnBackdrop}
        >
          {failed === src ? (
            <span className={styles.failure}>
              <span className={styles.message}>
                {kind === 'video'
                  ? 'This video can’t be played here right now. Open it in Jira instead.'
                  : 'This image isn’t available right now. Open it in Jira instead.'}
              </span>
              {kind === 'video' && (
                <button
                  type="button"
                  className={styles.action}
                  onClick={onOpenInJira}
                >
                  Open in Jira
                </button>
              )}
            </span>
          ) : kind === 'video' ? (
            <>
              {loaded !== src && (
                <span className={styles.message}>Loading the video…</span>
              )}
              {/* Keyed by its file: stepping to another item stops it. */}
              <video
                key={src}
                ref={videoRef}
                className={
                  loaded === src
                    ? styles.image
                    : `${styles.image} ${styles.pending}`
                }
                src={src}
                controls
                preload="metadata"
                aria-label={name}
                // Chromium's own controls keep the keys they get, Esc
                // included; the viewer takes focus back so its keys (Esc,
                // ← →, Space) always work. The mouse still drives the controls.
                tabIndex={-1}
                onFocus={() => ref.current?.focus()}
                onLoadedMetadata={(event) => {
                  if (event.currentTarget.videoWidth === 0) setFailed(src);
                  else setLoaded(src);
                }}
                onError={() => setFailed(src)}
              />
            </>
          ) : (
            <img
              key={src}
              className={
                zoom.loaded
                  ? styles.zoomable
                  : `${styles.zoomable} ${styles.pending}`
              }
              src={src}
              alt={name}
              draggable={false}
              data-cursor={zoom.cursor}
              {...zoom.imageProps}
              onError={() => setFailed(src)}
              onContextMenu={
                onMenu &&
                ((event) => {
                  event.preventDefault();
                  onMenu();
                })
              }
            />
          )}
        </div>
        {onPrevious && (
          <span className={`${styles.side} ${styles.left}`}>
            <ViewerButton
              icon="back"
              label="Previous"
              onClick={onPrevious}
              wide
            />
          </span>
        )}
        {onNext && (
          <span className={`${styles.side} ${styles.right}`}>
            <ViewerButton icon="forward" label="Next" onClick={onNext} wide />
          </span>
        )}
      </div>
    </div>
  );
}
