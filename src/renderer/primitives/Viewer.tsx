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
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Viewer.module.css';
import { useZoomPan, type ViewerZoom } from './zoomPan';

export type { ViewerZoom };

interface ViewerProps {
  testId?: TestId;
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
  /**
   * The bar's button before Close: an attachment's Open in Jira (also what
   * a video that can't play offers), a template's Use this one.
   */
  action: ViewerAction;
  /** Buttons before `action`: a PDF's Save as… and Show in Finder. */
  more?: ViewerAction[];
  onClose: () => void;
}

/** A button on the viewer's bar. */
export interface ViewerAction {
  part: string;
  icon: IconName;
  label: string;
  onClick: () => void;
}

function ViewerButton({
  testId,
  icon,
  label,
  onClick,
  wide,
  disabled,
}: {
  testId?: TestId;
  icon: IconName;
  label: string;
  onClick: () => void;
  wide?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      {...testAttrs(testId, 'button', label)}
      type="button"
      className={wide ? `${styles.button} ${styles.nav}` : styles.button}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size="md" />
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
  testId,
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
  action,
  more = [],
  onClose,
}: ViewerProps) {
  const target = testId ?? 'viewer';
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // The video whose picture is known, shown once it is.
  const [loaded, setLoaded] = useState<string | null>(null);
  const zoom = useZoomPan(src);
  useImperativeHandle(zoomRef, () => zoom.zoom);
  const broken = failed === src;
  const zoomable = kind === 'image' && !broken && zoom.loaded;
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
      {...testAttrs(target)}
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
          <span
            {...testAttrs(testPart(target, 'name'))}
            className={styles.name}
          >
            {name}
          </span>
          <span
            {...testAttrs(testPart(target, 'meta'))}
            className={styles.meta}
          >
            {position ? `${position} · ${meta}` : meta}
          </span>
        </span>
        {zoomable && (
          <span className={styles.zoom}>
            <ViewerButton
              testId={testPart(target, 'zoom-out')}
              icon="minus"
              label="Zoom out"
              onClick={zoom.zoom.zoomOut}
              disabled={!zoom.canZoomOut}
            />
            {/* Zoomed: fits it again; fitted: shows it at 100%. */}
            <button
              {...testAttrs(testPart(target, 'zoom-level'))}
              type="button"
              className={styles.level}
              title={zoom.zoomed ? 'Fit to window' : 'Actual size'}
              aria-label={`${zoom.percent}%, ${zoom.zoomed ? 'fit to window' : 'actual size'}`}
              disabled={!zoom.zoomed && zoom.zoom.actual}
              onClick={zoom.zoomed ? zoom.zoom.fit : zoom.zoom.actualSize}
            >
              {zoom.percent}%
            </button>
            <ViewerButton
              testId={testPart(target, 'zoom-in')}
              icon="plus"
              label="Zoom in"
              onClick={zoom.zoom.zoomIn}
              disabled={!zoom.canZoomIn}
            />
          </span>
        )}
        {more.map((one) => (
          <ViewerButton
            key={one.part}
            testId={testPart(target, one.part)}
            icon={one.icon}
            label={one.label}
            onClick={one.onClick}
          />
        ))}
        <ViewerButton
          testId={testPart(target, action.part)}
          icon={action.icon}
          label={action.label}
          onClick={action.onClick}
        />
        <ViewerButton
          testId={testPart(target, 'close')}
          icon="close"
          label="Close"
          onClick={onClose}
        />
      </div>
      <div className={styles.stage} onMouseDown={closeOnBackdrop}>
        {/* What's shown is laid out in here; a zoomed image is cropped to it. */}
        <div
          ref={zoom.frameRef}
          className={styles.frame}
          onMouseDown={closeOnBackdrop}
        >
          {broken && (
            <span className={styles.failure}>
              <span
                {...testAttrs(testPart(target, 'message'))}
                className={styles.message}
              >
                {kind === 'video'
                  ? 'This video can’t be played here right now. Open it in Jira instead.'
                  : 'This image isn’t available right now. Open it in Jira instead.'}
              </span>
              {kind === 'video' && (
                <button
                  {...testAttrs(testPart(target, `failure-${action.part}`))}
                  type="button"
                  className={styles.action}
                  onClick={action.onClick}
                >
                  {action.label}
                </button>
              )}
            </span>
          )}
          {!broken && kind === 'video' && (
            <>
              {loaded !== src && (
                <span
                  {...testAttrs(testPart(target, 'message'))}
                  className={styles.message}
                >
                  Loading the video…
                </span>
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
          )}
          {!broken && kind === 'image' && (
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
              testId={testPart(target, 'previous')}
              icon="back"
              label="Previous"
              onClick={onPrevious}
              wide
            />
          </span>
        )}
        {onNext && (
          <span className={`${styles.side} ${styles.right}`}>
            <ViewerButton
              testId={testPart(target, 'next')}
              icon="forward"
              label="Next"
              onClick={onNext}
              wide
            />
          </span>
        )}
      </div>
    </div>
  );
}
