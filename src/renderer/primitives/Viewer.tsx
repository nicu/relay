import { useEffect, useRef, useState, type Ref } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './Viewer.module.css';

interface ViewerProps {
  /** The image or video shown. */
  src: string;
  /** A video plays with the native controls. */
  kind: 'image' | 'video';
  /** The `<video>`, for the caller's keys (Space plays and pauses). */
  videoRef?: Ref<HTMLVideoElement>;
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
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      className={wide ? `${styles.button} ${styles.nav}` : styles.button}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <Icon name={icon} size={wide ? 'lg' : 'md'} />
    </button>
  );
}

/**
 * One image or video over the whole window, on a dark backdrop in both
 * themes: name and position on top, previous and next at the sides. A click
 * on the backdrop closes it. Keys are the caller's (Esc, ←, →, Space). A
 * video that can't play here (an error, or no picture: a codec Chromium
 * lacks) shows a message with Open in Jira instead.
 */
export function Viewer({
  src,
  kind,
  videoRef,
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

  // Focus moves in, and back to what had it when the viewer closes.
  useEffect(() => {
    const back = document.activeElement;
    ref.current?.focus();
    return () => {
      if (back instanceof HTMLElement && back.isConnected) back.focus();
    };
  }, []);

  return (
    <div
      ref={ref}
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={name}
      tabIndex={-1}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.bar}>
        <span className={styles.title}>
          <span className={styles.name}>{name}</span>
          <span className={styles.meta}>
            {position ? `${position} · ${meta}` : meta}
          </span>
        </span>
        <ViewerButton
          icon="external"
          label="Open in Jira"
          onClick={onOpenInJira}
        />
        <ViewerButton icon="close" label="Close" onClick={onClose} />
      </div>
      <div
        className={styles.stage}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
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
              autoPlay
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
            className={styles.image}
            src={src}
            alt={name}
            draggable={false}
            onError={() => setFailed(src)}
          />
        )}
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
