import { useState } from 'react';
import { Icon, type IconName } from './Icon';
import { isMenuKey, menuAnchor, type MenuPoint } from './menuAnchor';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Attachment.module.css';

/**
 * Right-click, the Menu key and ⇧F10 open a file's own menu, not the one of
 * the comment it sits in.
 */
function menuHandlers(onMenu?: (at?: MenuPoint) => void) {
  if (!onMenu) return {};
  return {
    onContextMenu: (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      onMenu();
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      if (!isMenuKey(event)) return;
      event.preventDefault();
      event.stopPropagation();
      onMenu(menuAnchor(event.currentTarget));
    },
  };
}

interface AttachmentTileProps {
  testId?: TestId;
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

/** What a tile shows in place of its thumbnail. */
function tileIcon(video?: boolean, src?: string): IconName {
  if (video) return 'video';
  return src ? 'image' : 'file';
}

/** One attachment under a description: a thumbnail (or file icon), name and size. */
export function AttachmentTile({
  testId,
  name,
  meta,
  src,
  video,
  title,
  onOpen,
  onMenu,
}: AttachmentTileProps) {
  const [failed, setFailed] = useState(false);
  const target = testId ?? 'attachment-tile';
  return (
    <button
      {...testAttrs(target)}
      data-file-name={name}
      type="button"
      className={styles.tile}
      title={title}
      onClick={onOpen}
      {...menuHandlers(onMenu)}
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
          <Icon name={tileIcon(video, src)} size="md" />
        )}
        {video && src && !failed && <PlayBadge />}
      </span>
      <span className={styles.caption}>
        <span {...testAttrs(testPart(target, 'name'))} className={styles.name}>
          {name}
        </span>
        <span {...testAttrs(testPart(target, 'meta'))} className={styles.meta}>
          {meta}
        </span>
      </span>
    </button>
  );
}

interface AttachmentImageProps {
  testId?: TestId;
  name: string;
  src: string;
  onOpen: () => void;
  /** Its menu: right-click, the Menu key or ⇧F10 (at the pointer, or under it). */
  onMenu?: (at?: MenuPoint) => void;
}

/**
 * An image embedded in rich text, as Jira shows it: the thumbnail at its own
 * size up to a height. Becomes a chip when it can't load (offline, uncached).
 */
export function AttachmentImage({
  testId,
  name,
  src,
  onOpen,
  onMenu,
}: AttachmentImageProps) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <AttachmentChip
        testId={testId}
        name={name}
        icon="image"
        title={`${name} isn’t available offline`}
        onOpen={onOpen}
      />
    );
  }
  return (
    <button
      {...testAttrs(testId, 'attachment-image')}
      data-file-name={name}
      type="button"
      className={styles.image}
      title={name}
      aria-label={`View ${name}`}
      onClick={onOpen}
      {...menuHandlers(onMenu)}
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
  testId?: TestId;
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
  testId,
  name,
  poster,
  onOpen,
}: AttachmentVideoProps) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      {...testAttrs(testId, 'attachment-video')}
      data-file-name={name}
      type="button"
      className={failed ? `${styles.video} ${styles.blank}` : styles.video}
      title={name}
      aria-label={`Play ${name}`}
      onClick={onOpen}
    >
      {failed ? (
        <>
          <Icon name="video" size="md" />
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
  testId?: TestId;
  name: string;
  icon: 'file' | 'image' | 'video' | 'paperclip';
  title: string;
  /** Absent: a file the issue no longer lists, drawn muted. */
  onOpen?: () => void;
}

/** A file named inside rich text: icon and name, on one line with the text. */
export function AttachmentChip({
  testId,
  name,
  icon,
  title,
  onOpen,
}: AttachmentChipProps) {
  if (!onOpen) {
    return (
      <span
        {...testAttrs(testId, 'attachment-chip')}
        data-file-name={name}
        className={`${styles.chip} ${styles.missing}`}
        title={title}
      >
        <Icon name={icon} size="sm" />
        <span className={styles.chipName}>{name}</span>
      </span>
    );
  }
  return (
    <button
      {...testAttrs(testId, 'attachment-chip')}
      data-file-name={name}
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
