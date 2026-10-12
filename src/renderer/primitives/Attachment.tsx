import { useState } from 'react';
import { Icon } from './Icon';
import styles from './Attachment.module.css';

interface AttachmentTileProps {
  name: string;
  /** "240 KB · 2d". */
  meta: string;
  /** The thumbnail, for an image; a file icon otherwise or when it fails. */
  src?: string;
  /** Shown on hover: what a click does ("Open in Jira"). */
  title: string;
  onOpen: () => void;
}

/** One attachment under a description: a thumbnail (or file icon), name and size. */
export function AttachmentTile({
  name,
  meta,
  src,
  title,
  onOpen,
}: AttachmentTileProps) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      className={styles.tile}
      title={title}
      onClick={onOpen}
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
          <Icon name={src ? 'image' : 'file'} size="lg" />
        )}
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

interface AttachmentChipProps {
  name: string;
  icon: 'file' | 'image' | 'paperclip';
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
