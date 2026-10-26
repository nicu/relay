import { useState } from 'react';
import { Icon } from './Icon';
import styles from './Attachment.module.css';

interface AttachmentTileProps {
  name: string;
  /** "240 KB · 2d". */
  meta: string;
  /** The thumbnail, for an image or video; a file icon otherwise or when it fails. */
  src?: string;
  /** A video: a play badge over the thumbnail, a video icon without one. */
  video?: boolean;
  /** Shown on hover: what a click does ("Open in Jira"). */
  title: string;
  onOpen: () => void;
  /** Its menu: right-click, the Menu key or ⇧F10 (at the pointer, or under it). */
  onMenu?: (at?: { x: number; y: number }) => void;
}

/** One attachment under a description: a thumbnail (or file icon), name and size. */
export function AttachmentTile({
  name,
  meta,
  src,
  video,
  title,
  onOpen,
  onMenu,
}: AttachmentTileProps) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      className={styles.tile}
      title={title}
      onClick={onOpen}
      onContextMenu={
        onMenu &&
        ((event) => {
          event.preventDefault();
          onMenu();
        })
      }
      onKeyDown={
        onMenu &&
        ((event) => {
          if (
            event.key !== 'ContextMenu' &&
            !(event.key === 'F10' && event.shiftKey)
          )
            return;
          event.preventDefault();
          const box = event.currentTarget.getBoundingClientRect();
          onMenu({ x: box.left, y: box.bottom });
        })
      }
    >
      <span className={styles.thumb}>
        {src && !failed ? (
          <img
            className={styles.cover}
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailed(true)}
          />
        ) : (
          <Icon name={video ? 'video' : src ? 'image' : 'file'} size="lg" />
        )}
        {video && src && !failed && <PlayBadge />}
      </span>
      <span className={styles.caption}>
        <span className={styles.name}>{name}</span>
        <span className={styles.meta}>{meta}</span>
      </span>
    </button>
  );
}

interface AttachmentImageProps {
  name: string;
  src: string;
  onOpen: () => void;
}

/**
 * An image embedded in rich text, as Jira shows it: the thumbnail at its own
 * size up to a height. Becomes a chip when it can't load (offline, uncached).
 */
export function AttachmentImage({ name, src, onOpen }: AttachmentImageProps) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <AttachmentChip
        name={name}
        icon="image"
        title={`${name} isn’t available offline`}
        onOpen={onOpen}
      />
    );
  }
  return (
    <button
      type="button"
      className={styles.image}
      title={name}
      aria-label={`View ${name}`}
      onClick={onOpen}
    >
      <img
        className={styles.picture}
        src={src}
        alt={name}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
      />
    </button>
  );
}

/** A play glyph over a video's poster. */
function PlayBadge() {
  return (
    <span className={styles.play}>
      <Icon name="play" size="md" />
    </span>
  );
}

interface AttachmentVideoProps {
  name: string;
  /** Jira's thumbnail; a video icon when there's none (or offline). */
  poster: string;
  onOpen: () => void;
}

/**
 * A video embedded in rich text: its poster with a play badge, at its own
 * size up to a height, or a video icon and its name. It plays in the
 * viewer, never in the text.
 */
export function AttachmentVideo({
  name,
  poster,
  onOpen,
}: AttachmentVideoProps) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      className={failed ? `${styles.video} ${styles.blank}` : styles.video}
      title={name}
      aria-label={`Play ${name}`}
      onClick={onOpen}
    >
      {failed ? (
        <>
          <Icon name="video" size="lg" />
          <span className={styles.chipName}>{name}</span>
        </>
      ) : (
        <>
          <img
            className={styles.picture}
            src={poster}
            alt={name}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailed(true)}
          />
          <PlayBadge />
        </>
      )}
    </button>
  );
}

interface AttachmentChipProps {
  name: string;
  icon: 'file' | 'image' | 'video' | 'paperclip';
  title: string;
  /** Absent: a file the issue no longer lists, drawn muted. */
  onOpen?: () => void;
}

/** A file named inside rich text: icon and name, on one line with the text. */
export function AttachmentChip({
  name,
  icon,
  title,
  onOpen,
}: AttachmentChipProps) {
  if (!onOpen) {
    return (
      <span className={`${styles.chip} ${styles.missing}`} title={title}>
        <Icon name={icon} size="sm" />
        <span className={styles.chipName}>{name}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={styles.chip}
      title={title}
      onClick={onOpen}
    >
      <Icon name={icon} size="sm" />
      <span className={styles.chipName}>{name}</span>
    </button>
  );
}
